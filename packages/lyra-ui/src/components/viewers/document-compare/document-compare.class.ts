import { tag } from '../../../internal/prefix.js';
import { loadLazyChildren } from '../../../internal/lazy-children.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, query } from 'lit/decorators.js';
import { styleMap } from '../../../internal/style-map.js';
import { bdi } from '../../../internal/bidi.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { sanitizeCssLength } from '../../../internal/safe-css.js';
import type { DocumentRef } from '../../../ai/types.js';
import type {
  HighlightActivateDetail,
  LyraAnchor,
  LyraHighlight,
} from '../../../internal/document-anchors.js';
import type { LyraDocumentPreview } from '../document-preview/document-preview.class.js';
import type { ShikiLanguageInput } from '../../../internal/shiki/core.js';
import type { LyraDiffView, LyraDiffViewLayout } from '../../utility/diff-view/diff-view.class.js';
import type { LyraAnchorTargetEventMap } from '../../../internal/anchor-target.js';
import type { LyraSearchChangeDetail } from '../../../internal/text-viewer-target.js';
import { literalSetConverter, blankNumberConverter } from '../../../internal/converters.js';
import type {
  LyraClipboardWriteFailure,
  LyraClipboardWriteSuccess,
} from '../../../internal/clipboard.js';
import { styles } from './document-compare.styles.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { viewerSemanticLabel, viewerSemanticRole } from '../viewer-semantic-owner.js';
import { EMPTY_HIGHLIGHTS, snapshotLyraHighlights } from '../../../internal/highlight-collection.js';
import {
  getOwnDataDescriptor,
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
} from '../../../internal/data-descriptors.js';
import { trackScrollRegions } from '../../../internal/scroll-region.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_documentCompareLabel, LYRA_DEFAULT_documentCompareNewVersion, LYRA_DEFAULT_documentCompareNoVersion, LYRA_DEFAULT_documentCompareOldVersion } from '../../../internal/default-strings/viewers.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


/** Which pane a comparison side identifies -- `'old'` is the "before" version, `'new'` is the
 *  "after" version. */
export type DocumentComparePaneSide = 'old' | 'new';

/** `'diff'` (the default) renders one inline `<lr-diff-view>`; `'side-by-side'` renders two
 *  independently-scrollable `<lr-document-preview>` panes. */
export type LyraDocumentCompareView = 'diff' | 'side-by-side';

const DOCUMENT_COMPARE_VIEW = literalSetConverter<LyraDocumentCompareView>(
  ['diff', 'side-by-side'],
  'diff',
);
const DOCUMENT_COMPARE_DIFF_LAYOUT = literalSetConverter<LyraDiffViewLayout>(
  ['unified', 'split'],
  'unified',
);

export interface LyraDocumentCompareEventMap
  extends Pick<LyraAnchorTargetEventMap, 'lr-anchor-result'> {
  /** Bubbles from the internal `<lr-diff-view>` while `view="diff"`, after `search()` and its siblings. */
  'lr-search-change': CustomEvent<LyraSearchChangeDetail>;
  /** Bubbles unchanged from the internal `<lr-diff-view>` after the clipboard write fulfills. */
  'lr-copy': CustomEvent<LyraClipboardWriteSuccess>;
  /** Bubbles unchanged from the internal `<lr-diff-view>` when clipboard writing fails. */
  'lr-error': CustomEvent<null>;
  /** Detailed clipboard failure bubbled unchanged from the internal `<lr-diff-view>`. */
  'lr-copy-error': CustomEvent<LyraClipboardWriteFailure>;
  /** Bubbles unchanged from whichever pane's `<lr-document-preview>` it originated in, while `view="side-by-side"`. `detail: { highlightId }`. Activating a highlight that shares its `id` with a highlight on the *other* version also scrolls that pane to the matching highlight -- see the class doc's "Synchronized anchors" section. */
  'lr-highlight-activate': CustomEvent<HighlightActivateDetail>;
  /** Bubbles unchanged from whichever pane's `<lr-document-preview>` it originated in. `detail: { src, filename }`. */
  'lr-download': CustomEvent<{ src: string; filename: string }>;
  /** Bubbles unchanged from whichever pane's `<lr-document-preview>` it originated in (a failed `text/*` fetch). `detail: { error }`. */
  'lr-render-error': CustomEvent<{ error: unknown }>;
}

/**
 * One document version to compare. Extends the shared `DocumentRef` (`id`/`name`/`mimeType`/
 * `uri`/`version`) with the two fields a comparison needs that a bare document reference doesn't
 * carry: the literal `text` an `<lr-diff-view>` diffs directly, and this version's own
 * `<lr-document-preview>` region `highlights` (see "Synchronized anchors" below). `uri` (from
 * `DocumentRef`) maps onto `<lr-document-preview>`'s own `src` property, and `mimeType` maps onto
 * its `mimeType` property field-for-field; `name` maps onto its differently-named `filename`
 * property (per `DocumentRef`'s own doc comment, `name` matches `<lr-attachment-chip>`'s property
 * name, not `<lr-document-preview>`'s).
 */
export interface DocumentCompareVersion extends DocumentRef {
  /** Literal text content for this version -- diffed directly by `view="diff"` (no fetch involved), unlike `<lr-document-preview>`'s own text-format dispatch which fetches `uri`. */
  readonly text?: string;
  /** Region highlights rendered over this version's own `<lr-document-preview>` pane (image format only -- see that component's own scope). An id shared between `oldVersion.highlights` and `newVersion.highlights` is what "synchronized anchors" resolves against. */
  readonly highlights?: readonly LyraHighlight[];
}

const DOCUMENT_COMPARE_VERSION_FIELDS = [
  'id',
  'name',
  'mimeType',
  'uri',
  'version',
  'text',
  'highlights',
] as const;

function projectDocumentCompareVersion(value: unknown): DocumentCompareVersion | undefined {
  try {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return undefined;
    const descriptors = new Map<
      (typeof DOCUMENT_COMPARE_VERSION_FIELDS)[number],
      ReturnType<typeof getOwnDataDescriptor>
    >();
    for (const field of DOCUMENT_COMPARE_VERSION_FIELDS) {
      descriptors.set(field, getOwnDataDescriptor(value, field));
    }
    const fieldValue = (
      field: (typeof DOCUMENT_COMPARE_VERSION_FIELDS)[number],
    ): unknown => {
      const descriptor = descriptors.get(field);
      if (
        descriptor === undefined ||
        descriptor === MISSING_OWN_DATA_DESCRIPTOR ||
        descriptor === UNSAFE_OWN_DATA_DESCRIPTOR
      )
        return undefined;
      return descriptor.value;
    };
    const idDescriptor = descriptors.get('id');
    const nameDescriptor = descriptors.get('name');
    if (
      idDescriptor === undefined ||
      idDescriptor === MISSING_OWN_DATA_DESCRIPTOR ||
      idDescriptor === UNSAFE_OWN_DATA_DESCRIPTOR ||
      nameDescriptor === undefined ||
      nameDescriptor === MISSING_OWN_DATA_DESCRIPTOR ||
      nameDescriptor === UNSAFE_OWN_DATA_DESCRIPTOR
    )
      return undefined;
    const id = fieldValue('id');
    const name = fieldValue('name');
    if (typeof id !== 'string' || typeof name !== 'string') return undefined;
    const mimeType = fieldValue('mimeType');
    const uri = fieldValue('uri');
    const version = fieldValue('version');
    const text = fieldValue('text');
    const highlights = fieldValue('highlights');
    return Object.freeze({
      id,
      name,
      ...(typeof mimeType === 'string' ? { mimeType } : {}),
      ...(typeof uri === 'string' ? { uri } : {}),
      ...(typeof version === 'string' ? { version } : {}),
      ...(typeof text === 'string' ? { text } : {}),
      ...(highlights === undefined ? {} : { highlights: snapshotLyraHighlights(highlights) }),
    });
  } catch {
    return undefined;
  }
}

const MAX_COMPARE_LANGUAGES = 10_000;
const MAX_COMPARE_LANGUAGE_INSPECTIONS = MAX_COMPARE_LANGUAGES * 2;

function projectDocumentCompareLanguages(
  value: unknown,
): Readonly<Record<string, ShikiLanguageInput>> | undefined {
  if (value === null || typeof value !== 'object') return undefined;
  try {
    if (Array.isArray(value)) return undefined;
    const projected = Object.create(null) as Record<string, ShikiLanguageInput>;
    const keys = Object.getOwnPropertyNames(value);
    let inspected = 0;
    let admitted = 0;
    for (const key of keys) {
      if (inspected >= MAX_COMPARE_LANGUAGE_INSPECTIONS || admitted >= MAX_COMPARE_LANGUAGES) break;
      inspected += 1;
      const descriptor = getOwnDataDescriptor(value, key);
      if (
        descriptor === MISSING_OWN_DATA_DESCRIPTOR ||
        descriptor === UNSAFE_OWN_DATA_DESCRIPTOR ||
        !descriptor.enumerable
      )
        continue;
      Object.defineProperty(projected, key, {
        value: descriptor.value as ShikiLanguageInput,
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

function versionSourceIdentity(version: DocumentCompareVersion | undefined): string {
  if (!version) return '';
  return JSON.stringify([
    version.id,
    version.uri ?? '',
    version.version ?? '',
    version.mimeType ?? '',
    version.name,
  ]);
}

/**
 * `<lr-document-compare>` — side-by-side or inline comparison of two document versions, composed
 * entirely from two existing primitives rather than reimplementing either: `<lr-diff-view>` is the
 * real two-string line diff (`view="diff"`, the default), and `<lr-document-preview>` renders each
 * version's own actual content in `view="side-by-side"`.
 *
 * **Synchronized anchors.** `<lr-diff-view>`'s own `layout="split"` needs no scroll-sync of its
 * own -- both columns already live inside one shared scrolling container, so they move together
 * for free. `view="side-by-side"` is different: it renders two *independent*
 * `<lr-document-preview>` panes, each with its own scrollbar, so nothing keeps them aligned on its
 * own. This component adds exactly two minimal, purpose-built coordination mechanisms for that
 * case (mirroring `<lr-compare-panel>`'s own proven proportional-scroll algorithm rather than
 * inventing a new one):
 * - **Continuous scroll sync** (on unless `without-sync-scroll` is set): scrolling either pane
 *   proportionally scrolls the other to the same *fraction* of its own scrollable range, not the
 *   same pixel offset -- the two versions can have very different lengths. A re-entrancy guard
 *   stops the mirrored write from bouncing back.
 * - **Highlight-anchor sync**: activating a region highlight in one pane (`lr-highlight-activate`)
 *   that shares its normalized `id` with a highlight in the *other* preview scrolls that pane to
 *   its own matching highlight via `<lr-document-preview>`'s own `scrollToAnchor()`. Both lookup
 *   and activation use the preview's trimmed, nonempty, first-wins highlight projection. The
 *   `lr-highlight-activate` event itself still bubbles through unchanged (`detail: {
 *   highlightId }`, no
 *   side discriminator) so an existing listener contract stays exactly what
 *   `<lr-document-preview>` already documents.
 * - A shared `anchor` property (same declarative shape as `<lr-document-viewer>`'s own `anchor`)
 *   drives both panes to the same target at once via their own `scrollToAnchor()`.
 * - Replacing a pane with a different source identity resets that pane to the top (both panes
 *   unless `without-sync-scroll` is set). Re-rendering the same identity preserves reading
 *   position, and an active shared `anchor` always wins over the reset.
 *
 * In `view="diff"`, `anchor`, `scrollToAnchor()` and the search methods address the internal
 * `<lr-diff-view>` (`line-range` anchors index its rendered lines).
 *
 * A nonempty host `aria-label` makes the host the sole named semantic owner. An explicitly empty
 * host label remains on the shadow group, and absence restores its localized comparison label.
 *
 * @customElement lr-document-compare
 * @event lr-copy - See `LyraDocumentCompareEventMap`.
 * @event lr-error - See `LyraDocumentCompareEventMap`.
 * @event lr-copy-error - See `LyraDocumentCompareEventMap`.
 * @event lr-highlight-activate - See `LyraDocumentCompareEventMap`.
 * @event lr-download - See `LyraDocumentCompareEventMap`.
 * @event lr-render-error - See `LyraDocumentCompareEventMap`.
 * @event lr-search-change - See `LyraDocumentCompareEventMap`.
 * @event lr-anchor-result - After an anchor jump: bubbles from the internal `<lr-diff-view>`, or is emitted once for both side-by-side panes. `detail: { found }`.
 * @csspart base - The root wrapper.
 * @csspart diff - The internal `<lr-diff-view>`, rendered while `view="diff"`.
 * @csspart diff-base - The diff view’s scrollable content wrapper.
 * @csspart panes - The row (or, below a 40rem container inline size, column) wrapping both panes, rendered while `view="side-by-side"`.
 * @csspart pane-old - The first (old/before) version's labeled, independently-scrollable pane.
 * @csspart pane-new - The second (new/after) version's labeled, independently-scrollable pane.
 * @csspart pane-header - A pane's visible label.
 * @csspart pane-empty - The placeholder shown in a pane whose version is unset.
 * @cssprop [--lr-document-compare-pane-max-height=var(--lr-size-24rem)] - Maximum block size of a side-by-side pane before it scrolls internally.
 * @status stable
 * @since 4.1.0
 */
export class LyraDocumentCompare extends LyraElement<LyraDocumentCompareEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    documentCompareLabel: LYRA_DEFAULT_documentCompareLabel,
    documentCompareNewVersion: LYRA_DEFAULT_documentCompareNewVersion,
    documentCompareNoVersion: LYRA_DEFAULT_documentCompareNoVersion,
    documentCompareOldVersion: LYRA_DEFAULT_documentCompareOldVersion,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles];

  private _view: LyraDocumentCompareView = 'diff';
  /** `'diff'` (the default) renders one inline `<lr-diff-view>`; `'side-by-side'` renders two
   *  independently-scrollable `<lr-document-preview>` panes -- see the class doc's "Synchronized
   *  anchors" section for how the two panes are kept in sync. Unsupported values normalize to
   *  reflected `diff`.
   * @default 'diff' */
  @property({ reflect: true, converter: DOCUMENT_COMPARE_VIEW })
  get view(): LyraDocumentCompareView {
    return this._view;
  }
  set view(next: LyraDocumentCompareView) {
    const normalized = DOCUMENT_COMPARE_VIEW.normalizeReflected(this, 'view', next);
    const old = this._view;
    if (old === normalized) return;
    this._view = normalized;
    this.requestUpdate('view', old);
  }

  private _oldVersion?: DocumentCompareVersion;
  private _oldVersionSource?: unknown;
  /** The "before" version. Display fields are copied through own data descriptors at assignment,
   * while invalid records render as an unset pane. Re-assigning the same object is a no-op. */
  @property({ attribute: false })
  get oldVersion(): DocumentCompareVersion | undefined {
    return this._oldVersion;
  }
  set oldVersion(value: DocumentCompareVersion | undefined) {
    // Clearing after a rejected record also drops the reference to that rejected source.
    if (value === undefined && this._oldVersion === undefined) this._oldVersionSource = undefined;
    if (value === this._oldVersionSource || value === this._oldVersion) return;
    const previous = this._oldVersion;
    this._oldVersionSource = value;
    this._oldVersion = projectDocumentCompareVersion(value);
    this.requestUpdate('oldVersion', previous);
  }

  private _newVersion?: DocumentCompareVersion;
  private _newVersionSource?: unknown;
  /** The "after" version. Display fields are copied through own data descriptors at assignment,
   * while invalid records render as an unset pane. Re-assigning the same object is a no-op. */
  @property({ attribute: false })
  get newVersion(): DocumentCompareVersion | undefined {
    return this._newVersion;
  }
  set newVersion(value: DocumentCompareVersion | undefined) {
    if (value === undefined && this._newVersion === undefined) this._newVersionSource = undefined;
    if (value === this._newVersionSource || value === this._newVersion) return;
    const previous = this._newVersion;
    this._newVersionSource = value;
    this._newVersion = projectDocumentCompareVersion(value);
    this.requestUpdate('newVersion', previous);
  }

  private _diffLayout: LyraDiffViewLayout = 'unified';
  /** Forwarded to the internal `<lr-diff-view>`'s own `layout` property while `view="diff"`;
   *  unsupported values normalize to reflected `unified`.
   * @default 'unified' */
  @property({ attribute: 'diff-layout', reflect: true, converter: DOCUMENT_COMPARE_DIFF_LAYOUT })
  get diffLayout(): LyraDiffViewLayout {
    return this._diffLayout;
  }
  set diffLayout(next: LyraDiffViewLayout) {
    const normalized = DOCUMENT_COMPARE_DIFF_LAYOUT.normalizeReflected(this, 'diff-layout', next);
    const old = this._diffLayout;
    if (old === normalized) return;
    this._diffLayout = normalized;
    this.requestUpdate('diffLayout', old);
  }

  /** Forwarded to the internal `<lr-diff-view>`'s own `copyable` property while `view="diff"`. */
  @property({ type: Boolean }) copyable = false;

  private _language = '';
  /** Forwarded to the internal `<lr-diff-view>`'s own `language` property while `view="diff"`.
   * Runtime values outside the documented string contract fall back to no highlighting.
   * @default '' */
  @property()
  get language(): string {
    return this._language;
  }
  set language(value: string) {
    const normalized = typeof value === 'string' ? value : '';
    const previous = this._language;
    if (previous === normalized) return;
    this._language = normalized;
    this.requestUpdate('language', previous);
  }

  private _languages?: Readonly<Record<string, ShikiLanguageInput>>;
  private _languagesSource?: unknown;
  /** Forwarded to the internal `<lr-diff-view>`'s own `languages` property while `view="diff"`.
   *  Own enumerable data entries are copied at assignment so hostile or revoked proxies cannot
   *  throw during rendering. */
  @property({ attribute: false })
  get languages(): Readonly<Record<string, ShikiLanguageInput>> | undefined {
    return this._languages;
  }
  set languages(value: Readonly<Record<string, ShikiLanguageInput>> | undefined) {
    if (value === undefined && this._languages === undefined) this._languagesSource = undefined;
    if (value === this._languagesSource || value === this._languages) return;
    const previous = this._languages;
    this._languagesSource = value;
    this._languages = projectDocumentCompareLanguages(value);
    this.requestUpdate('languages', previous);
  }

  /** Stops scrolling one `view="side-by-side"` pane from proportionally scrolling the other. See
   *  the class doc's "Synchronized anchors" section. */
  @property({ type: Boolean, attribute: 'without-sync-scroll' }) withoutSyncScroll = false;
  /** A CSS length (e.g. `"30rem"`); once set, overrides `--lr-document-compare-pane-max-height` --
   *  the max block size of each `view="side-by-side"` pane -- declaratively, the same `max-height`
   *  attribute every other content-viewer sibling exposes, rather than requiring a consumer to set
   *  the differently-named CSS custom property inline. In `view="diff"` it caps the diff view's
   *  own block size instead. Invalid values are ignored. */
  @property({ attribute: 'max-height' }) maxHeight = '';

  /** Forwarded to the internal `<lr-diff-view>`'s `languageLoaders` while `view="diff"`. */
  @property({ attribute: false }) languageLoaders?: LyraDiffView['languageLoaders'];

  /** Forwarded to the internal `<lr-diff-view>`'s `contextLines` while `view="diff"`; unset shows
   *  every unchanged line. */
  // numeric-guard-exempt: pure pass-through to <lr-diff-view>, which normalizes it with finiteCount()
  @property({ converter: blankNumberConverter(undefined), attribute: 'context-lines' }) contextLines?: number;

  /** Highlight id marked active in both `view="side-by-side"` panes. */
  @property({ attribute: 'active-highlight-id' }) activeHighlightId: string | null = null;

  /** A shared scroll-to-anchor target, applied to the diff view or to both `view="side-by-side"`
   *  panes. Re-assigning the identical object or id is not a new jump; call `scrollToAnchor()`
   *  to jump to the same anchor again. */
  @property({ attribute: false }) anchor: LyraAnchor | string | null = null;

  @query(tag('diff-view')) private diffEl?: LyraDiffView;
  @query('[part="pane-old"]') private paneOldEl?: HTMLElement;
  @query('[part="pane-new"]') private paneNewEl?: HTMLElement;
  @query(`[part="pane-old"] ${tag('document-preview')}`) private previewOldEl?: LyraDocumentPreview;
  @query(`[part="pane-new"] ${tag('document-preview')}`) private previewNewEl?: LyraDocumentPreview;

  private suppressedSide: DocumentComparePaneSide | 'both' | null = null;
  private syncReleaseFrame?: number;
  private syncReleaseView?: Window;
  /** Programmatic pane jumps in flight; the guard is released only after the last one settles. */
  private activeJumps = 0;
  /** Bumped when the guard is abandoned (disconnect, adoption), retiring every jump's release. */
  private syncEpoch = 0;

  private resetScrollSyncGuard(): void {
    this.syncEpoch++;
    this.activeJumps = 0;
    this.cancelSyncRelease();
  }

  override disconnectedCallback(): void {
    // A jump or search still in flight reports nothing, even after a reconnect.
    this.anchorGeneration++;
    this.searchGeneration++;
    this.resetScrollSyncGuard();
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    // A jump or search started in the previous document reports nothing in the adopting one.
    this.anchorGeneration++;
    this.searchGeneration++;
    // A pending callback belongs to the browsing context that scheduled it. Adoption can happen
    // between the mirrored scroll write and that callback, so cancel through the retained owner
    // instead of leaving the suppression guard stranded in the old document.
    this.resetScrollSyncGuard();
  }

  private cancelSyncRelease(): void {
    if (this.syncReleaseFrame !== undefined) {
      this.syncReleaseView?.cancelAnimationFrame(this.syncReleaseFrame);
    }
    this.syncReleaseFrame = undefined;
    this.syncReleaseView = undefined;
    this.suppressedSide = null;
  }

  /** Releases the guard after the next frame, or, with `settle`, once both panes hold the same
   *  scroll position for a frame (a smooth programmatic scroll spans several frames). */
  private scheduleSyncRelease(settle = false): void {
    const view = this.ownerDocument.defaultView;
    if (!view) {
      this.suppressedSide = null;
      return;
    }
    let last: string | undefined;
    let frames = 0;
    const tick = (): void => {
      if (this.syncReleaseView !== view || this.syncReleaseFrame !== frame) return;
      const position = `${this.paneOldEl?.scrollTop ?? 0}:${this.paneNewEl?.scrollTop ?? 0}`;
      if (settle && position !== last && ++frames < 60) {
        last = position;
        frame = view.requestAnimationFrame(tick);
        this.syncReleaseFrame = frame;
        return;
      }
      this.syncReleaseFrame = undefined;
      this.syncReleaseView = undefined;
      this.suppressedSide = null;
    };
    let frame = view.requestAnimationFrame(tick);
    this.syncReleaseView = view;
    this.syncReleaseFrame = frame;
  }

  /** Runs a programmatic pane jump without letting the scroll it causes mirror onto the sibling
   *  pane, which would pull the other pane off the target it was just sent to. */
  private async withoutScrollSync<T>(jump: () => Promise<T>): Promise<T> {
    const epoch = this.syncEpoch;
    this.cancelSyncRelease();
    this.activeJumps++;
    this.suppressedSide = 'both';
    try {
      return await jump();
    } finally {
      // A disconnect or adoption meanwhile already released the guard. Otherwise the last of any
      // overlapping jumps owns the release, so an earlier one settling cannot re-enable mirroring
      // while a later jump is still scrolling.
      if (epoch === this.syncEpoch && --this.activeJumps === 0) {
        this.suppressedSide = 'both';
        this.scheduleSyncRelease(true);
      }
    }
  }

  private childRegistration?: Promise<unknown>;

  protected override async getUpdateComplete(): Promise<boolean> {
    const complete = await super.getUpdateComplete();
    await this.childRegistration;
    return complete;
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.childRegistration = loadLazyChildren('document-compare', this.renderRoot) ?? this.childRegistration;
    const anchor = this.anchor;
    // Leaving side-by-side, or clearing the shared anchor, retires a pane jump still in flight.
    if ((changed.has('view') && this.view !== 'side-by-side')
      || (changed.has('anchor') && anchor == null && changed.get('anchor') != null)) this.anchorGeneration++;
    const sourceChanged = (property: 'oldVersion' | 'newVersion'): boolean =>
      changed.has(property)
      && versionSourceIdentity(changed.get(property) as DocumentCompareVersion | undefined)
        !== versionSourceIdentity(this[property]);
    const oldSourceChanged = sourceChanged('oldVersion');
    const newSourceChanged = sourceChanged('newVersion');
    if (this.view !== 'side-by-side') return;

    if (anchor != null) {
      if (changed.has('anchor') || changed.has('view') || oldSourceChanged || newSourceChanged) {
        void this.jumpPanes(anchor);
      }
      return;
    }
    if (!oldSourceChanged && !newSourceChanged) return;
    this.cancelSyncRelease();
    if (!this.withoutSyncScroll || oldSourceChanged) {
      if (this.paneOldEl) this.paneOldEl.scrollTop = 0;
    }
    if (!this.withoutSyncScroll || newSourceChanged) {
      if (this.paneNewEl) this.paneNewEl.scrollTop = 0;
    }
  }

  private mirrorPaneScroll(source: DocumentComparePaneSide): void {
    if (this.withoutSyncScroll || this.activeJumps > 0 || this.suppressedSide === 'both' || this.suppressedSide === source) return;
    const from = source === 'old' ? this.paneOldEl : this.paneNewEl;
    const to = source === 'old' ? this.paneNewEl : this.paneOldEl;
    if (!from || !to) return;
    const fromMax = from.scrollHeight - from.clientHeight;
    const toMax = to.scrollHeight - to.clientHeight;
    // A sibling that cannot scroll produces no echo, so there is nothing to suppress.
    if (fromMax <= 0 || toMax <= 0) return;
    const fraction = from.scrollTop / fromMax;
    const targetSide: DocumentComparePaneSide = source === 'old' ? 'new' : 'old';
    this.cancelSyncRelease();
    this.suppressedSide = targetSide;
    to.scrollTop = fraction * toMax;
    this.scheduleSyncRelease();
  }

  // Stable listeners: a per-render closure would make Lit re-bind both on every update.
  private readonly onOldPaneScroll = (): void => { this.mirrorPaneScroll('old'); };
  private readonly onNewPaneScroll = (): void => { this.mirrorPaneScroll('new'); };
  private readonly onOldHighlightActivate = (event: CustomEvent<HighlightActivateDetail>): void => { this.onHighlightActivate('old', event); };
  private readonly onNewHighlightActivate = (event: CustomEvent<HighlightActivateDetail>): void => { this.onHighlightActivate('new', event); };

  /** Handles a pane's own `lr-highlight-activate` (not re-emitted -- the event bubbles through
   *  unchanged, see the class doc). When the other version has a highlight sharing this ID,
   *  scrolls that pane to it too. */
  private onHighlightActivate(side: DocumentComparePaneSide, event: CustomEvent<HighlightActivateDetail>): void {
    const { highlightId } = event.detail;
    const otherPreview = side === 'old' ? this.previewNewEl : this.previewOldEl;
    // The lazily registered pane may not have upgraded yet; it has no highlights to match then.
    if (!otherPreview || typeof otherPreview.scrollToAnchor !== 'function') return;
    const highlights: unknown = otherPreview.highlights;
    if (!Array.isArray(highlights) || !highlights.some((highlight: { id?: unknown }) => highlight.id === highlightId)) return;
    void this.withoutScrollSync(() => otherPreview.scrollToAnchor(highlightId));
  }

  private anchorGeneration = 0;

  /** Scrolls the diff view, or both side-by-side panes, to `target` (also when it is the current
   *  `anchor`). Resolves whether any of them found it. */
  async scrollToAnchor(target: LyraAnchor | string): Promise<boolean> {
    const generation = ++this.anchorGeneration;
    await this.updateComplete;
    if (!this.isConnected || generation !== this.anchorGeneration) return false;
    const { diffEl } = this;
    // A lazily registered diff view has no methods until it upgrades.
    if (diffEl) return typeof diffEl.scrollToAnchor === 'function' ? diffEl.scrollToAnchor(target) : false;
    return this.jumpPanes(target, generation);
  }

  /** Jumps both side-by-side panes and reports one `lr-anchor-result` for the pair. */
  private async jumpPanes(target: LyraAnchor | string, generation = ++this.anchorGeneration): Promise<boolean> {
    await this.childRegistration;
    if (!this.isConnected || this.view !== 'side-by-side' || generation !== this.anchorGeneration) return false;
    // Each pane lands on its own target; neither jump's scroll may mirror onto the other pane.
    const jump = (preview: LyraDocumentPreview | undefined): Promise<boolean> | false =>
      preview && typeof preview.scrollToAnchor === 'function' ? preview.scrollToAnchor(target) : false;
    const results = await this.withoutScrollSync(() => Promise.all([
      jump(this.previewOldEl),
      jump(this.previewNewEl),
    ]));
    if (!this.isConnected || this.view !== 'side-by-side' || generation !== this.anchorGeneration) return false;
    const found = results.includes(true);
    this.emit('lr-anchor-result', { found });
    return found;
  }

  private searchGeneration = 0;

  /** Searches the diff view (`view="diff"`); resolves its match count, or `0` side by side. */
  async search(query: string): Promise<number> {
    const generation = ++this.searchGeneration;
    await this.updateComplete;
    if (!this.isConnected || generation !== this.searchGeneration) return 0;
    // A non-string query is an empty search, as the diff view's own runtime contract treats it.
    const { diffEl } = this;
    const count = typeof diffEl?.search === 'function' ? await diffEl.search(typeof query === 'string' ? query : '') : 0;
    return generation === this.searchGeneration ? count : 0;
  }

  /** Moves to the diff view's next match; resolves `false` without matches. */
  async searchNext(): Promise<boolean> {
    return this.stepSearch('searchNext');
  }

  /** Moves to the diff view's previous match; resolves `false` without matches. */
  async searchPrevious(): Promise<boolean> {
    return this.stepSearch('searchPrevious');
  }

  private async stepSearch(step: 'searchNext' | 'searchPrevious'): Promise<boolean> {
    const generation = this.searchGeneration;
    await this.updateComplete;
    if (!this.isConnected || generation !== this.searchGeneration) return false;
    const { diffEl } = this;
    const moved = typeof diffEl?.[step] === 'function' ? await diffEl[step]() : false;
    return moved && generation === this.searchGeneration;
  }

  /** Clears the diff view's search. */
  clearSearch(): void {
    this.searchGeneration++;
    const { diffEl } = this;
    if (typeof diffEl?.clearSearch === 'function') diffEl.clearSearch();
  }

  private versionLabel(version: DocumentCompareVersion | undefined, isOld: boolean): string {
    return normalizeLabel(version?.name) ?? normalizeLabel(version?.version) ?? this.localize(isOld ? 'documentCompareOldVersion' : 'documentCompareNewVersion');
  }

  private renderDiff(): TemplateResult {
    return html`
      <lr-diff-view
        part="diff"
        exportparts="base:diff-base"
        .oldText=${this.oldVersion?.text ?? ''}
        .newText=${this.newVersion?.text ?? ''}
        layout=${this.diffLayout}
        ?copyable=${this.copyable}
        language=${this.language}
        .languages=${this.languages}
        .languageLoaders=${this.languageLoaders}
        .contextLines=${this.contextLines}
        max-height=${this.maxHeight || nothing}
        .anchor=${this.anchor}
        .strings=${this.strings}
      ></lr-diff-view>
    `;
  }

  private renderVersionPane(version: DocumentCompareVersion | undefined, side: DocumentComparePaneSide): TemplateResult {
    if (!version) return html`<p part="pane-empty">${this.localize('documentCompareNoVersion')}</p>`;
    return html`
      <lr-document-preview
        filename=${version.name}
        mime-type=${version.mimeType ?? ''}
        src=${version.uri ?? ''}
        .highlights=${version.highlights ?? EMPTY_HIGHLIGHTS}
        .activeHighlightId=${this.activeHighlightId}
        .strings=${this.strings}
        @lr-highlight-activate=${side === 'old' ? this.onOldHighlightActivate : this.onNewHighlightActivate}
      ></lr-document-preview>
    `;
  }

  private renderSideBySide(): TemplateResult {
    const oldLabel = this.versionLabel(this.oldVersion, true);
    const newLabel = this.versionLabel(this.newVersion, false);
    // Two regions with one name are indistinguishable, so identical version names fall back to
    // the localized old/new names.
    const distinct = oldLabel !== newLabel;
    const oldName = distinct ? oldLabel : this.localize('documentCompareOldVersion');
    const newName = distinct ? newLabel : this.localize('documentCompareNewVersion');
    return html`
      <div part="panes">
        <div part="pane-old" role="region" aria-label=${oldName} @scroll=${this.onOldPaneScroll}>
          <div part="pane-header">${bdi(oldLabel)}</div>
          ${this.renderVersionPane(this.oldVersion, 'old')}
        </div>
        <div part="pane-new" role="region" aria-label=${newName} @scroll=${this.onNewPaneScroll}>
          <div part="pane-header">${bdi(newLabel)}</div>
          ${this.renderVersionPane(this.newVersion, 'new')}
        </div>
      </div>
    `;
  }

  constructor() {
    super();
    // Each pane is a named region; it takes a tab stop only while its version overflows.
    trackScrollRegions(this, () => [...this.renderRoot.querySelectorAll<HTMLElement>('[part="pane-old"], [part="pane-new"]')].map((el) => ({ el })));
  }

  override render(): TemplateResult {
    const maxHeight = sanitizeCssLength(this.maxHeight);
    return html`
      <div
        part="base"
        role=${viewerSemanticRole(this, 'group') ?? nothing}
        aria-label=${viewerSemanticLabel(this, this.localize('documentCompareLabel')) ?? nothing}
        style=${styleMap(maxHeight ? { '--_lr-document-compare-pane-max-height-attr': maxHeight } : {})}
      >
        ${this.view === 'side-by-side' ? this.renderSideBySide() : this.renderDiff()}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-document-compare': LyraDocumentCompare;
  }
}
