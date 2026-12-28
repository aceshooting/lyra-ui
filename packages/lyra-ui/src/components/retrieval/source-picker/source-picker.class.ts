export type {} from '../../media/file-icon/file-icon.class.js';
export type {} from '../../forms/input/input.class.js';
export type {} from '../../forms/checkbox/checkbox.class.js';
export type {} from '../../overlays/empty/empty.class.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';
import { shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { collectionSupport, observeOwnedCollectionWrites, publicCollectionTruncation } from '../../../internal/collection-snapshot.js';
import { pruneOwnedSelection } from '../../../internal/selection-pruning.js';
import type { LyraEventDetailSnapshot } from '../../../internal/lyra-element.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import { property, state } from 'lit/decorators.js';
import { styleMap } from '../../../internal/style-map.js';
import { live } from 'lit/directives/live.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { isNonBlankIdentity } from '../retrieval-identity.js';
import { isHtmlElement } from '../../../internal/dom-guards.js';
import { focusFirstAvailable, repairUnavailableControlFocus } from '../../../internal/focus-navigation.js';
import { awaitLazyChildren, ensureLazyChildren } from '../../../internal/lazy-children.js';
import { missingNoticeStyles, renderMissingNotice } from '../../../internal/missing-notice.js';
import { chevronIcon } from '../../../internal/icons.js';
import { createHaystackMemo, foldSearchText, prepareNeedle } from '../../../internal/search-haystack.js';
import { styles } from './source-picker.styles.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import {
  optionalSizeConverter,
  type LyraSize,
} from '../../../internal/variants.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { activeFocusFromHost, captureFocusContinuity, shadowFocusTarget } from '../../../internal/active-element.js';
import {
  AnnouncementSinkController,
} from '../../../internal/announcer.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import { markVetoGuardWrite, VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import { optionalStringConverter } from '../../../internal/converters.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_selectAllSources, LYRA_DEFAULT_sourcePickerLimit, LYRA_DEFAULT_sourcePickerMatches, LYRA_DEFAULT_sourcePickerReadonlyDescription, LYRA_DEFAULT_sourcePickerSelection } from '../../../internal/default-strings/retrieval.generated.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_noData, LYRA_DEFAULT_noMatches, LYRA_DEFAULT_search, LYRA_DEFAULT_sourceListDefaultLabel, LYRA_DEFAULT_valueInvalid } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


export interface LyraSourceEntry {
  id: string;
  label: string;
  /** Drives the `lr-file-icon` badge. */
  mimeType?: string;
  /** Filename fallback for icon detection. */
  name?: string;
  /** Presence makes this a group/folder row. */
  children?: readonly LyraSourceEntry[];
}

export interface LyraSourcePickerEventMap {
  'lr-selection-change-request': CustomEvent<
    LyraEventDetailSnapshot<{ selectedSourceIds: string[]; previousSelectedSourceIds: string[] }>
  >;
  'lr-selection-change': CustomEvent<
    LyraEventDetailSnapshot<{ selectedSourceIds: string[] }>
  >;
}

interface SourceRow {
  entry: LyraSourceEntry;
  depth: number;
  hasChildren: boolean;
}

interface NormalizedSourceNode {
  entry: LyraSourceEntry;
  depth: number;
  children: NormalizedSourceNode[];
  leafIds: string[];
}

interface NormalizedSourceModel {
  roots: NormalizedSourceNode[];
  nodes: NormalizedSourceNode[];
  byEntry: WeakMap<LyraSourceEntry, NormalizedSourceNode>;
  leafIds: string[];
  leafIdSet: ReadonlySet<string>;
  limited: boolean;
}

const MAX_SOURCE_NODES = 2_000;
const MAX_SOURCE_DEPTH = 64;
const EMPTY_SOURCE_ENTRIES: readonly LyraSourceEntry[] = Object.freeze([]);
const EMPTY_SOURCE_IDS: readonly string[] = Object.freeze([]);

/** Each normalized leaf id occurs once. Reordering leaves preserves the scope of a bulk toggle. */
function sameLeaves(rendered: readonly string[], current: readonly string[]): boolean {
  if (rendered === current) return true;
  if (rendered.length !== current.length) return false;
  const ids = new Set(current);
  return rendered.every(id => ids.has(id));
}

/**
 * `<lr-source-picker>` — a checkbox tree/list scoping which sources ground the next answer:
 * tri-state folders, select-all, type icons, search. **Not `FormAssociated`, deliberately**: this
 * is a scoping panel, not a form control — the selection is immediate app state consumed by the
 * next retrieval call, exactly the stance `lr-tool-select-dialog` already takes.
 *
 * Public collection properties take bounded, clone-owned readonly snapshots. Create a new
 * collection and reassign it after changes; mutating the assigned array does not update the view.
 *
 * @customElement lr-source-picker
 * @attr readonly - Locks selection while keeping search, folder expansion, and keyboard inspection
 *   usable. The tree then gains an accessible description announcing that the selection cannot be
 *   changed (`sourcePickerReadonlyDescription`).
 * @event lr-selection-change-request - A user toggle (a row click, Space or Enter, or select-all) is about
 * to change the selection; `detail: { selectedSourceIds, previousSelectedSourceIds }` carries the
 * proposed and current leaf-id arrays. Ignored while `readonly` is set. Cancelable: calling `preventDefault()` keeps the current
 * selection (select-all included) and emits no `lr-selection-change`. A listener may instead
 * resolve the request by assigning a new `selectedSourceIds` array itself, which also suppresses
 * the built-in commit. A `sources` reassignment that prunes the selection does not ask.
 * @event lr-selection-change - `detail: { selectedSourceIds }` — the complete updated leaf-id array,
 * fired after every toggle including select-all. Also fires when a `sources` reassignment prunes
 * a previously-selected id that is no longer a valid leaf. Not fired when a consumer sets
 * `selectedSourceIds` directly; that assignment is normalized silently.
 * @csspart load-error - Notice that a part of the component could not be loaded; the next update tries again.
 * @csspart base - The root wrapper.
 * @csspart search - The built-in filter `lr-input`, omitted while `withoutSearch` is set.
 * @csspart select-all - The header select-all row, omitted while `withoutSelectAll` is set.
 * @csspart select-all-control - The shared `lr-checkbox` that owns select-all semantics. Its
 *   change, invalid and focus events, like those of the `search` field, stay inside the picker.
 * @csspart summary - The "{selected} of {total} selected" text.
 * @csspart tree - The `role="tree"` container.
 * @csspart item - One `role="treeitem"` row. Its selection state is exposed only through
 *   tri-state `aria-checked`; `aria-selected` is intentionally absent because it would duplicate
 *   that same state.
 * @csspart disclosure - A folder row's pointer-only expand/collapse indicator. Keyboard
 * expansion remains owned by the surrounding treeitem.
 * @csspart checkbox - The tri-state checkbox glyph.
 * @csspart icon - The `lr-file-icon` type badge.
 * @csspart label - The entry's label text.
 * @csspart empty - The empty state (`noData` when `sources` is empty, `noMatches` when a filter
 * empties the tree).
 * @csspart error - A localized error shown when a nonempty source payload contains no valid rows.
 * @csspart limit - Localized fail-closed status when a cyclic, duplicate, over-depth or
 * over-budget input was truncated by the bounded source-tree normalizer, or when the `sources`
 * snapshot itself dropped entries (an over-limit nested folder included). It replaces the empty
 * state when nothing renderable survived, and is announced politely after mount.
 * @cssprop [--lr-source-picker-checked-bg] - Background of a fully-checked selection control:
 *   the `select-all` pill (defaults to `var(--lr-color-brand-quiet)`) and a fully-selected entry's
 *   `[part="checkbox"]` (defaults to `var(--lr-color-brand)`). The two keep their distinct resting
 *   defaults; setting this prop unifies both.
 * @cssprop [--lr-source-picker-checked-border-color=var(--lr-color-brand)] - Border color of every
 *   checked or mixed selection control.
 * @cssprop [--lr-source-picker-mixed-bg=color-mix(in srgb, var(--lr-color-brand) 50%, var(--lr-color-surface))] -
 *   Background of a partially-selected entry's `[part="checkbox"]`.
 * @cssprop [--lr-source-picker-indent-size=var(--lr-size-1-25rem)] - Indent step added to
 *   `[part="item"]`'s `padding-inline-start` per nesting level. The total indent is capped at
 *   `--lr-size-8rem` so a deeply nested tree cannot push its labels out of view.
 * @cssprop [--lr-source-picker-depth=0] - Internal indent plumbing, not a retheming knob: the row's
 *   own nesting depth, written inline onto `[part="item"]` as a plain number and multiplied by
 *   `--lr-source-picker-indent-size` to produce the indent.
 * @cssprop [--lr-source-picker-item-hover-bg=color-mix(in oklab, transparent, var(--lr-color-mix-partner) var(--lr-color-mix-hover))] - Hover background of a source `[part="item"]` row. Defaults to the shared hover mix over transparent.
 * @cssprop [--lr-source-picker-item-active-bg=color-mix(in oklab, var(--lr-source-picker-item-hover-bg, transparent), var(--lr-color-mix-partner) var(--lr-color-mix-active))] - Pressed background of a source row. Defaults to the hover background mixed by the press step.
 * @status stable
 * @since 4.0.0
 */
export class LyraSourcePicker extends LyraElement<LyraSourcePickerEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    noData: LYRA_DEFAULT_noData,
    noMatches: LYRA_DEFAULT_noMatches,
    search: LYRA_DEFAULT_search,
    selectAllSources: LYRA_DEFAULT_selectAllSources,
    sourceListDefaultLabel: LYRA_DEFAULT_sourceListDefaultLabel,
    sourcePickerLimit: LYRA_DEFAULT_sourcePickerLimit,
    sourcePickerMatches: LYRA_DEFAULT_sourcePickerMatches,
    sourcePickerReadonlyDescription: LYRA_DEFAULT_sourcePickerReadonlyDescription,
    sourcePickerSelection: LYRA_DEFAULT_sourcePickerSelection,
    valueInvalid: LYRA_DEFAULT_valueInvalid,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze([
    'sources',
    'selectedSourceIds',
  ]);

  static override styles = [LyraElement.styles, missingNoticeStyles, srOnly, styles];
  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-selection-change-request',
    'lr-selection-change',
  ]);

  /** Flat (no `children`) or a tree. */
  @property({ attribute: false }) sources: readonly LyraSourceEntry[] = [];
  /** Leaf ids only. Duplicates and ids absent from `sources` are discarded. The picker updates
   * its own copy on toggle *then* emits; reassign to control.
   * @default [] */
  @property({ attribute: false })
  get selectedSourceIds(): readonly string[] { return this._selectedSourceIds; }
  set selectedSourceIds(value: readonly string[]) {
    markVetoGuardWrite(this.selectionGuard);
    this._selectedSourceIds = value;
  }
  private _selectedSourceIds: readonly string[] = [];
  // A listener that answers `lr-selection-change-request` by assigning `selectedSourceIds`
  // finishes before the built-in commit runs; the guard records that it wrote at all.
  private readonly selectionGuard = new VetoWriteGuard();

  constructor() {
    super();
    // The collection boundary treats a repeated source as a no-op before the setter runs, so a
    // listener writing back the array it already assigned is observed there.
    observeOwnedCollectionWrites(this, 'selectedSourceIds', () => markVetoGuardWrite(this.selectionGuard));
  }
  /** Omits the header control that otherwise selects or clears every leaf source, or only the
   *  leaves matching the filter while one is active. */
  @property({ type: Boolean, attribute: 'without-select-all' })
  withoutSelectAll = false;
  /** Omits the built-in source filter. Toggling retains the query and selection, while keeping a
   *  visible tree entry available whenever rows remain. */
  @property({ type: Boolean, attribute: 'without-search' })
  withoutSearch = false;
  /** Locks source selection while keeping search, folder expansion, and keyboard inspection
   *  usable. While set, `[part="tree"]` is described by visually hidden text that tells assistive
   *  technology the selection cannot be changed. Reflects to the `readonly` attribute.
   *  @default false */
  @property({ type: Boolean, reflect: true })
  readonly = false;

  /** Density tier for the built-in filter field, on the library's one size ladder, in either
   *  spelling -- `2xs`/`xs`/`s`/`m`/`l`/`xl`, or Web Awesome's and Shoelace's
   *  `small`/`medium`/`large`. Forwarded to the composed `<lr-input>`, which is the only way to
   *  reach it: that control resolves its tier inside its own shadow root, so no custom property
   *  this component could publish would get there. Forwarded as a property rather than an
   *  attribute, because removing an already-written `size` attribute again would leave the child's
   *  own `size` at `null` instead of back at its own default. Opt-in: with no size the field keeps
   *  its own `m` default, exactly what it rendered before. Unsupported values normalize to the
   *  omitted state and remove the attribute. */
  @property({ reflect: true, converter: optionalSizeConverter }) size?: LyraSize;
  /** Fallback accessible label for the source tree. Omitting it, or an empty or
   *  whitespace-only value, falls back to the localized default. */
  @property({ converter: optionalStringConverter }) label?: string;
  /** JS-only accessible-name override for the tree. A markup `aria-label` names the component
   *  as a whole, so it is not cloned onto the inner tree. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;

  @state() private expandedIds = new Set<string>();
  @state() private query = '';
  @state() private activeId: string | null = null;
  private pendingFocusIndex: number | 'search' | 'base' | undefined;
  /** Focused search or select-all chrome as an update starts, so focus survives its removal. */
  private focusedChrome?: HTMLElement;
  private keyboardFocusGeneration = 0;
  private normalizedInput?: readonly LyraSourceEntry[];
  private normalizedModel?: NormalizedSourceModel;
  private readonly announcementSink = new AnnouncementSinkController(this, { eager: ['polite'] });
  private isMounting = true;
  private lastFilterAnnouncement = '';
  private wasLimited = false;

  private get sourceEntries(): readonly LyraSourceEntry[] {
    return isRuntimeArray(this.sources) ? this.sources : EMPTY_SOURCE_ENTRIES;
  }

  /** Whether any `sources` input was lost: by the bounded normalizer, or already at the public
   *  collection snapshot, which can drop an over-limit folder before the normalizer sees it. */
  private get sourcesLimited(): boolean {
    return (this.sourceEntries.length > 0 && this.sourceModel.limited) ||
      publicCollectionTruncation(this, 'sources') !== undefined;
  }

  private get selectedIds(): readonly string[] {
    return isRuntimeArray(this.selectedSourceIds)
      ? this.selectedSourceIds
      : EMPTY_SOURCE_IDS;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) this.requestUpdate();
  }

  override disconnectedCallback(): void {
    this.pendingFocusIndex = undefined;
    this.focusedChrome = undefined;
    this.keyboardFocusGeneration += 1;
    this.isMounting = true;
    this.lastFilterAnnouncement = '';
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.announcementSink.adopted();
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  /** Builds a bounded, acyclic, nonblank first-id-wins tree once per `sources` identity. */
  private get sourceModel(): NormalizedSourceModel {
    if (this.normalizedInput === this.sourceEntries && this.normalizedModel)
      return this.normalizedModel;
    const roots: NormalizedSourceNode[] = [];
    const nodes: NormalizedSourceNode[] = [];
    const byEntry = new WeakMap<LyraSourceEntry, NormalizedSourceNode>();
    const seenObjects = new WeakSet<object>();
    const seenIds = new Set<string>();
    let limited = false;
    const stack: Array<{
      sources: readonly LyraSourceEntry[];
      target: NormalizedSourceNode[];
      depth: number;
      index: number;
    }> = [];
    stack.push({
      sources: this.sourceEntries,
      target: roots,
      depth: 0,
      index: 0,
    });
    let inspected = 0;
    while (stack.length) {
      const frame = stack[stack.length - 1]!;
      if (frame.index >= frame.sources.length) {
        stack.pop();
        continue;
      }
      if (inspected >= MAX_SOURCE_NODES) {
        limited = true;
        break;
      }
      const source = frame.sources[frame.index++];
      inspected++;
      if (
        !source ||
        typeof source !== 'object' ||
        seenObjects.has(source) ||
        !isNonBlankIdentity(source.id) ||
        !isNonBlankIdentity(source.label) ||
        seenIds.has(source.id)
      ) {
        limited = true;
        continue;
      }
      seenObjects.add(source);
      seenIds.add(source.id);
      const declaredGroup = isRuntimeArray(source.children);
      const entry: LyraSourceEntry = {
        id: source.id,
        label: source.label,
        ...(source.mimeType !== undefined ? { mimeType: source.mimeType } : {}),
        ...(source.name !== undefined ? { name: source.name } : {}),
        ...(declaredGroup ? { children: [] } : {}),
      };
      const node: NormalizedSourceNode = {
        entry,
        depth: frame.depth,
        children: [],
        leafIds: [],
      };
      frame.target.push(node);
      nodes.push(node);
      byEntry.set(entry, node);
      const children = isRuntimeArray(source.children) ? source.children : [];
      if (children.length && frame.depth >= MAX_SOURCE_DEPTH) limited = true;
      if (children.length && frame.depth < MAX_SOURCE_DEPTH)
        stack.push({
          sources: children,
          target: node.children,
          depth: frame.depth + 1,
          index: 0,
        });
    }
    // Child arrays are populated after their parent clone was created; publish the finished clone
    // links and derive descendant leaves bottom-up without recursion. Ids are unique across the
    // whole tree and every node has one parent, so the concatenated leaf lists hold no duplicates.
    for (let index = nodes.length - 1; index >= 0; index--) {
      const node = nodes[index]!;
      if (node.entry.children !== undefined)
        node.entry.children = node.children.map((child) => child.entry);
      node.leafIds =
        node.entry.children === undefined
          ? [node.entry.id]
          : node.children.flatMap((child) => child.leafIds);
    }
    const leafIds = roots.flatMap((root) => root.leafIds);
    this.normalizedInput = this.sourceEntries;
    this.normalizedModel = { roots, nodes, byEntry, leafIds, leafIdSet: new Set(leafIds), limited };
    return this.normalizedModel;
  }

  private allLeafIds(): string[] {
    return this.sourceModel.leafIds;
  }

  private descendantLeafIds(entry: LyraSourceEntry): string[] {
    return this.sourceModel.byEntry.get(entry)?.leafIds ?? [];
  }

  private normalizedSelectedSourceIds(): string[] {
    const valid = this.sourceModel.leafIdSet;
    const seen = new Set<string>();
    return this.selectedIds.filter((id) => {
      if (!valid.has(id) || seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  }

  private checkedState(
    entry: LyraSourceEntry,
    selectedIds: ReadonlySet<string>
  ): 'true' | 'false' | 'mixed' {
    let anySelected = false;
    let anyUnselected = false;
    for (const id of this.descendantLeafIds(entry)) {
      if (selectedIds.has(id)) anySelected = true;
      else anyUnselected = true;
      if (anySelected && anyUnselected) return 'mixed';
    }
    return anySelected ? 'true' : 'false';
  }

  private isFiltering(): boolean {
    return !this.withoutSearch && this.query.trim().length > 0;
  }

  private readonly foldedLabels = createHaystackMemo<NormalizedSourceNode>((node, locale) =>
    foldSearchText(node.entry.label, locale)
  );

  private rowsCache?: {
    readonly key: readonly unknown[];
    readonly locale: string;
    readonly rows: SourceRow[];
    readonly selfMatches: number;
  };

  private visibleRows(): SourceRow[] {
    return this.rowProjection().rows;
  }

  private rowProjection(): { rows: SourceRow[]; selfMatches: number } {
    const filtering = this.isFiltering();
    const model = this.sourceModel;
    const locale = this.effectiveLocale;
    const needle = filtering ? prepareNeedle(this.query, locale) : '';
    const key = [model, filtering, needle, locale, filtering ? null : this.expandedIds];
    const cached = this.rowsCache;
    if (cached && key.every((value, index) => value === cached.key[index])) return cached;
    const rows: SourceRow[] = [];
    const matches = new Set<NormalizedSourceNode>();
    const selfMatched = new Set<LyraSourceEntry>();
    if (filtering) {
      const folded = this.foldedLabels(model.nodes, locale);
      for (let index = model.nodes.length - 1; index >= 0; index--) {
        const node = model.nodes[index]!;
        const own = folded[index]!.includes(needle);
        if (own) selfMatched.add(node.entry);
        if (own || node.children.some((child) => matches.has(child))) matches.add(node);
      }
    }
    const stack = [...model.roots].reverse();
    while (stack.length) {
      const node = stack.pop()!;
      if (filtering && !matches.has(node)) continue;
      const hasChildren = node.entry.children !== undefined;
      rows.push({ entry: node.entry, depth: node.depth, hasChildren });
      if (hasChildren && (filtering || this.expandedIds.has(node.entry.id))) {
        for (let index = node.children.length - 1; index >= 0; index--)
          stack.push(node.children[index]!);
      }
    }
    let selfMatches = 0;
    for (const row of rows) if (selfMatched.has(row.entry)) selfMatches += 1;
    this.rowsCache = { key, locale, rows, selfMatches };
    return this.rowsCache;
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (changed.has('sources') || changed.has('selectedSourceIds')) {
      pruneOwnedSelection(this, 'selectedSourceIds', {
        normalize: () => this.normalizedSelectedSourceIds(),
        rows: () => this.sourceEntries,
        report: this.hasUpdated && changed.has('sources') ? ids => this.reportSelection(ids) : undefined,
      });
    }
    // A selection listener may already have moved focus outside the picker.
    const active = shadowFocusTarget(this);
    this.focusedChrome = isHtmlElement(active) &&
      active.matches('[part~="search"], [part~="select-all-control"]') ? active : undefined;
    if (
      !changed.has('sources') &&
      !changed.has('query') &&
      !changed.has('expandedIds') &&
      !changed.has('withoutSearch') &&
      // A search matches by the rules of the locale.
      (!this.rowsCache || this.rowsCache.locale === this.effectiveLocale)
    )
      return;

    const renderedRows = active
      ? Array.from(this.renderRoot.querySelectorAll<HTMLElement>('[part~="item"]'))
      : [];
    const focusedIndex = active ? renderedRows.indexOf(active as HTMLElement) : -1;
    const rows = this.visibleRows();
    const retainedIndex = rows.findIndex(
      (row) => row.entry.id === this.activeId
    );
    const nextIndex =
      retainedIndex >= 0
        ? retainedIndex
        : rows.length
        ? Math.min(Math.max(focusedIndex, 0), rows.length - 1)
        : -1;
    this.activeId = nextIndex >= 0 ? rows[nextIndex]!.entry.id : null;

    if (focusedIndex >= 0) {
      this.pendingFocusIndex =
        nextIndex >= 0
          ? nextIndex
          : this.sourceModel.roots.length === 0 || this.withoutSearch
          ? 'base'
          : 'search';
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    ensureLazyChildren(this, 'source-picker', true);
    const pending = this.pendingFocusIndex;
    if (pending !== undefined) {
      this.pendingFocusIndex = undefined;
      if (pending === 'search') {
        (
          this.renderRoot.querySelector(
            '[part~="search"]'
          ) as HTMLElement | null
        )?.focus();
      } else if (pending === 'base') {
        this.renderRoot.querySelector<HTMLElement>('[part="base"]')?.focus();
      } else {
        const rows =
          this.renderRoot.querySelectorAll<HTMLElement>('[part~="item"]');
        rows[pending]?.focus();
      }
    }
    const chrome = this.focusedChrome;
    this.focusedChrome = undefined;
    if (pending === undefined && chrome) {
      const root = this.renderRoot;
      const fallbacks = [
        root.querySelector<HTMLElement>('[part~="select-all-control"]'),
        root.querySelector<HTMLElement>('[part~="item"][tabindex="0"]'),
        root.querySelector<HTMLElement>('[part~="search"]'),
        root.querySelector<HTMLElement>('[part="base"]'),
      ];
      if (!chrome.isConnected) {
        // The focused search or select-all control was just removed: hand focus to the next
        // control that remains, then the root, only while focus has really fallen out of the picker.
        repairUnavailableControlFocus(chrome, fallbacks);
      } else if (chrome.matches(':disabled')) {
        // The focused select-all control was just disabled (e.g. readonly turned on): move focus
        // to the next available control when focus stayed inside it or fell to the document root.
        const current = activeFocusFromHost(this);
        const lost =
          !current ||
          current === this.ownerDocument.body ||
          current === this.ownerDocument.documentElement;
        if (shadowFocusTarget(this) === chrome || lost) {
          focusFirstAvailable(fallbacks);
        }
      }
    }

    const wasMounting = this.isMounting;
    this.isMounting = false;
    const limited = this.sourcesLimited;
    if (!wasMounting && limited && !this.wasLimited) this.announcementSink.announcePolite(this.localize('sourcePickerLimit'));
    this.wasLimited = limited;
    if (wasMounting || (!changed.has('query') && !changed.has('sources')))
      return;
    if (!this.isFiltering()) {
      this.lastFilterAnnouncement = '';
      return;
    }
    // Ancestor folders remain visible for navigation but are not matches unless their own label
    // matches the query.
    const query = prepareNeedle(this.query, this.effectiveLocale);
    const count = this.rowProjection().selfMatches;
    const signature = `${query}\u0000${count}`;
    if (signature === this.lastFilterAnnouncement) return;
    this.lastFilterAnnouncement = signature;
    this.announcementSink.announcePolite(count === 0
      ? this.localize('noMatches')
      : this.localize('sourcePickerMatches', undefined, {
          count: getNumberFormat(this.effectiveLocale).format(count),
          pluralCount: count,
        }));
  }

  private reportSelection(selectedSourceIds: string[]): void {
    this.emit('lr-selection-change', { selectedSourceIds });
  }

  /** Asks through `lr-selection-change-request`, then commits; returns whether it committed. */
  private commitSelection(next: string[], previous: readonly string[]): boolean {
    let committed = false;
    requestThenCommit({
      requestDetail: { selectedSourceIds: next, previousSelectedSourceIds: [...previous] },
      emitRequest: (detail, init: { cancelable: true }) =>
        this.emit('lr-selection-change-request', detail, init),
      guard: this.selectionGuard,
      commit: () => {
        // A request listener can refresh the sources without writing the selection.
        const leaves = this.sourceModel.leafIdSet;
        if (next.some(id => !leaves.has(id))) return;
        committed = true;
        this.selectedSourceIds = next;
        this.reportSelection(next);
      },
    });
    return committed;
  }

  private toggleEntry(entry: LyraSourceEntry): void {
    if (this.readonly) return;
    const leaves = this.descendantLeafIds(entry);
    // An empty folder has nothing to select, so there is no change to ask about or report.
    if (leaves.length === 0) return;
    const previous = this.normalizedSelectedSourceIds();
    const set = new Set(previous);
    const willSelect = this.checkedState(entry, set) !== 'true';
    for (const id of leaves) {
      if (willSelect) set.add(id);
      else set.delete(id);
    }
    this.commitSelection([...set], previous);
  }

  /** The select-all checkbox and the filter field are internal chrome: their composed events stay
   *  inside, and `lr-selection-change` is the one host-level report. */
  private stopOwnedEvent = (event: Event): void => {
    event.stopPropagation();
  };

  /** The leaves select-all acts on: every leaf, or only the visible ones while filtering. */
  private selectAllTargets(rows: readonly SourceRow[]): string[] {
    return this.isFiltering()
      ? rows.filter((row) => !row.hasChildren).map((row) => row.entry.id)
      : this.allLeafIds();
  }

  private toggleSelectAll(rendered: readonly string[]): void {
    if (this.readonly || this.withoutSelectAll) {
      this.requestUpdate();
      return;
    }
    const targets = this.selectAllTargets(this.visibleRows());
    if (!targets.length || !sameLeaves(rendered, targets)) {
      // The visible scope can change before the checkbox's change event reaches us.
      // The box has already flipped itself; re-render so live() puts it back.
      this.requestUpdate();
      return;
    }
    const previous = this.normalizedSelectedSourceIds();
    const selected = new Set(previous);
    const allSelected = targets.every((id) => selected.has(id));
    for (const id of targets) {
      if (allSelected) selected.delete(id);
      else selected.add(id);
    }
    // The select-all box has already flipped itself by now; a refused or redirected request
    // re-renders so `live()` puts it back on the selection that actually holds.
    if (!this.commitSelection([...selected], previous)) this.requestUpdate();
  }

  private focusRowByIndex(index: number, rows: SourceRow[]): void {
    const targetId = rows[index]!.entry.id;
    this.activeId = targetId;
    const generation = ++this.keyboardFocusGeneration;
    const retainsFocus = captureFocusContinuity(this);
    void this.updateComplete.then(() => {
      if (!retainsFocus() || generation !== this.keyboardFocusGeneration)
        return;
      const currentIndex = this.visibleRows().findIndex(
        (row) => row.entry.id === targetId
      );
      if (currentIndex < 0) return;
      const items = this.renderRoot.querySelectorAll('[part~="item"]');
      (items[currentIndex] as HTMLElement | undefined)?.focus();
    });
  }

  private onTreeKeyDown(e: KeyboardEvent, rendered: NormalizedSourceModel): void {
    if (shouldIgnoreNavigationKey(e)) return;
    const rows = this.visibleRows();
    if (rows.length === 0) return;
    // A queued focus move can put activeId ahead of the row that received the key.
    const activating = e.key === 'Enter' || e.key === ' ';
    const origin = activating && isHtmlElement(e.target) ? e.target.getAttribute('data-source-id') : null;
    const index = rows.findIndex(row => row.entry.id === (origin ?? this.activeId));
    const currentIndex = Math.max(0, index);
    const current = rows[currentIndex]!;
    const rtl = this.effectiveDirection === 'rtl';
    const expandKey = rtl ? 'ArrowLeft' : 'ArrowRight';
    const collapseKey = rtl ? 'ArrowRight' : 'ArrowLeft';
    // A filter shows every matching folder open whatever its stored state.
    const filtering = this.isFiltering();
    const expanded = current.hasChildren && (filtering || this.expandedIds.has(current.entry.id));

    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        this.focusRowByIndex(Math.min(rows.length - 1, currentIndex + 1), rows);
        break;
      case 'ArrowUp':
        e.preventDefault();
        this.focusRowByIndex(Math.max(0, currentIndex - 1), rows);
        break;
      case 'Home':
        e.preventDefault();
        this.focusRowByIndex(0, rows);
        break;
      case 'End':
        e.preventDefault();
        this.focusRowByIndex(rows.length - 1, rows);
        break;
      case expandKey:
        e.preventDefault();
        if (current.hasChildren && !expanded) {
          this.expandedIds = new Set(this.expandedIds).add(current.entry.id);
        } else if (expanded) {
          const next = rows[currentIndex + 1];
          if (next && next.depth > current.depth)
            this.focusRowByIndex(currentIndex + 1, rows);
        }
        break;
      case collapseKey:
        e.preventDefault();
        // While filtering a folder cannot visibly collapse, so the key moves to the parent instead.
        if (expanded && !filtering) {
          const set = new Set(this.expandedIds);
          set.delete(current.entry.id);
          this.expandedIds = set;
        } else {
          for (let i = currentIndex - 1; i >= 0; i--) {
            if (rows[i]!.depth < current.depth) {
              this.focusRowByIndex(i, rows);
              break;
            }
          }
        }
        break;
      case 'Enter':
      case ' ':
        e.preventDefault();
        if (index < 0 || e.repeat || this.readonly) return;
        if (rendered !== this.sourceModel) {
          // A folder can keep its id while its selection targets change.
          const previous = rendered.nodes.find(node => node.entry.id === current.entry.id);
          if (!previous || !sameLeaves(previous.leafIds, this.descendantLeafIds(current.entry))) return;
        }
        this.toggleEntry(current.entry);
        break;
      default:
        return;
    }
  }

  private renderRow(
    row: SourceRow,
    active: boolean,
    selectedIds: ReadonlySet<string>
  ): TemplateResult {
    const state = this.checkedState(row.entry, selectedIds);
    const expanded =
      row.hasChildren &&
      (this.expandedIds.has(row.entry.id) || this.isFiltering());
    return html`
      <div
        part="item"
        role="treeitem"
        data-source-id=${row.entry.id}
        tabindex=${active ? '0' : '-1'}
        aria-checked=${state}
        aria-expanded=${row.hasChildren
          ? expanded
            ? 'true'
            : 'false'
          : nothing}
        aria-level=${row.depth + 1}
        style=${styleMap({ '--lr-source-picker-depth': String(row.depth) })}
        @click=${() => {
          this.activeId = row.entry.id;
          this.toggleEntry(row.entry);
        }}
        @focus=${() => {
          this.activeId = row.entry.id;
        }}
      >
        ${row.hasChildren
          ? html`<span
              part="disclosure"
              aria-hidden="true"
              @click=${(event: MouseEvent) => {
                event.stopPropagation();
                // A filter holds every matching folder open; a click must not change hidden state.
                if (this.isFiltering()) return;
                const next = new Set(this.expandedIds);
                if (expanded) next.delete(row.entry.id);
                else next.add(row.entry.id);
                this.expandedIds = next;
              }}
              >${chevronIcon()}</span
            >`
          : nothing}
        <span part="checkbox" aria-hidden="true" data-state=${state}></span>
        <lr-file-icon
          part="icon"
          decorative
          .strings=${this.strings}
          mime-type=${row.entry.mimeType ?? ''}
          name=${row.hasChildren ? nothing : row.entry.name ?? row.entry.label}
        ></lr-file-icon>
        <span part="label">${row.entry.label}</span>
      </div>
    `;
  }

  override render(): TemplateResult {
    // A JS-only accessibleLabel names the inner picker while the host attribute names the host.
    const hostLabel = this.getAttribute('aria-label');
    const label =
      normalizeLabel(
        hostLabel === null
          ? this.accessibleLabel ?? this.label
          : this.label != null && this.label !== hostLabel
          ? this.label
          : null
      ) ?? this.localize('sourceListDefaultLabel');
    const sourceModel = this.sourceModel;
    const selectedIds = this.normalizedSelectedSourceIds();
    const selectedIdSet = new Set(selectedIds);
    if (sourceModel.roots.length === 0) {
      if (publicCollectionTruncation(this, 'sources') !== undefined) {
        // The snapshot dropped every entry (e.g. one over-limit folder): say so instead of
        // claiming there is no data. Malformed-only input keeps the `error` state below.
        return html`<div part="base" tabindex="-1">
          <div part="limit" role="note">${this.localize('sourcePickerLimit')}</div>
        </div>`;
      }
      if (this.sourceEntries.length > 0) {
        return html`<div part="base" tabindex="-1">
          <div part="error">${this.localize('valueInvalid')}</div>
        </div>`;
      }
      return html`<div part="base" tabindex="-1">
        ${renderMissingNotice(this)}<lr-empty part="empty" heading=${this.localize('noData')}></lr-empty>
      </div>`;
    }
    const rows = this.visibleRows();
    const activeId = this.activeId ?? rows[0]?.entry.id ?? null;
    const targets = this.selectAllTargets(rows);
    const targetsSelected = targets.filter((id) => selectedIdSet.has(id)).length;
    const numberFormat = getNumberFormat(this.effectiveLocale);
    const selectAllState: 'true' | 'false' | 'mixed' =
      targetsSelected === 0
        ? 'false'
        : targetsSelected === targets.length
        ? 'true'
        : 'mixed';

    return html`
      <div part="base" tabindex="-1">
        ${renderMissingNotice(this)}${!this.withoutSearch
          ? html`<lr-input .strings=${this.strings}
              part="search"
              .size=${this.size ?? 'm'}
              placeholder=${this.localize('search')}
              .value=${this.query}
              @input=${this.stopOwnedEvent}
              @change=${this.stopOwnedEvent}
              @lr-change=${this.stopOwnedEvent}
              @lr-change-request=${this.stopOwnedEvent}
              @lr-clear=${this.stopOwnedEvent}
              @lr-input-settled=${this.stopOwnedEvent}
              @lr-invalid=${this.stopOwnedEvent}
              @focus=${this.stopOwnedEvent}
              @blur=${this.stopOwnedEvent}
              @lr-input=${(e: CustomEvent<{ value: string }>) => {
                e.stopPropagation();
                this.query = e.detail.value;
              }}
            ></lr-input>`
          : nothing}
        ${!this.withoutSelectAll
          ? html`<div part="select-all">
              <lr-checkbox .strings=${this.strings}
                part="select-all-control"
                ?disabled=${this.readonly}
                .checked=${live(selectAllState === 'true')}
                .indeterminate=${live(selectAllState === 'mixed')}
                @lr-change-request=${(event: Event) => {
                  event.stopPropagation();
                  if (this.readonly) event.preventDefault();
                }}
                @input=${this.stopOwnedEvent}
                @lr-input=${this.stopOwnedEvent}
                @change=${this.stopOwnedEvent}
                @lr-invalid=${this.stopOwnedEvent}
                @focus=${this.stopOwnedEvent}
                @blur=${this.stopOwnedEvent}
                @lr-change=${(event: Event) => {
                  event.stopPropagation();
                  this.toggleSelectAll(targets);
                }}
                >${this.localize('selectAllSources')}</lr-checkbox
              >
              <span part="summary"
                >${this.localize('sourcePickerSelection', undefined, {
                  selected: numberFormat.format(selectedIds.length),
                  total: numberFormat.format(this.allLeafIds().length),
                })}</span
              >
            </div>`
          : nothing}
        ${rows.length === 0
          ? html`<lr-empty
              part="empty"
              heading=${this.localize('noMatches')}
            ></lr-empty>`
          : html`<div
              part="tree"
              role="tree"
              aria-multiselectable="true"
              aria-label=${label}
              aria-describedby=${this.readonly ? 'readonly-description' : nothing}
              @keydown=${(event: KeyboardEvent) => this.onTreeKeyDown(event, sourceModel)}
            >
              ${repeat(rows, (row) => row.entry.id, (row) =>
                this.renderRow(row, row.entry.id === activeId, selectedIdSet)
              )}
            </div>
            ${this.readonly
              ? html`<span id="readonly-description" class="sr-only">${this.localize('sourcePickerReadonlyDescription')}</span>`
              : nothing}`}
        ${this.sourcesLimited
          ? html`<div part="limit" role="note">${this.localize('sourcePickerLimit')}</div>`
          : nothing}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-source-picker': LyraSourcePicker;
  }
}
