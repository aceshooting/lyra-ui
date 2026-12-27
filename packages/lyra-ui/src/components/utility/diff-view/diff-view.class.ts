import { lyraLocaleCatalogVersion } from '../../../internal/localization-runtime.js';
import { KeyedCopyFeedback, reportCopyOutcome } from '../../../internal/record-copy-feedback.js';
import { guard } from 'lit/directives/guard.js';
import { combineShikiLanguageSources } from '../../../internal/shiki-language-sources.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { ref } from 'lit/directives/ref.js';
import { styleMap } from '../../../internal/style-map.js';
import { unsafeHTML } from 'lit/directives/unsafe-html.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { tag } from '../../../internal/prefix.js';
import { isDefinedForRoot, missingInScope, registerForRoot } from '../../../internal/definition-registry.js';
import type { LyraVirtualList, LyraVirtualListIndexedSource } from '../../layout/virtual-list/virtual-list.class.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { splitLines as splitTextLines } from '../../../internal/text-lines.js';
import { trackScrollRegions } from '../../../internal/scroll-region.js';
import {
  detectBoundedViewport,
  hasExternalHostBlockSize,
  revealInKnownScrollers,
} from '../../../internal/reveal-row.js';
import { AnnouncementSinkController, Announcer } from '../../../internal/announcer.js';
import { ThemeWatcher } from '../../../internal/theme-watcher.js';
import { resolveIsDarkTheme } from '../../../internal/shiki/dark-theme.js';
import { advanceViewerSearchIndex, announceSearchResult, viewerSearchDetail } from '../../../internal/viewer-search.js';
import { getNumberFormat, resolveIntlLocale } from '../../../internal/intl-cache.js';
import { finiteCount } from '../../../internal/numbers.js';
import { literalSetConverter, blankNumberConverter } from '../../../internal/converters.js';
import { sanitizeCssLength } from '../../../internal/safe-css.js';
import {
  getOwnDataDescriptor,
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
} from '../../../internal/data-descriptors.js';
import { isSafeNonArrayObject } from '../../../internal/object-guards.js';
import {
  writeClipboardText,
  type LyraClipboardWriteFailure,
  type LyraClipboardWriteSuccess,
} from '../../../internal/clipboard.js';
import { DocumentAnchorTargetBase as DocumentAnchorTarget, prioritizedHighlightCandidates } from '../../../internal/anchor-target-base.js';
import type {
  AnchorResultDetail,
  HighlightActivateDetail,
  LyraAnchor,
  LyraAnchorKind,
  LyraHighlight,
} from '../../../internal/document-anchors.js';
import type { LyraSearchChangeDetail } from '../../../internal/text-viewer-target.js';
import { boundedViewerSearchQuery, ViewerSearchWorkBudget, VIEWER_PAINTED_HIGHLIGHT_LIMIT } from '../../viewers/viewer-search-limits.js';
import {
  buildPairedOpMap,
  computeInlineWordDiff,
  computeLineDiffBounded,
  pairOpsForSplit,
  type LyraDiffOp,
  type LyraDiffSplitRow,
  type LyraInlineDiffSegment,
} from './diff-line-diff.js';
import {
  loadShikiHighlighterCore,
  type ShikiHighlighterCore,
  type ShikiLanguageInput,
  type ShikiLanguageLoader,
  type ShikiLanguageSource,
  SHIKI_SOURCE_MAX_CODE_UNITS,
  resolvedShikiLanguages,
  ensureShikiLanguageLoaded,
} from '../../../internal/shiki/core.js';
import { tokenizeToLines } from '../../../internal/shiki/tokenize.js';
import { styles } from './diff-view.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_anchorJumped, LYRA_DEFAULT_anchorJumpedToPage, LYRA_DEFAULT_anchorNotFound, LYRA_DEFAULT_copied, LYRA_DEFAULT_copy, LYRA_DEFAULT_copyFailed, LYRA_DEFAULT_highlightOfTotal, LYRA_DEFAULT_highlightWithLabel, LYRA_DEFAULT_viewerSearchActiveMatch, LYRA_DEFAULT_viewerSearchMatchCount, LYRA_DEFAULT_viewerSearchNoMatches } from '../../../internal/default-strings/shared.generated.js';
import { LYRA_DEFAULT_copyDiff, LYRA_DEFAULT_diffViewHiddenLines, LYRA_DEFAULT_diffViewHighlightLimit, LYRA_DEFAULT_diffViewLabel, LYRA_DEFAULT_diffViewNewLabel, LYRA_DEFAULT_diffViewOldLabel, LYRA_DEFAULT_diffViewTooLarge } from '../../../internal/default-strings/utility.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


type CopyStatus = 'rest' | 'success' | 'error';

/** Split into logical lines while normalizing all three line-ending conventions (CRLF, lone CR,
 *  LF). A raw `text.split('\n')` leaves a trailing `\r` on every CRLF line -- which makes two files
 *  that differ only in line endings diff as entirely changed, corrupts the emitted `lr-copy`
 *  payload, and (with `white-space: pre-wrap`) renders a spurious blank line after each row -- and
 *  collapses a lone-CR (classic-Mac) document into a single giant line. Used at BOTH the diff and
 *  the shiki-tokenize call sites so their line counts stay in lockstep. */
const splitLines = (text: string): string[] => (text === '' ? [] : splitTextLines(text));

// Line count alone does not bound Hirschberg's O(k*l) work over the lines between the common head
// and tail, or the strings handed to the highlighter. These ceilings apply even when maxLines is
// explicitly relaxed.
const MAX_DIFF_RENDERED_LINES = 10_000;
const MAX_DIFF_CHARACTERS = 1_000_000;
const MAX_DIFF_COMPARISONS = 4_000_000;
const MAX_DIFF_LANGUAGES = 10_000;
const MAX_DIFF_LANGUAGE_INSPECTIONS = MAX_DIFF_LANGUAGES * 2;
const DIFF_VIRTUAL_THRESHOLD = 200;

function isAsciiText(text: string): boolean {
  for (let i = 0; i < text.length; i += 1) {
    if (text.charCodeAt(i) > 0x7f) return false;
  }
  return true;
}

function isAsciiLowerSafeLocale(locale: string): boolean {
  const resolved = resolveIntlLocale(locale);
  const primary = resolved.slice(0, 2).toLowerCase();
  const third = resolved.charCodeAt(2);
  return !((primary === 'tr' || primary === 'az') && (Number.isNaN(third) || third === 45));
}

type DiffVirtualUnifiedRow =
  | { readonly kind: 'fold'; readonly count: number; readonly key: string }
  | { readonly kind: 'op'; readonly op: LyraDiffOp; readonly lineIndex: number; readonly key: string };

type DiffVirtualSplitRow =
  | { readonly kind: 'fold'; readonly count: number; readonly key: string }
  | {
      readonly kind: 'pair';
      readonly left: LyraDiffOp | null;
      readonly right: LyraDiffOp | null;
      readonly leftLineIndex: number;
      readonly rightLineIndex: number;
      readonly key: string;
    };

/** One `search()` match: the 0-based index into `this.diffOps` of a line whose text contains the
 *  query. */
interface DiffSearchMatch {
  opIndex: number;
}

/** Reads a `line-range` anchor through own data descriptors so a hostile or revoked anchor
 *  cannot invoke getters or throw during rendering or navigation. */
function readLineRangeAnchor(
  anchor: unknown,
  length: number,
): { start: number; end: number } | undefined {
  if (length <= 0 || !isSafeNonArrayObject(anchor)) return undefined;
  const kind = getOwnDataDescriptor(anchor, 'kind');
  if (
    kind === MISSING_OWN_DATA_DESCRIPTOR ||
    kind === UNSAFE_OWN_DATA_DESCRIPTOR ||
    kind.value !== 'line-range'
  )
    return undefined;
  const startDescriptor = getOwnDataDescriptor(anchor, 'start');
  if (
    startDescriptor === MISSING_OWN_DATA_DESCRIPTOR ||
    startDescriptor === UNSAFE_OWN_DATA_DESCRIPTOR ||
    typeof startDescriptor.value !== 'number' ||
    !Number.isInteger(startDescriptor.value) ||
    startDescriptor.value < 0 ||
    startDescriptor.value >= length
  )
    return undefined;
  const start = startDescriptor.value;
  const endDescriptor = getOwnDataDescriptor(anchor, 'end');
  const rawEnd =
    endDescriptor !== MISSING_OWN_DATA_DESCRIPTOR &&
    endDescriptor !== UNSAFE_OWN_DATA_DESCRIPTOR &&
    typeof endDescriptor.value === 'number' &&
    Number.isInteger(endDescriptor.value)
      ? endDescriptor.value
      : start;
  const end = Math.max(start, Math.min(rawEnd, length - 1));
  return { start, end };
}

/** Copies grammar-map entries through data descriptors so optional loading never invokes a
 * consumer accessor while it discovers the requested language. Grammar values stay opaque. */
function projectLanguages<Value extends ShikiLanguageSource = ShikiLanguageSource>(value: unknown): Record<string, Value> | undefined {
  if (value === null || typeof value !== 'object') return undefined;
  try {
    if (Array.isArray(value)) return undefined;
    const projected = Object.create(null) as Record<string, Value>;
    // Own-name discovery avoids Object.keys()/for-in's implicit enumerable-descriptor probe, so
    // one hostile Proxy descriptor cannot hide a later valid grammar. Structural reflection and
    // admitted enumerable grammars have separate limits: opaque/non-enumerable names never spend
    // an admission slot, while the total descriptor walk remains bounded.
    const keys = Object.getOwnPropertyNames(value);
    let inspected = 0;
    let admitted = 0;
    for (const key of keys) {
      if (inspected >= MAX_DIFF_LANGUAGE_INSPECTIONS || admitted >= MAX_DIFF_LANGUAGES) break;
      inspected += 1;
      const descriptor = getOwnDataDescriptor(value, key);
      if (
        descriptor === MISSING_OWN_DATA_DESCRIPTOR ||
        descriptor === UNSAFE_OWN_DATA_DESCRIPTOR ||
        !descriptor.enumerable
      )
        continue;
      Object.defineProperty(projected, key, {
        value: descriptor.value as Value,
        enumerable: true,
        configurable: false,
        writable: false,
      });
      admitted += 1;
    }
    return Object.freeze(projected);
  } catch {
    return undefined;
  }
}

export interface LyraDiffViewEventMap {
  'lr-copy': CustomEvent<LyraClipboardWriteSuccess>;
  'lr-copy-error': CustomEvent<LyraClipboardWriteFailure>;
  /** Fired whenever the search query, match count, or active match index changes, from
   *  `search()`/`searchNext()`/`searchPrevious()`/`clearSearch()`. */
  'lr-search-change': CustomEvent<LyraSearchChangeDetail>;
  /** A `highlights` entry's `[part="line-highlight-action"]` button was clicked or activated via
   *  Enter/Space. */
  'lr-highlight-activate': CustomEvent<HighlightActivateDetail>;
  /** Fired after an `anchor` property assignment or a `scrollToAnchor()` call is applied. */
  'lr-anchor-result': CustomEvent<AnchorResultDetail>;
}

/** The internal diff rendering layout -- `'unified'` (the default) is one interleaved column,
 *  `'split'` is two side-by-side columns derived from the same `LyraDiffOp[]`. */
export type LyraDiffViewLayout = 'unified' | 'split';

const DIFF_VIEW_LAYOUT = literalSetConverter<LyraDiffViewLayout>(
  ['unified', 'split'],
  'unified'
);

// Same one-line base every other `DocumentAnchorTarget()` adopter uses: the mixin takes a
// constructor, so the event map has to be bound before it is applied -- otherwise this component
// keeps `LyraElement`'s permissive default and its own `emit()` calls go unchecked.
class LyraDiffViewBase extends LyraElement<LyraDiffViewEventMap> {}

/**
 * `<lr-diff-view>` — a real two-string line diff (Hirschberg LCS alignment), rendered as
 * interleaved unified-diff output -- not diff-flavored syntax highlighting over an
 * already-formatted string (`lr-code-block`'s `language="diff"` only lexically colors a string
 * the consumer already unified-diffed; it has no two-string-compare entry point). First-party
 * invention (no Web Awesome equivalent).
 *
 * Adopts `DocumentAnchorTarget`: a `line-range` anchor addresses the 0-based index into the
 * rendered diff's own op sequence (`start`; an optional `end` covers a multi-line range for
 * `highlights`) -- not an old-file/new-file source line number, since those diverge on any
 * insertion or deletion. `scrollToAnchor()` resolves it, transparently expanding (and, for
 * `highlights`, painting through) any `contextLines` fold that currently hides the target run
 * rather than leaving it inaccessible behind a static marker. `search()` is a locale-aware
 * case-insensitive substring match over each rendered line's own text, one match per line
 * ordered by that same op index, built on the shared bounded viewer-search budget and
 * `internal/viewer-search.ts`'s `announceSearchResult()`.
 *
 * @customElement lr-diff-view
 * @event lr-copy - Fired after clipboard writing fulfills. The frozen shared outcome detail is
 *   `{ ok: true, text }`, where `text` is the full unified diff.
 * @event lr-copy-error - The clipboard write failed. The frozen shared outcome detail is
 *   `{ ok: false, text, reason, error }`, where
 *   `reason` is `'unsupported' | 'denied' | 'failed'`.
 * @event lr-search-change - Fired whenever the search query, match count, or active match index
 *   changes. `detail: { query, matchCount, matchCountExact, activeIndex }`. Search accepts at
 *   most 4,096 query code units, scans at most 4,000,000 line code units, and retains at most
 *   10,000 matches; `matchCountExact=false` identifies a ceiling-truncated lower bound.
 * @event lr-highlight-activate - A `highlights` entry's `[part="line-highlight-action"]` button
 *   was clicked or activated via Enter/Space. `detail: { highlightId }`.
 * @event lr-anchor-result - Fired after an `anchor` property assignment or a `scrollToAnchor()`
 *   call is applied. `detail: { found }`.
 * @cssprop --lr-diff-view-copy-hover-bg - Hover fill of the copy control.
 * @cssprop --lr-diff-view-copy-hover-color - Hover text color of the copy control.
 * @cssprop --lr-diff-view-copy-active-bg - Active fill of the copy control.
 * @cssprop --lr-diff-view-copy-active-color - Active text color of the copy control.
 * @cssprop --lr-diff-view-highlight-action-hover-bg - Hover fill of the highlight-action control.
 * @cssprop --lr-diff-view-highlight-action-hover-color - Hover text color of the highlight-action control.
 * @cssprop --lr-diff-view-highlight-action-active-bg - Active fill of the highlight-action control.
 * @cssprop --lr-diff-view-highlight-action-active-color - Active text color of the highlight-action control.
 * @csspart base - The root wrapper.
 * @csspart line - A single line. Carries `data-type="equal"|"add"|"remove"|"empty"|"fold"`
 *   (`"empty"` is an unbalanced-replace placeholder cell in `layout="split"` and never carries a
 *   `+`/`-` prefix; `"fold"` is the collapsed-unchanged-lines marker `contextLines` produces),
 *   `data-match`/`data-active-match` while a search result covers it, and `data-highlight`
 *   (the resolved tone, default `accent`) plus `data-active-highlight` while a `highlights` entry
 *   covers it. An added or removed line wraps its text in `<ins>`/`<del>`.
 * @csspart line-highlight-action - The focusable button a resolved `highlights` entry adds to the
 *   line it first covers; emits `lr-highlight-activate`.
 * @csspart copy-button - The copy affordance, only rendered while `copyable`; pinned to the top
 *   while the view scrolls.
 * @csspart limit - The localized render-limit fallback or syntax-highlighting limit notice.
 * @csspart side - One column in `layout="split"` (`data-side="old"|"new"`).
 * @cssprop [--lr-diff-view-max-height=none] - Cap on `[part="base"]`'s block size, past which the
 *   view scrolls internally. The `maxHeight` property sets this token inline on `[part="base"]`.
 * @cssprop [--lr-diff-view-font=var(--lr-font-mono)] - Font family used for the diff lines.
 * @cssprop [--lr-diff-view-add-bg=var(--lr-color-success-quiet)] - Added-line background.
 * @cssprop [--lr-diff-view-add-color=var(--lr-color-success)] - Added-line text color.
 * @cssprop [--lr-diff-view-remove-bg=var(--lr-color-danger-quiet)] - Removed-line background.
 * @cssprop [--lr-diff-view-remove-color=var(--lr-color-danger)] - Removed-line text color.
 * @cssprop [--lr-diff-view-fold-bg=var(--lr-color-surface-raised)] - Fold-marker background.
 * @cssprop [--lr-diff-view-fold-color=var(--lr-color-text-quiet)] - Fold-marker text color.
 * @cssprop [--lr-diff-view-match-color=var(--lr-color-warning)] - Outline color of a line
 *   containing a non-active search match.
 * @cssprop [--lr-diff-view-active-match-color=var(--lr-color-warning)] - Outline color of the
 *   line containing the active search match.
 * @cssprop [--lr-diff-view-highlight-accent-bg=var(--lr-color-brand-quiet)] - Background of an
 *   `accent`-tone (the default) `highlights` line.
 * @cssprop [--lr-diff-view-highlight-success-bg=var(--lr-color-success-quiet)] - Background of a
 *   `success`-tone `highlights` line.
 * @cssprop [--lr-diff-view-highlight-warning-bg=var(--lr-color-warning-quiet)] - Background of a
 *   `warning`-tone `highlights` line.
 * @cssprop [--lr-diff-view-highlight-danger-bg=var(--lr-color-danger-quiet)] - Background of a
 *   `danger`-tone `highlights` line.
 * @cssprop [--lr-diff-view-highlight-neutral-bg=var(--lr-color-surface-raised)] - Background of a
 *   `neutral`-tone `highlights` line.
 * @cssprop [--lr-diff-view-highlight-active-outline=var(--lr-color-brand)] - Outline of the line
 *   whose covering highlight is `activeHighlightId`.
 * @cssprop --lr-icon-button-bg - Resting background of the copy and highlight-action buttons.
 * @cssprop --lr-icon-button-border - Resting border of the copy and highlight-action buttons.
 * @cssprop --lr-icon-button-color - Resting foreground of the copy and highlight-action buttons.
 * @cssprop --lr-icon-button-radius - Corner radius of the copy and highlight-action buttons.
 * @status stable
 * @since 4.0.0
 */
export class LyraDiffView extends DocumentAnchorTarget(LyraDiffViewBase) {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    anchorJumped: LYRA_DEFAULT_anchorJumped,
    anchorJumpedToPage: LYRA_DEFAULT_anchorJumpedToPage,
    anchorNotFound: LYRA_DEFAULT_anchorNotFound,
    copied: LYRA_DEFAULT_copied,
    copy: LYRA_DEFAULT_copy,
    copyDiff: LYRA_DEFAULT_copyDiff,
    copyFailed: LYRA_DEFAULT_copyFailed,
    diffViewHiddenLines: LYRA_DEFAULT_diffViewHiddenLines,
    diffViewHighlightLimit: LYRA_DEFAULT_diffViewHighlightLimit,
    diffViewLabel: LYRA_DEFAULT_diffViewLabel,
    diffViewNewLabel: LYRA_DEFAULT_diffViewNewLabel,
    diffViewOldLabel: LYRA_DEFAULT_diffViewOldLabel,
    diffViewTooLarge: LYRA_DEFAULT_diffViewTooLarge,
    highlightOfTotal: LYRA_DEFAULT_highlightOfTotal,
    highlightWithLabel: LYRA_DEFAULT_highlightWithLabel,
    viewerSearchActiveMatch: LYRA_DEFAULT_viewerSearchActiveMatch,
    viewerSearchMatchCount: LYRA_DEFAULT_viewerSearchMatchCount,
    viewerSearchNoMatches: LYRA_DEFAULT_viewerSearchNoMatches,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles, srOnly];

  /** The "before" text. Default `''` renders an all-additions diff of `newText`. */
  @property({ attribute: false }) oldText = '';

  /** The "after" text. Default `''` renders an all-removals diff of `oldText`. */
  @property({ attribute: false }) newText = '';

  /** Shows a copy-to-clipboard button for the full unified-diff text. `false` (the default)
   *  renders no button. */
  @property({ type: Boolean, reflect: true }) copyable = false;

  /** A CSS length (e.g. `"20rem"`); once set, the view scrolls internally past this height
   *  instead of growing the page. Invalid values are ignored. */
  @property({ attribute: 'max-height' }) maxHeight = '';

  /** `'unified'` (the default) renders a single interleaved `<pre>`; `'split'` renders two
   *  side-by-side columns derived from the same `LyraDiffOp[]` (see `pairOpsForSplit()`).
   *  Unsupported attributes and untyped writes normalize to reflected `unified`. */
  @property({ reflect: true, converter: DIFF_VIEW_LAYOUT })
  layout: LyraDiffViewLayout = 'unified';

  /** A shiki-recognized language id. Highlighting activates only when this has a matching entry in
   *  `languages` or `languageLoaders` -- there is deliberately no default full-table
   *  `lr-code-block`-style fallback, so this component never reaches shiki's dynamic-import table. */
  @property() language = '';

  /** Resolved grammar definitions this instance can highlight. If either input exceeds 8,192
   *  UTF-16 code units, both sides retain their full
   *  plain source and a localized `limit` notice replaces syntax highlighting. */
  @property({ attribute: false }) languages?: Readonly<
    Record<string, ShikiLanguageInput>
  > | undefined;

  /** Optional lazy grammar loaders. Concrete `languages` entries take priority on duplicate keys;
   * only a requested loader runs. Unset preserves concrete-grammar highlighting.
   * Assign a new map object after changing entries. */
  @property({ attribute: false }) languageLoaders?: Readonly<Record<string, ShikiLanguageLoader>>;

  /** How many unchanged lines to keep visible immediately before/after each change. Default
   *  `undefined` renders every line unconditionally. Set
   *  to a finite number `>= 0` to collapse a longer run of unchanged lines behind a single fold
   *  marker reporting how many lines it hides -- the same context-window convention unified diffs
   *  and `git diff`'s `-U<n>` use. A negative or non-finite value is treated as unset (no folding). */
  @property({ converter: blankNumberConverter(undefined), attribute: 'context-lines' }) contextLines?: number;

  /** Maximum lines accepted on either input side before rendering a bounded fallback. Defaults
   *  to `5000`. `Infinity` relaxes this line-count limit; aggregate text and comparison work
   *  remain bounded. All values also enforce a hard ceiling of 10,000 diff operations before
   *  rendering (at most 10,000 unified lines or 20,000 split cells, including empty cells).
   *  Above the ceiling a localized `limit` fallback replaces the diff. Rows use
   *  `content-visibility: auto` to defer offscreen paint. */
  @property({ converter: blankNumberConverter(5000), attribute: 'max-lines' }) maxLines = 5000;

  /** Anchor kinds this component resolves via `scrollToAnchor()`. Feature-detectable capability
   *  mirror -- the same pattern every other `DocumentAnchorTarget`-adopting viewer uses for this
   *  field. */
  override readonly anchorKinds: readonly LyraAnchorKind[] = ['line-range'];

  private readonly copyFeedback = new KeyedCopyFeedback(this);
  private get copyStatus(): CopyStatus {
    const feedback = this.copyFeedback.state;
    return feedback === null ? 'rest' : feedback.ok ? 'success' : 'error';
  }
  @state() private diffTooLarge = false;

  @state() private searchMatches: DiffSearchMatch[] = [];
  private searchMatchCountExact = true;
  @state() private searchActiveIndex = -1;
  private searchQuery = '';
  private lastSearchLocale = '';
  private pendingSearchResetEvent = false;
  /** Diff ops a `scrollToAnchor()`/search navigation revealed out of a `contextLines` fold --
   *  the whole equal-run one of them belongs to renders unfolded instead of behind its marker.
   *  Reset whenever `diffOps` itself is recomputed (the previous ops are no longer reachable). */
  @state() private forcedVisibleOps: ReadonlySet<LyraDiffOp> = new Set();
  private readonly searchAnnouncements = new AnnouncementSinkController(this, { eager: ['polite'] });
  private readonly searchAnnouncer = new Announcer({
    onFlush: (text) => this.searchAnnouncements.announcePolite(text),
  });

  @state() private highlightedOldLines: string[] | null = null;
  @state() private highlightedNewLines: string[] | null = null;
  /** Shiki markup carries both themes' token colors; this selects the dark ones once highlighted
   *  lines are shown on a dark palette. */
  @state() private isDarkTheme = false;
  /** Created once highlighted markup first shows; plain lines never observe the theme. */
  private themeWatched = false;
  private highlightToken = 0;
  private loadHighlighterCore: (languages: Record<string, ShikiLanguageInput>) => Promise<ShikiHighlighterCore | null> =
    loadShikiHighlighterCore;

  /** Invalidates clipboard outcomes when another activation, source change, disconnect, or
   * adoption makes the pending write obsolete. */
  private copyGeneration = 0;
  private scrollGeneration = 0;
  private searchGeneration = 0;

  /** Canonical scalar text and grammar-map inputs. Every later diff/highlight read uses these
   * admitted values instead of re-reading caller-owned public properties. */
  private oldTextSnapshot = '';
  private newTextSnapshot = '';
  private languageSnapshot = '';
  private languagesSnapshot?: Record<string, ShikiLanguageSource>;

  // The O(n*m) LCS computation only needs rerunning when the compared texts or their ceiling
  // changes. A render triggered purely by copy feedback toggling reuses the same result.
  private diffOps: LyraDiffOp[] = [];
  /** O(1) reverse lookup from an op reference (rendered as `[part="line"]`, in both unified and
   *  split layouts, since both derive from this same array) to its stable 0-based `line-range`
   *  anchor index. Rebuilt in lockstep with `diffOps` -- every op is a fresh object literal each
   *  recompute, so a stale entry can never alias a same-shaped later op. */
  private opIndexMap = new Map<LyraDiffOp, number>();
  private pairedOpMap = new Map<LyraDiffOp, LyraDiffOp>();
  private inlineDiffCache = new WeakMap<LyraDiffOp, readonly LyraInlineDiffSegment[] | null>();
  /** `pairOpsForSplit()` of the current `diffOps`, reused across highlight/search/locale renders. */
  private splitRows?: { ops: LyraDiffOp[]; rows: LyraDiffSplitRow[] };
  private baseElement: HTMLElement | null = null;
  private virtualList: LyraVirtualList | null = null;
  private virtualListLoad?: Promise<void>;
  /** The comparison for which the list element could not be loaded; all its lines are rendered. */
  private virtualListFailedFor?: LyraDiffOp[];
  private virtualRowIndexByOpIndex?: Map<number, number>;
  private virtualScroller: Element | undefined;
  private hostHadExternalBlockSize = false;
  private unifiedVirtualCache?: {
    ops: LyraDiffOp[];
    contextLines: number | undefined;
    forcedVisibleOps: ReadonlySet<LyraDiffOp>;
    source: LyraVirtualListIndexedSource<DiffVirtualUnifiedRow>;
    rowIndexByOpIndex: Map<number, number>;
    count: number;
  };
  private splitVirtualCache?: {
    ops: LyraDiffOp[];
    contextLines: number | undefined;
    forcedVisibleOps: ReadonlySet<LyraDiffOp>;
    source: LyraVirtualListIndexedSource<DiffVirtualSplitRow>;
    rowIndexByOpIndex: Map<number, number>;
    count: number;
  };

  private loadVirtualList: () => Promise<unknown> = () => import('../../lr-virtual-list.js');

  private get virtualListDefined(): boolean {
    return isDefinedForRoot(this.renderRoot, tag('virtual-list'));
  }

  private get virtualListUnavailable(): boolean {
    return !this.virtualListDefined &&
      (this.virtualListFailedFor === this.diffOps || missingInScope(this.renderRoot, [tag('virtual-list')]).length > 0);
  }

  private ensureVirtualList(): void {
    if (this.virtualListDefined || this.virtualListLoad) return;
    let load!: Promise<void>;
    const ops = this.diffOps;
    load = (async () => {
      try {
        await registerForRoot(this.renderRoot, [tag('virtual-list')], this.loadVirtualList);
        if (this.isConnected) this.requestUpdate();
      } catch {
        // A list that never upgrades would stay empty; the next comparison tries again.
        this.virtualListFailedFor = ops;
        if (this.isConnected) this.requestUpdate();
      } finally {
        if (this.virtualListLoad === load) this.virtualListLoad = undefined;
      }
    })();
    this.virtualListLoad = load;
  }

  private resolveVirtualScroller(): Element | undefined {
    return this.virtualScroller ?? this.baseElement ?? undefined;
  }

  private readonly stopInternalListEvent = (event: Event): void => {
    event.stopPropagation();
  };

  private readonly onVirtualRangeChange = (event: Event): void => {
    event.stopPropagation();
    queueMicrotask(() => {
      if (this.isConnected) this.syncActiveMatch();
    });
  };

  private activeMatchElements: HTMLElement[] = [];
  private matchedOpIndexesCache?: {
    readonly matches: readonly DiffSearchMatch[];
    readonly set: ReadonlySet<number>;
  };
  private highlightOpsCache?: {
    readonly ops: readonly LyraDiffOp[];
    readonly highlights: readonly LyraHighlight[];
    readonly activeHighlightId: string | null;
    readonly resolved: {
      perOp: Map<LyraDiffOp, LyraHighlight>;
      owners: Map<LyraHighlight, LyraDiffOp>;
      order: Map<LyraHighlight, number>;
      total: number;
    };
  };
  private currentLineContext?: ReturnType<LyraDiffView['lineRenderContext']>;
  private lastRenderedVirtualSource?: object;
  private pendingVirtualRowRefresh = false;

  private activeMatchOpIndex(): number {
    return this.searchMatches[this.searchActiveIndex]?.opIndex ?? -1;
  }

  private matchedOpIndexes(): ReadonlySet<number> {
    if (this.matchedOpIndexesCache?.matches === this.searchMatches) {
      return this.matchedOpIndexesCache.set;
    }
    const set = new Set<number>();
    for (let index = 0; index < this.searchMatches.length; index += 1) {
      set.add(this.searchMatches[index]!.opIndex);
    }
    this.matchedOpIndexesCache = { matches: this.searchMatches, set };
    return set;
  }

  /** Patches `data-active-match` directly on affected lines so stepping search matches never
   *  re-runs `renderUnified()`/`renderSplit()` or rebuilds virtual-list render callbacks. */
  private syncActiveMatch(): void {
    const activeOp = this.activeMatchOpIndex();
    if (activeOp < 0) {
      for (const stale of this.renderRoot.querySelectorAll<HTMLElement>('[part="line"][data-active-match]')) {
        stale.removeAttribute('data-active-match');
      }
      this.activeMatchElements = [];
      return;
    }
    for (const previous of this.activeMatchElements) {
      if (previous.isConnected && Number(previous.getAttribute('data-op-index')) !== activeOp) {
        previous.removeAttribute('data-active-match');
      }
    }
    const next = Array.from(
      this.renderRoot.querySelectorAll<HTMLElement>(`[part="line"][data-op-index="${activeOp}"]`),
    );
    for (const element of next) {
      if (!element.hasAttribute('data-active-match')) element.setAttribute('data-active-match', '');
    }
    this.activeMatchElements = next;
  }

  private readonly bindBaseElement = (element: Element | undefined): void => {
    this.baseElement = (element as HTMLElement | undefined) ?? null;
    if (this.virtualList) this.virtualList.scrollElement = this.resolveVirtualScroller();
  };

  private readonly bindVirtualList = (element: Element | undefined): void => {
    this.virtualList = (element as LyraVirtualList | undefined) ?? null;
    if (this.virtualList) this.virtualList.scrollElement = this.resolveVirtualScroller();
    else this.lastRenderedVirtualSource = undefined;
  };

  protected override async getUpdateComplete(): Promise<boolean> {
    const result = await super.getUpdateComplete();
    // The list is wanted only once the height is measured, and one that fails asks for a render without it.
    while (this.virtualListLoad || this.isUpdatePending) {
      await this.virtualListLoad;
      await super.getUpdateComplete();
    }
    if (this.virtualList?.updateComplete) {
      await this.virtualList.updateComplete;
      this.syncActiveMatch();
    }
    return result;
  }

  /** Keeps every capped-height scroll body keyboard-scrollable while it overflows, re-measuring it
   *  after each render (a layout switch or a longer line can change overflow without a resize). */
  private readonly scrollRegions = trackScrollRegions(this, () => {
    const name = hostAriaLabel(this) ?? this.localize('diffViewLabel');
    return Array.from(this.renderRoot.querySelectorAll<HTMLElement>('[part="base"], [part="side"]'), (el) => ({
      el,
      name: el.matches('[part="base"]') ? name : undefined,
    }));
  });

  protected override willUpdate(changed: PropertyValues): void {
    if (changed.has('oldText') || changed.has('newText') || changed.has('maxLines')) {
      this.scrollGeneration++;
      this.searchGeneration++;
      // Retire the old document before super starts any newly assigned declarative anchor.
      this.cancelPendingAnchor();
    }
    super.willUpdate(changed);
    if (!this.hasUpdated || changed.has('oldText') || changed.has('newText')) {
      const oldText = this.oldText;
      const newText = this.newText;
      this.oldTextSnapshot = typeof oldText === 'string' ? oldText : '';
      this.newTextSnapshot = typeof newText === 'string' ? newText : '';
    }
    if (!this.hasUpdated || changed.has('language')) {
      const language = this.language;
      this.languageSnapshot = typeof language === 'string' ? language : '';
    }
    // Selecting another language keeps the admitted grammar snapshot, and with it the highlighter
    // built for that snapshot; only a new grammar map re-projects it.
    if (!this.hasUpdated || changed.has('languages') || changed.has('languageLoaders')) {
      const languages = projectLanguages<ShikiLanguageInput>(this.languages);
      if (this.languageLoaders === undefined) {
        this.languagesSnapshot = languages;
      } else {
        // Admit each caller-owned map before combining, then retain the existing total ceiling.
        // Concrete entries come first so adding loaders cannot displace admitted concrete keys.
        const loaders = projectLanguages<ShikiLanguageLoader>(this.languageLoaders);
        this.languagesSnapshot = projectLanguages(combineShikiLanguageSources(languages, loaders));
      }
    }
    if (
      this.hasUpdated &&
      (changed.has('oldText') || changed.has('newText') || changed.has('copyable') || changed.has('maxLines'))
    ) {
      this.resetCopyFeedback();
    }
    if (changed.has('oldText') || changed.has('newText') || changed.has('maxLines')) {
      const oldLines = splitLines(this.oldTextSnapshot);
      const newLines = splitLines(this.newTextSnapshot);
      const maxLines =
        this.maxLines === Number.POSITIVE_INFINITY ? Number.POSITIVE_INFINITY : finiteCount(this.maxLines, 5000);
      const characterCount = this.oldTextSnapshot.length + this.newTextSnapshot.length;
      const exceedsInputLimit =
        oldLines.length > maxLines ||
        newLines.length > maxLines ||
        characterCount > MAX_DIFF_CHARACTERS;
      const computed = exceedsInputLimit
        ? null
        : computeLineDiffBounded(oldLines, newLines, MAX_DIFF_COMPARISONS);
      if (computed === null || computed.length > MAX_DIFF_RENDERED_LINES) {
        this.diffTooLarge = true;
        this.diffOps = [];
      } else {
        this.diffTooLarge = false;
        this.diffOps = computed;
      }
      this.opIndexMap = new Map(this.diffOps.map((op, index) => [op, index]));
      this.pairedOpMap = buildPairedOpMap(this.diffOps);
      this.inlineDiffCache = new WeakMap();
      this.virtualRowIndexByOpIndex = undefined;
      this.unifiedVirtualCache = undefined;
      this.splitVirtualCache = undefined;
      // Every op above is a fresh object literal, so a previously forced-visible/matched op can
      // never alias one in the new array -- both reset alongside it.
      this.pendingSearchResetEvent ||= this.hasSearchState();
      this.forcedVisibleOps = new Set();
      this.searchQuery = '';
      this.searchMatches = [];
      this.searchMatchCountExact = true;
      this.searchActiveIndex = -1;
    }
    if (
      changed.has('oldText') ||
      changed.has('newText') ||
      changed.has('language') ||
      changed.has('languages') ||
      changed.has('languageLoaders') ||
      changed.has('maxLines')
    ) {
      this.syncHighlight();
    }
    if (changed.has('highlightedOldLines') || changed.has('highlightedNewLines')) this.refreshDarkTheme();
  }

  /** Resolves the palette only while highlighted markup is shown; plain lines need no theme. */
  private refreshDarkTheme(): void {
    const highlighted = this.highlightedOldLines !== null || this.highlightedNewLines !== null;
    if (highlighted && !this.themeWatched) {
      this.themeWatched = true;
      new ThemeWatcher(this, () => this.refreshDarkTheme());
    }
    this.isDarkTheme = highlighted && resolveIsDarkTheme(this);
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed); // reaches DocumentAnchorTarget's own live-region wiring
    if (this.pendingVirtualRowRefresh) {
      this.pendingVirtualRowRefresh = false;
      // An element whose definition has not arrived has no such method; it renders these rows once upgraded.
      this.virtualList?.requestUpdate?.('renderItem', null);
    }
    this.syncActiveMatch();
    if (this.pendingSearchResetEvent) {
      this.pendingSearchResetEvent = false;
      this.emitSearchChange();
    }
    const locale = this.effectiveLocale;
    if (locale !== this.lastSearchLocale) {
      const query = this.searchQuery;
      this.lastSearchLocale = locale;
      if (query)
        this.scheduleAfterUpdate(() => {
          // A clear or a source change before this runs retired the query; never search for ''.
          if (this.searchQuery === query) void this.search(query);
        }, 'search');
    }
  }

  private hasSearchState(): boolean {
    return (
      this.searchQuery !== '' ||
      this.searchMatches.length > 0 ||
      !this.searchMatchCountExact ||
      this.searchActiveIndex !== -1
    );
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) {
      this.syncHighlight();
      this.refreshDarkTheme();
    }
    const ownerWindow = this.ownerDocument.defaultView;
    if (ownerWindow) this.searchAnnouncer.setTimerHost(ownerWindow);
  }

  override disconnectedCallback(): void {
    this.highlightToken++;
    this.scrollGeneration++;
    this.searchGeneration++;
    super.disconnectedCallback(); // reaches DocumentAnchorTarget's own cleanup (anchor retry)
    this.resetCopyFeedback();
    this.searchAnnouncer.cancel();
  }

  override adoptedCallback(): void {
    this.highlightToken++;
    this.scrollGeneration++;
    this.searchGeneration++;
    super.adoptedCallback();
    // A disconnected node can be adopted without receiving another disconnect notification.
    this.resetCopyFeedback();
    this.searchAnnouncements.adopted();
    const ownerWindow = this.ownerDocument.defaultView;
    if (ownerWindow) this.searchAnnouncer.setTimerHost(ownerWindow);
  }

  private resetCopyFeedback(): void {
    this.copyGeneration += 1;
    this.copyFeedback.clear();
  }

  private get highlightLimited(): boolean {
    return this.oldTextSnapshot.length > SHIKI_SOURCE_MAX_CODE_UNITS || this.newTextSnapshot.length > SHIKI_SOURCE_MAX_CODE_UNITS;
  }

  private syncHighlight(): void {
    const token = ++this.highlightToken;
    if (this.diffTooLarge || this.highlightLimited) {
      this.highlightedOldLines = null;
      this.highlightedNewLines = null;
      return;
    }
    const lang = this.languageSnapshot;
    const languages = this.languagesSnapshot;
    if (!lang || !languages || !Object.hasOwn(languages, lang)) {
      this.highlightedOldLines = null;
      this.highlightedNewLines = null;
      return;
    }
    // The new diff operations must never reuse markup from the previous source while loading.
    this.highlightedOldLines = null;
    this.highlightedNewLines = null;
    let loading: Promise<ShikiHighlighterCore | null>;
    try {
      loading = this.loadHighlighterCore(resolvedShikiLanguages(languages));
    } catch {
      this.highlightedOldLines = null;
      this.highlightedNewLines = null;
      return;
    }
    void loading.then(
      async (hl) => {
        if (token !== this.highlightToken || !this.isConnected) return; // superseded or disconnected
        if (!hl) {
          this.highlightedOldLines = null;
          this.highlightedNewLines = null;
          return;
        }
        const loaded = await ensureShikiLanguageLoaded(hl, lang, languages[lang]!);
        if (token !== this.highlightToken || !this.isConnected) return;
        if (!loaded) {
          this.highlightedOldLines = null;
          this.highlightedNewLines = null;
          return;
        }
        this.highlightedOldLines = this.tokenizeLines(hl, this.oldTextSnapshot, lang);
        this.highlightedNewLines = this.tokenizeLines(hl, this.newTextSnapshot, lang);
      },
      () => {
        if (token !== this.highlightToken) return;
        this.highlightedOldLines = null;
        this.highlightedNewLines = null;
      },
    );
  }

  private tokenizeLines(hl: ShikiHighlighterCore, text: string, lang: string): string[] | null {
    return text === '' ? [] : tokenizeToLines(hl, text, lang, this.ownerDocument);
  }

  /** Computes which `equal` ops a fold marker should hide, keyed by object identity (not array
   *  index) so the same result works for both `renderUnified()`'s flat op sequence and
   *  `renderSplit()`'s `pairOpsForSplit()` rows -- an equal op's `LyraDiffOp` object is the exact same
   *  reference in both places. `foldBefore` maps the first hidden `equal` op of a leading or
   *  interior hidden run to how many lines that run hid (the marker renders in place of that run;
   *  keying on an `equal` op ensures `renderSplit()` always encounters it even when
   *  `contextLines === 0` leaves an `add`/`remove` immediately after a leading run); a trailing
   *  hidden run's count surfaces separately as `trailingFold`. Only maximal `equal` runs are ever
   *  folded -- `add`/`remove` ops are always visible. A run that is both the very first and very
   *  last thing in the diff (i.e. `oldText` and `newText` are identical) is never folded: there is
   *  no adjacent change to give context around. */
  private computeFolds(): {
    visible: Set<LyraDiffOp>;
    foldBefore: Map<LyraDiffOp, number>;
    trailingFold: number;
  } {
    const ops = this.diffOps;
    const visible = new Set<LyraDiffOp>(ops);
    const foldBefore = new Map<LyraDiffOp, number>();
    let trailingFold = 0;
    const ctx =
      this.contextLines == null || !Number.isFinite(this.contextLines) || this.contextLines < 0
        ? undefined
        : finiteCount(this.contextLines);
    if (ctx === undefined) return { visible, foldBefore, trailingFold };
    let i = 0;
    while (i < ops.length) {
      if (ops[i]!.type !== 'equal') {
        i++;
        continue;
      }
      let j = i;
      while (j < ops.length && ops[j]!.type === 'equal') j++;
      const runLength = j - i;
      const isLeading = i === 0;
      const isTrailing = j === ops.length;
      let runHasForcedReveal = false;
      if (this.forcedVisibleOps.size > 0) {
        for (let k = i; k < j; k++) {
          if (this.forcedVisibleOps.has(ops[k]!)) {
            runHasForcedReveal = true;
            break;
          }
        }
      }
      if (isLeading && isTrailing) {
        // Nothing changed anywhere in the diff -- show it all, there's no change to fold around.
      } else if (runHasForcedReveal) {
        // A scrollToAnchor()/search() navigation target (or, for a multi-line highlight, any op it
        // covers) landed inside this run -- show the whole run instead of computing a fold, so the
        // target is never left stranded behind a marker with no expand affordance.
      } else if (isLeading) {
        const hidden = Math.max(0, runLength - ctx);
        if (hidden > 0) {
          for (let k = i; k < i + hidden; k++) visible.delete(ops[k]!);
          foldBefore.set(ops[i]!, hidden);
        }
      } else if (isTrailing) {
        const shown = Math.min(ctx, runLength);
        const hidden = runLength - shown;
        if (hidden > 0) {
          for (let k = i + shown; k < j; k++) visible.delete(ops[k]!);
          trailingFold = hidden;
        }
      } else if (runLength > ctx * 2) {
        const hiddenStart = i + ctx;
        const hiddenEnd = j - ctx;
        for (let k = hiddenStart; k < hiddenEnd; k++) visible.delete(ops[k]!);
        foldBefore.set(ops[hiddenStart]!, hiddenEnd - hiddenStart);
      }
      i = j;
    }
    return { visible, foldBefore, trailingFold };
  }

  private foldMarker(count: number): TemplateResult {
    const text = this.localize('diffViewHiddenLines', undefined, {
      count: getNumberFormat(this.effectiveLocale).format(count),
      pluralCount: count,
    });
    return html`<div part="line" data-type="fold">${text}</div>`;
  }

  // -- anchor / search / highlights -----------------------------------------------------------

  /** Force-reveals folded equal-runs `ops` belong to (a no-op when `contextLines` is unset or
   *  every target op is already visible), then waits for that to render before querying DOM lines. */
  private async revealOps(ops: readonly LyraDiffOp[]): Promise<void> {
    if (this.contextLines !== undefined) {
      const { visible } = this.computeFolds();
      let next: Set<LyraDiffOp> | undefined;
      for (const op of ops) {
        if (op.type === 'equal' && !visible.has(op) && !this.forcedVisibleOps.has(op)) {
          next ??= new Set(this.forcedVisibleOps);
          next.add(op);
        }
      }
      if (next) this.forcedVisibleOps = next;
    }
    await this.updateComplete;
  }

  private lineElementForOpIndex(index: number): HTMLElement | null {
    return this.renderRoot.querySelector(`[data-op-index="${index}"]`);
  }

  /** Captures both rendered operations and same-task public source changes. */
  private scrollAuthority(): () => boolean {
    const generation = this.scrollGeneration;
    const document = this.ownerDocument;
    const ops = this.diffOps;
    const oldText = this.oldText;
    const newText = this.newText;
    const maxLines = this.maxLines;
    return () => (
      this.isConnected && this.ownerDocument === document &&
      this.scrollGeneration === generation && this.diffOps === ops &&
      this.oldText === oldText && this.newText === newText && Object.is(this.maxLines, maxLines)
    );
  }

  /** Reveals the op at `index` (and, for a highlight range, every op through `end`) and scrolls
   *  the first into view inside this viewer's own scrollers. */
  private async scrollOpIndexIntoView(index: number, isCurrent = this.scrollAuthority(), end = index): Promise<boolean> {
    await this.revealOps(this.diffOps.slice(index, Math.max(index, end) + 1));
    if (!isCurrent()) return false;
    if (typeof this.virtualList?.scrollToIndex === 'function' && this.virtualRowIndexByOpIndex) {
      const rowIndex = this.virtualRowIndexByOpIndex.get(index);
      if (rowIndex !== undefined) {
        this.virtualList.scrollToIndex(rowIndex, { align: 'auto', behavior: 'auto' });
        await Promise.resolve();
        if (!isCurrent()) return false;
        await this.virtualList.updateComplete;
        if (!isCurrent()) return false;
      }
    }
    const target = this.lineElementForOpIndex(index);
    if (!target) return false;
    const bodies = this.scrollRegions.elements();
    const overflows = (body: HTMLElement): boolean =>
      body.scrollHeight > body.clientHeight || body.scrollWidth > body.clientWidth;
    if (!bodies.some((body) => body.contains(target) && overflows(body))) return true;
    const side = this.layout === 'split'
      ? bodies.find((body) => body.matches('[part="side"]') && body.contains(target))
      : undefined;
    const base = this.baseElement;
    if (side) {
      revealInKnownScrollers(target, { horizontal: side, vertical: base });
    } else {
      revealInKnownScrollers(target, base);
    }
    return true;
  }

  /** Resolves a `line-range` anchor by scrolling the line at its 0-based `start` op index into
   *  view, first expanding any `contextLines` fold currently hiding it. `end` only widens the
   *  folds expanded; the scroll target is always `start`. */
  protected override async applyAnchor(anchor: LyraAnchor): Promise<boolean> {
    const range = readLineRangeAnchor(anchor, this.diffOps.length);
    if (!range) return false;
    // A highlight's multi-line range paints through every fold it spans, not only the first.
    return this.scrollOpIndexIntoView(range.start, this.scrollAuthority(), range.end);
  }

  /** Host-supplied `highlights` resolved against `this.diffOps`, keyed by the covered op. A
   *  `line-range` entry paints every op in its `[start, end]` span (`end` clamped to the last op; a `start` outside the diff paints nothing, as `applyAnchor` rejects it), first-array-order
   *  highlight winning any overlap; `owners` records the first (lowest-index) op each highlight
   *  wins, the one that renders the focusable `[part="line-highlight-action"]` button; `order`
   *  positions each resolved highlight (0-based) for that button's accessible name, and `total`
   *  is the resolved-set size, mirroring `<lr-xml-viewer>`'s `highlightActionLabel()` numbering. */
  private resolvedHighlightOps(): {
    perOp: Map<LyraDiffOp, LyraHighlight>;
    owners: Map<LyraHighlight, LyraDiffOp>;
    order: Map<LyraHighlight, number>;
    total: number;
  } {
    const ops = this.diffOps;
    if (
      this.highlightOpsCache &&
      this.highlightOpsCache.ops === ops &&
      this.highlightOpsCache.highlights === this.highlights &&
      this.highlightOpsCache.activeHighlightId === this.activeHighlightId
    ) {
      return this.highlightOpsCache.resolved;
    }
    const perOp = new Map<LyraDiffOp, LyraHighlight>();
    const owners = new Map<LyraHighlight, LyraDiffOp>();
    const order = new Map<LyraHighlight, number>();
    if (ops.length === 0) {
      const resolved = { perOp, owners, order, total: 0 };
      this.highlightOpsCache = { ops, highlights: this.highlights, activeHighlightId: this.activeHighlightId, resolved };
      return resolved;
    }
    // The `highlights` snapshot already holds unique ids.
    for (const highlight of prioritizedHighlightCandidates(this.highlights, this.activeHighlightId)) {
      if (order.size >= VIEWER_PAINTED_HIGHLIGHT_LIMIT) break;
      const range = readLineRangeAnchor(highlight.anchor, ops.length);
      if (!range) continue;
      let resolvedAny = false;
      for (let index = range.start; index <= range.end; index++) {
        const op = ops[index]!;
        resolvedAny = true;
        if (perOp.has(op)) continue;
        perOp.set(op, highlight);
        if (!owners.has(highlight)) owners.set(highlight, op);
      }
      if (resolvedAny) order.set(highlight, order.size);
    }
    const resolved = { perOp, owners, order, total: order.size };
    this.highlightOpsCache = { ops, highlights: this.highlights, activeHighlightId: this.activeHighlightId, resolved };
    return resolved;
  }

  /** The localized accessible name/label of one highlight's action button -- its own `label` when
   *  the host supplied one, otherwise its position in the resolved set. Mirrors `<lr-xml-viewer>`. */
  private highlightActionLabel(highlight: LyraHighlight, index: number, total: number): string {
    if (highlight.label) return this.localize('highlightWithLabel', undefined, { label: highlight.label });
    const numberFormat = getNumberFormat(this.effectiveLocale);
    return this.localize('highlightOfTotal', undefined, {
      index: numberFormat.format(index + 1),
      total: numberFormat.format(total),
    });
  }

  private activateHighlight(highlight: LyraHighlight): void {
    this.emit('lr-highlight-activate', { highlightId: highlight.id });
  }

  private emitSearchChange(): void {
    const generation = this.searchGeneration;
    const isCurrent = this.scrollAuthority();
    this.emit('lr-search-change', viewerSearchDetail(
      this.searchQuery, this.searchMatches.length, this.searchMatchCountExact, this.searchActiveIndex,
    ));
    if (generation !== this.searchGeneration || !isCurrent()) return;
    announceSearchResult(
      (key, fallback, values) => this.localize(key, fallback, values),
      this.searchAnnouncer,
      this.effectiveLocale,
      this.searchMatches.length,
      this.searchActiveIndex,
    );
  }

  private recomputeSearchMatches(): void {
    this.lastSearchLocale = this.effectiveLocale;
    const boundedQuery = boundedViewerSearchQuery(this.searchQuery, this.effectiveLocale);
    const needle = boundedQuery.needle;
    const matches: DiffSearchMatch[] = [];
    let matchCountExact = boundedQuery.accepted;
    if (boundedQuery.accepted && needle) {
      const budget = new ViewerSearchWorkBudget();
      const locale = this.effectiveLocale;
      const asciiSafe = isAsciiLowerSafeLocale(locale);
      // One match per admitted diff op keeps retained matches within the rendered-line cap.
      for (let index = 0; index < this.diffOps.length; index++) {
        const text = this.diffOps[index]!.text;
        let matched: boolean;
        if (asciiSafe && isAsciiText(text)) {
          if (text.length === 0) {
            budget.consume('');
            matched = false;
          } else if (budget.remainingWork >= text.length * 2) {
            budget.consume(text);
            budget.consume(text);
            matched = text.toLowerCase().includes(needle);
          } else {
            matched = budget.includes(text, needle, locale);
          }
        } else {
          matched = budget.includes(text, needle, locale);
        }
        if (matched) matches.push({ opIndex: index });
        if (!budget.complete) {
          matchCountExact = false;
          break;
        }
      }
    }
    this.searchMatches = matches;
    this.searchMatchCountExact = matchCountExact;
  }

  /** Resolves the retained match count -- one match per rendered line (diff op) whose text
   *  contains a locale-aware case-insensitive substring of `query`, ordered by that line's
   *  `line-range` op index; an empty/whitespace query behaves like `clearSearch()` and resolves
   *  `0`. Inspect `lr-search-change.matchCountExact` to distinguish an exact total from a lower
   *  bound once a resource ceiling is reached. A superseded search resolves `0`. */
  async search(query: string): Promise<number> {
    const generation = ++this.searchGeneration;
    const ownsSource = this.scrollAuthority();
    const isCurrent = (): boolean => generation === this.searchGeneration && ownsSource();
    // A non-string query is an empty search, and the published query is always a string.
    this.searchQuery = typeof query === 'string' ? query : '';
    this.recomputeSearchMatches();
    this.searchActiveIndex = this.searchMatches.length > 0 ? 0 : -1;
    const active = this.searchMatches[this.searchActiveIndex];
    const count = this.searchMatches.length;
    this.emitSearchChange();
    if (!isCurrent()) return 0;
    if (active && !(await this.scrollOpIndexIntoView(active.opIndex, isCurrent))) return 0;
    return count;
  }

  /** Advances to the next match, wrapping to the first after the last. Resolves `true` once the
   *  active match moved, `false` when there are no matches or navigation is superseded -- the
   *  shape the shared `LyraTextViewerTarget` search contract declares. */
  async searchNext(): Promise<boolean> {
    if (!this.searchMatches.length) return false;
    const generation = ++this.searchGeneration;
    const ownsSource = this.scrollAuthority();
    const isCurrent = (): boolean => generation === this.searchGeneration && ownsSource();
    this.searchActiveIndex = advanceViewerSearchIndex(this.searchActiveIndex, this.searchMatches.length, 1);
    const active = this.searchMatches[this.searchActiveIndex]!;
    this.emitSearchChange();
    if (!isCurrent()) return false;
    return this.scrollOpIndexIntoView(active.opIndex, isCurrent);
  }

  /** Moves to the previous match, wrapping to the last before the first. Resolves `true` once the
   *  active match moved, `false` when there are no matches or navigation is superseded. */
  async searchPrevious(): Promise<boolean> {
    if (!this.searchMatches.length) return false;
    const generation = ++this.searchGeneration;
    const ownsSource = this.scrollAuthority();
    const isCurrent = (): boolean => generation === this.searchGeneration && ownsSource();
    this.searchActiveIndex = advanceViewerSearchIndex(this.searchActiveIndex, this.searchMatches.length, -1);
    const active = this.searchMatches[this.searchActiveIndex]!;
    this.emitSearchChange();
    if (!isCurrent()) return false;
    return this.scrollOpIndexIntoView(active.opIndex, isCurrent);
  }

  /** Clears the query, matches, and active index, and resets `lr-search-change` to a
   *  0-match/no-active-index state. */
  clearSearch(): void {
    this.searchGeneration++;
    this.searchQuery = '';
    this.searchMatches = [];
    this.searchMatchCountExact = true;
    this.searchActiveIndex = -1;
    this.emitSearchChange();
  }

  private get unifiedText(): string {
    return this.diffOps
      .map((op) => `${op.type === 'add' ? '+' : op.type === 'remove' ? '-' : ' '} ${op.text}`)
      .join('\n');
  }

  private isCurrentCopy(generation: number, owner: Window): boolean {
    return (
      this.isConnected &&
      this.copyable &&
      !this.diffTooLarge &&
      generation === this.copyGeneration &&
      this.ownerDocument.defaultView === owner
    );
  }

  private async copy(): Promise<void> {
    if (!this.copyable || this.diffTooLarge) return;
    const generation = ++this.copyGeneration;
    this.copyFeedback.clear();
    const text = this.unifiedText;
    const owner = this.isConnected ? this.ownerDocument.defaultView : null;
    if (!owner) return;
    const outcome = await writeClipboardText(owner, text);
    reportCopyOutcome({
      announce: ok => {
        this.copyFeedback.show('diff', ok);
        this.searchAnnouncements.announcePolite(this.localize(ok ? 'copied' : 'copyFailed'));
      },
      emit: (_name, detail) => {
        if (detail?.ok) this.emit('lr-copy', detail);
        else if (detail) this.emit('lr-copy-error', detail);
      },
    }, outcome, () => this.isCurrentCopy(generation, owner));
  }

  private onCopyClick = (): void => {
    void this.copy();
  };

  /** Per-render O(1) lookups so each `renderDiffLine()` call doesn't re-scan `highlights`/
   *  `searchMatches`. `matchedOpIndexes` is memoized per `searchMatches` reference, and the active
   *  match cursor is read live so stepping search matches never invalidates render callbacks. */
  private lineRenderContext(): {
    perOp: Map<LyraDiffOp, LyraHighlight>;
    owners: Map<LyraHighlight, LyraDiffOp>;
    order: Map<LyraHighlight, number>;
    total: number;
    matchedOpIndexes: ReadonlySet<number>;
  } {
    const { perOp, owners, order, total } = this.resolvedHighlightOps();
    return {
      perOp,
      owners,
      order,
      total,
      matchedOpIndexes: this.matchedOpIndexes(),
    };
  }

  private readonly renderUnifiedVirtualRow = (row: DiffVirtualUnifiedRow): TemplateResult => {
    if (row.kind === 'fold') return this.foldMarker(row.count);
    const context = this.currentLineContext!;
    const marker = row.op.type === 'add' ? '+' : row.op.type === 'remove' ? '-' : ' ';
    const lines = row.op.type === 'add' ? this.highlightedNewLines : this.highlightedOldLines;
    return this.renderDiffLine(row.op, marker, this.renderInlineContent(row.op, lines?.[row.lineIndex]), context);
  };

  private readonly renderSplitVirtualRow = (row: DiffVirtualSplitRow): TemplateResult => {
    if (row.kind === 'fold') {
      return html`<div class="split-virtual-row"><div class="split-virtual-cell">${this.foldMarker(row.count)}</div><div class="split-virtual-cell">${this.foldMarker(row.count)}</div></div>`;
    }
    const context = this.currentLineContext!;
    return html`<div class="split-virtual-row"><div class="split-virtual-cell">${this.renderSplitCell(row.left, row.leftLineIndex, this.highlightedOldLines, context)}</div><div class="split-virtual-cell">${this.renderSplitCell(row.right, row.rightLineIndex, this.highlightedNewLines, context, row.right?.type !== 'equal')}</div></div>`;
  };

  private inlineSegmentsFor(op: LyraDiffOp): readonly LyraInlineDiffSegment[] | null {
    if (op.type === 'equal') return null;
    if (this.inlineDiffCache.has(op)) return this.inlineDiffCache.get(op) ?? null;
    const partner = this.pairedOpMap.get(op);
    if (!partner) {
      this.inlineDiffCache.set(op, null);
      return null;
    }
    const [oldOp, newOp] = op.type === 'remove' ? [op, partner] : [partner, op];
    const result = computeInlineWordDiff(oldOp.text, newOp.text);
    this.inlineDiffCache.set(oldOp, result ? result.oldSegments : null);
    this.inlineDiffCache.set(newOp, result ? result.newSegments : null);
    return this.inlineDiffCache.get(op)!;
  }

  private renderInlineContent(op: LyraDiffOp, highlighted: string | undefined): unknown {
    if (highlighted !== undefined) return unsafeHTML(highlighted);
    const segments = this.inlineSegmentsFor(op);
    if (!segments) return op.text;
    const part = op.type === 'add' ? 'inline-add' : 'inline-remove';
    return segments.map((segment) => (segment.changed ? html`<span part=${part}>${segment.text}</span>` : segment.text));
  }

  private renderDiffLine(
    op: LyraDiffOp,
    marker: string,
    content: unknown,
    context: ReturnType<LyraDiffView['lineRenderContext']>,
    allowAction = true,
  ): TemplateResult {
    const index = this.opIndexMap.get(op);
    const isMatch = index !== undefined && context.matchedOpIndexes.has(index);
    const isActiveMatch = index !== undefined && index === this.activeMatchOpIndex();
    const highlight = context.perOp.get(op);
    const owner = allowAction && highlight && context.owners.get(highlight) === op ? highlight : undefined;
    const ownerLabel = owner
      ? this.highlightActionLabel(owner, context.order.get(owner)!, context.total)
      : '';
    const text = html`${marker} ${content}`;
    return html`<div
      part="line"
      data-type=${op.type}
      data-op-index=${index!}
      ?data-match=${isMatch}
      ?data-active-match=${isActiveMatch}
      data-highlight=${highlight ? highlight.tone ?? 'accent' : nothing}
      ?data-active-highlight=${!!highlight && highlight.id === this.activeHighlightId}
    >${op.type === 'add' ? html`<ins>${text}</ins>` : op.type === 'remove' ? html`<del>${text}</del>` : text}${owner
      ? html`<button
          part="line-highlight-action"
          type="button"
          data-highlight-id=${owner.id}
          aria-label=${ownerLabel}
          @click=${(event: Event) => {
            event.stopPropagation();
            this.activateHighlight(owner);
          }}
        >${owner.label || ownerLabel}</button>`
      : nothing}</div>`;
  }

  // Tracks each op's index within the *original* per-source-line `oldText`/`newText` arrays --
  // `computeLineDiff` consumes one old line for every `remove`/`equal` op and one new line for
  // every `add`/`equal` op (an `equal` op advances both sides in lockstep), so both counters must
  // independently advance on `equal`.
  private renderUnified(virtualize: boolean): TemplateResult {
    const context = this.lineRenderContext();
    this.currentLineContext = context;
    if (virtualize) {
      let cached = this.unifiedVirtualCache;
      if (
        !cached ||
        cached.ops !== this.diffOps ||
        cached.contextLines !== this.contextLines ||
        cached.forcedVisibleOps !== this.forcedVisibleOps
      ) {
        const { visible, foldBefore, trailingFold } = this.computeFolds();
        if (visible.size > DIFF_VIRTUAL_THRESHOLD) {
          let oldCounter = 0;
          let newCounter = 0;
          const items: DiffVirtualUnifiedRow[] = [];
          const rowIndexByOpIndex = new Map<number, number>();
          const rowIndexByKey = new Map<string, number>();
          let foldIndex = 0;
          for (let opIndex = 0; opIndex < this.diffOps.length; opIndex += 1) {
            const op = this.diffOps[opIndex]!;
            const fold = foldBefore.get(op);
            if (fold !== undefined) {
              const key = `f:${foldIndex++}`;
              rowIndexByKey.set(key, items.length);
              items.push({ kind: 'fold', count: fold, key });
            }
            if (visible.has(op)) {
              const key = `o:${opIndex}`;
              rowIndexByOpIndex.set(opIndex, items.length);
              rowIndexByKey.set(key, items.length);
              const lineIndex = op.type === 'add' ? newCounter : oldCounter;
              items.push({ kind: 'op', op, lineIndex, key });
            }
            if (op.type !== 'add') oldCounter += 1;
            if (op.type !== 'remove') newCounter += 1;
          }
          if (trailingFold > 0) {
            const key = `f:${foldIndex}`;
            rowIndexByKey.set(key, items.length);
            items.push({ kind: 'fold', count: trailingFold, key });
          }
          const source: LyraVirtualListIndexedSource<DiffVirtualUnifiedRow> = {
            count: items.length,
            itemAt: (index) => items[index]!,
            keyAt: (index) => items[index]!.key,
            indexOfKey: (key) => rowIndexByKey.get(String(key)) ?? -1,
          };
          cached = {
            ops: this.diffOps,
            contextLines: this.contextLines,
            forcedVisibleOps: this.forcedVisibleOps,
            source,
            rowIndexByOpIndex,
            count: items.length,
          };
          this.unifiedVirtualCache = cached;
        } else {
          cached = undefined;
          this.unifiedVirtualCache = undefined;
        }
      }
      if (cached && cached.count > DIFF_VIRTUAL_THRESHOLD && !this.virtualListUnavailable) {
        this.ensureVirtualList();
        this.virtualRowIndexByOpIndex = cached.rowIndexByOpIndex;
        if (this.lastRenderedVirtualSource === cached.source) {
          this.pendingVirtualRowRefresh = true;
        } else {
          this.pendingVirtualRowRefresh = false;
          this.lastRenderedVirtualSource = cached.source;
        }
        return html`<pre><lr-virtual-list
          class="diff-virtual-list"
          row-projection="light"
          row-height="auto"
          .source=${cached.source}
          .renderItem=${this.renderUnifiedVirtualRow}
          .overscan=${8}
          @lr-visible-range-change=${this.onVirtualRangeChange}
          @lr-virtual-scroll=${this.stopInternalListEvent}
          @lr-load-more=${this.stopInternalListEvent}
          ${ref(this.bindVirtualList)}
        ></lr-virtual-list></pre>`;
      }
    }
    const { visible, foldBefore, trailingFold } = this.computeFolds();
    let oldCounter = 0;
    let newCounter = 0;
    this.virtualRowIndexByOpIndex = undefined;
    this.lastRenderedVirtualSource = undefined;
    this.pendingVirtualRowRefresh = false;
    const rows: TemplateResult[] = [];
    for (const op of this.diffOps) {
      const fold = foldBefore.get(op);
      if (fold !== undefined) rows.push(this.foldMarker(fold));
      if (visible.has(op)) {
        const marker = op.type === 'add' ? '+' : op.type === 'remove' ? '-' : ' ';
        const lines = op.type === 'add' ? this.highlightedNewLines : this.highlightedOldLines;
        const index = op.type === 'add' ? newCounter : oldCounter;
        rows.push(
          this.renderDiffLine(op, marker, this.renderInlineContent(op, lines?.[index]), context),
        );
      }
      if (op.type !== 'add') oldCounter++;
      if (op.type !== 'remove') newCounter++;
    }
    if (trailingFold > 0) rows.push(this.foldMarker(trailingFold));
    return html`<pre>${rows}</pre>`;
  }

  private renderSplit(virtualize: boolean): TemplateResult {
    const context = this.lineRenderContext();
    this.currentLineContext = context;
    if (this.splitRows?.ops !== this.diffOps) this.splitRows = { ops: this.diffOps, rows: pairOpsForSplit(this.diffOps) };
    const splitRows = this.splitRows.rows;
    if (virtualize && splitRows.length > DIFF_VIRTUAL_THRESHOLD) {
      let cached = this.splitVirtualCache;
      if (
        !cached ||
        cached.ops !== this.diffOps ||
        cached.contextLines !== this.contextLines ||
        cached.forcedVisibleOps !== this.forcedVisibleOps
      ) {
        const { visible, foldBefore, trailingFold } = this.computeFolds();
        let oldCounter = 0;
        let newCounter = 0;
        const items: DiffVirtualSplitRow[] = [];
        const rowIndexByOpIndex = new Map<number, number>();
        const rowIndexByKey = new Map<string, number>();
        let foldIndex = 0;
        for (let rowIndex = 0; rowIndex < splitRows.length; rowIndex += 1) {
          const row = splitRows[rowIndex]!;
          const foldOp =
            row.left?.type === 'equal' ? row.left : null;
          const fold = foldOp ? foldBefore.get(foldOp) : undefined;
          if (fold !== undefined) {
            const key = `sf:${foldIndex++}`;
            rowIndexByKey.set(key, items.length);
            items.push({ kind: 'fold', count: fold, key });
          }
          const rowHidden = foldOp !== null && !visible.has(foldOp);
          if (!rowHidden) {
            const itemIndex = items.length;
            const key = `sp:${rowIndex}`;
            rowIndexByKey.set(key, itemIndex);
            if (row.left) {
              const leftIdx = this.opIndexMap.get(row.left);
              if (leftIdx !== undefined) rowIndexByOpIndex.set(leftIdx, itemIndex);
            }
            if (row.right) {
              const rightIdx = this.opIndexMap.get(row.right);
              if (rightIdx !== undefined) rowIndexByOpIndex.set(rightIdx, itemIndex);
            }
            items.push({
              kind: 'pair',
              left: row.left,
              right: row.right,
              leftLineIndex: row.left ? oldCounter : -1,
              rightLineIndex: row.right ? newCounter : -1,
              key,
            });
          }
          if (row.left) oldCounter += 1;
          if (row.right) newCounter += 1;
        }
        if (trailingFold > 0) {
          const key = `sf:${foldIndex}`;
          rowIndexByKey.set(key, items.length);
          items.push({ kind: 'fold', count: trailingFold, key });
        }
        if (items.length > DIFF_VIRTUAL_THRESHOLD) {
          const source: LyraVirtualListIndexedSource<DiffVirtualSplitRow> = {
            count: items.length,
            itemAt: (index) => items[index]!,
            keyAt: (index) => items[index]!.key,
            indexOfKey: (key) => rowIndexByKey.get(String(key)) ?? -1,
          };
          cached = {
            ops: this.diffOps,
            contextLines: this.contextLines,
            forcedVisibleOps: this.forcedVisibleOps,
            source,
            rowIndexByOpIndex,
            count: items.length,
          };
          this.splitVirtualCache = cached;
        } else {
          cached = undefined;
          this.splitVirtualCache = undefined;
        }
      }
      if (cached && cached.count > DIFF_VIRTUAL_THRESHOLD && !this.virtualListUnavailable) {
        this.ensureVirtualList();
        this.virtualRowIndexByOpIndex = cached.rowIndexByOpIndex;
        if (this.lastRenderedVirtualSource === cached.source) {
          this.pendingVirtualRowRefresh = true;
        } else {
          this.pendingVirtualRowRefresh = false;
          this.lastRenderedVirtualSource = cached.source;
        }
        return html`<div class="split-virtual-shell"><lr-virtual-list
          class="diff-virtual-list"
          row-projection="light"
          row-height="auto"
          .source=${cached.source}
          .renderItem=${this.renderSplitVirtualRow}
          .overscan=${8}
          @lr-visible-range-change=${this.onVirtualRangeChange}
          @lr-virtual-scroll=${this.stopInternalListEvent}
          @lr-load-more=${this.stopInternalListEvent}
          ${ref(this.bindVirtualList)}
        ></lr-virtual-list></div>`;
      }
    }
    const { visible, foldBefore, trailingFold } = this.computeFolds();
    let oldCounter = 0;
    let newCounter = 0;
    this.virtualRowIndexByOpIndex = undefined;
    this.lastRenderedVirtualSource = undefined;
    this.pendingVirtualRowRefresh = false;
    const leftCells: TemplateResult[] = [];
    const rightCells: TemplateResult[] = [];
    for (const row of splitRows) {
      // An `equal` row's `left`/`right` are the exact same `LyraDiffOp` reference (see
      // `pairOpsForSplit()`), so folding either side is equivalent -- checked once via `row.left`.
      const foldOp =
        row.left?.type === 'equal' ? row.left : null;
      const fold = foldOp ? foldBefore.get(foldOp) : undefined;
      if (fold !== undefined) {
        leftCells.push(this.foldMarker(fold));
        rightCells.push(this.foldMarker(fold));
      }
      const rowHidden = foldOp !== null && !visible.has(foldOp);
      if (!rowHidden) {
        leftCells.push(this.renderSplitCell(row.left, row.left ? oldCounter : -1, this.highlightedOldLines, context));
        // An unchanged row shows one op in both columns; only its old-side copy owns the action.
        rightCells.push(this.renderSplitCell(
          row.right, row.right ? newCounter : -1, this.highlightedNewLines, context, row.right?.type !== 'equal',
        ));
      }
      if (row.left) oldCounter++;
      if (row.right) newCounter++;
    }
    if (trailingFold > 0) {
      leftCells.push(this.foldMarker(trailingFold));
      rightCells.push(this.foldMarker(trailingFold));
    }
    return html`<div class="split-grid"><div
      part="side"
      data-side="old"
      role="region"
      aria-label=${this.localize('diffViewOldLabel')}
    >${leftCells}</div><div
      part="side"
      data-side="new"
      role="region"
      aria-label=${this.localize('diffViewNewLabel')}
    >${rightCells}</div></div>`;
  }

  private renderSplitCell(
    op: LyraDiffSplitRow['left'],
    lineIndex: number,
    highlightedLines: string[] | null,
    context: ReturnType<LyraDiffView['lineRenderContext']>,
    allowAction = true,
  ): TemplateResult {
    if (!op) return html`<div part="line" data-type="empty"></div>`;
    const marker = op.type === 'add' ? '+' : op.type === 'remove' ? '-' : ' ';
    const highlighted = highlightedLines?.[lineIndex];
    return this.renderDiffLine(op, marker, this.renderInlineContent(op, highlighted), context, allowAction);
  }

  override render(): TemplateResult {
    const sanitizedMaxHeight = sanitizeCssLength(this.maxHeight);
    if (!this.hasUpdated && !sanitizedMaxHeight) {
      this.hostHadExternalBlockSize = hasExternalHostBlockSize(this);
    }
    const viewport = this.diffOps.length > DIFF_VIRTUAL_THRESHOLD
      ? detectBoundedViewport(
          this,
          this.baseElement,
          Boolean(sanitizedMaxHeight),
          '--lr-diff-view-max-height',
          this.hostHadExternalBlockSize,
        )
      : { bounded: false, hostHeightBounded: false, hostMaxBounded: false, scroller: undefined };
    const virtualize = viewport.bounded;
    this.virtualScroller = viewport.scroller;
    if (this.virtualList) this.virtualList.scrollElement = this.resolveVirtualScroller();
    const baseClass = virtualize && viewport.hostHeightBounded
      ? 'host-height-bounded'
      : virtualize && viewport.hostMaxBounded
        ? 'host-max-bounded'
        : nothing;
    if (this.diffTooLarge) {
      return html`<div
        part="base"
        ${ref(this.bindBaseElement)}
        style=${styleMap(sanitizedMaxHeight ? { '--lr-diff-view-max-height': sanitizedMaxHeight } : {})}
      ><div part="limit">${this.localize('diffViewTooLarge')}</div></div>${this.renderAnchorLiveRegion()}`;
    }
    return html`<div
      part="base"
      class=${baseClass}
      ${ref(this.bindBaseElement)}
      data-dark-theme=${this.isDarkTheme ? 'true' : nothing}
      style=${styleMap(sanitizedMaxHeight ? { '--lr-diff-view-max-height': sanitizedMaxHeight } : {})}
    >${this.copyable
      ? html`<button
          part="copy-button"
          type="button"
          aria-label=${this.copyStatus === 'success'
            ? this.localize('copied')
            : this.copyStatus === 'error'
            ? this.localize('copyFailed')
            : this.localize('copyDiff')}
          @click=${this.onCopyClick}
        >${this.copyStatus === 'success'
          ? this.localize('copied')
          : this.copyStatus === 'error'
          ? this.localize('copyFailed')
          : this.localize('copy')}</button>`
      : nothing}${this.highlightLimited && this.languageSnapshot
      ? html`<div part="limit" role="note">${this.localize('diffViewHighlightLimit')}</div>`
      : nothing}${guard([this.layout, virtualize, this.virtualListUnavailable, this.diffOps, this.contextLines, this.forcedVisibleOps, this.searchMatches,
      this.highlights, this.activeHighlightId, this.highlightedOldLines, this.highlightedNewLines,
      this.effectiveLocale, this.renderMessageLocale, lyraLocaleCatalogVersion(this.renderMessageLocale), this.strings], () => this.layout === 'split' ? this.renderSplit(virtualize) : this.renderUnified(virtualize))}</div>${this.renderAnchorLiveRegion()}`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-diff-view': LyraDiffView;
  }
}
