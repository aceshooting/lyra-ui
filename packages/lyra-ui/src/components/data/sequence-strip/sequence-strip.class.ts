import { isRuntimeArray } from '../../../internal/object-guards.js';
import type { SequenceStripItem } from './sequence-strip-item.js';
export type { SequenceStripItem } from './sequence-strip-item.js';
import type { SequenceStripSourceController } from './sequence-strip-source-controller.js';
import type { LyraSequenceSource, LyraSequenceRangeSummary } from './sequence-strip-source.js';
export type { LyraSequenceSource, LyraSequenceRangeSummary } from './sequence-strip-source.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { guard } from 'lit/directives/guard.js';
import { styleMap } from '../../../internal/style-map.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { getPlainListFormat, getPlainNumberFormat } from '../../../internal/intl-cache.js';
import { resolveListMove } from '../../../internal/list-navigation.js';
import { shouldIgnoreActivationKey, shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { AllocationObserverController } from '../../../internal/owned-observer.js';
import { activateNonmodalOverlay, type OverlayHandle } from '../../../internal/nonmodal-overlay-manager.js';
import { isElementNode } from '../../../internal/dom-guards.js';
import { sanitizeCssColor } from '../../../internal/safe-css.js';
import { clampIndex, finiteCount, nearestEnabledIndex } from '../../../internal/numbers.js';
import { readOwnArrayLength, readOwnDataValue } from '../../../internal/data-descriptors.js';
import { renderItemLimit } from '../../../internal/item-limit-notice.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { activeFocusFromHost, captureFocusContinuity, shadowFocusTarget } from '../../../internal/active-element.js';
import { isKeyboardFocusEvent } from '../../../internal/focus-modality.js';
import { lyraLocaleCatalogVersion } from '../../../internal/localization-runtime.js';
import { styles } from './sequence-strip.styles.js';
import { blankNumberConverter, optionalStringConverter } from '../../../internal/converters.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_sequenceStripBucketLabel, LYRA_DEFAULT_sequenceStripBucketSummary, LYRA_DEFAULT_sequenceStripCategoryCount, LYRA_DEFAULT_sequenceStripCellKeyboardHelp, LYRA_DEFAULT_sequenceStripEmpty, LYRA_DEFAULT_sequenceStripItemCount, LYRA_DEFAULT_sequenceStripRangeCount, LYRA_DEFAULT_sequenceStripSourceError, LYRA_DEFAULT_sequenceStripSourceItemLabel, LYRA_DEFAULT_sequenceStripSourceItemUnavailable, LYRA_DEFAULT_sequenceStripSourceKeyboardHelp, LYRA_DEFAULT_sequenceStripSourceRangeDetails, LYRA_DEFAULT_sequenceStripUnnamedCategory } from '../../../internal/default-strings/data.generated.js';
import { LYRA_DEFAULT_loading, LYRA_DEFAULT_retry, LYRA_DEFAULT_treeLimit } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export interface SequenceStripCategory {
  readonly id: string;
  /** A CSS color. Invalid values and `url()` paint servers render transparently. */
  readonly color: string;
  /** Human-readable name used in the auto-generated `aria-label` summary and as the hover-tooltip
   *  fallback text for items with no `label` of their own. An omitted or blank label uses the
   *  localized unnamed-category label rather than exposing an internal id. */
  readonly label?: string;
}

/** A bounded cell count keeps high-cardinality strips responsive. Past it the strip does NOT drop
 * the surplus: it distributes every retained item over exactly this many cells, so the rendered
 * width always spans the whole sequence. */
const MAX_RENDERED_CELLS = 200;
const MAX_RENDERED_CATEGORIES = 200;
const MAX_SEQUENCE_COLLECTION_ENTRIES = 10_000;

function sequenceLength(value: unknown): number {
  return isRuntimeArray(value) ? readOwnArrayLength(value) ?? 0 : 0;
}

/** The first bounded entries of an untyped array, read through data descriptors without copying
 *  it, so a throwing species constructor, proxy trap or index getter cannot escape a setter. */
function* boundedEntries(value: readonly unknown[], sourceLength: number): Generator<unknown> {
  const length = Math.min(sourceLength, MAX_SEQUENCE_COLLECTION_ENTRIES);
  for (let index = 0; index < length; index++) yield readOwnDataValue(value, index);
}

/**
 * One rendered strip cell. At or below `MAX_RENDERED_CELLS` a cell is exactly one item
 * (`start === end`). Past it a cell is a contiguous RANGE of items painted by that range's
 * dominant category — the strip keeps representing the full span at full width instead of
 * stretching a leading window across it.
 */
interface SequenceStripCell {
  /** Index of this cell's first item in the canonical sequence. */
  readonly start: number;
  /** Index of this cell's last item, inclusive — equal to `start` for a one-item cell. */
  readonly end: number;
  /** The category painting the cell: the item's own, or the range's dominant one. */
  readonly categoryId: string;
  /** Whether ANY item in the range sets `marker` — the marker is a presence annotation, so a
   *  range that contains one still reports it rather than averaging it away. */
  readonly marker: boolean;
}

/**
 * First item index of bucket `cell` when `total` items are spread over `cellCount` cells.
 *
 * `ceil(cell * total / cellCount)` is the exact inverse of the `floor(item * cellCount / total)`
 * lookup in `cellIndexForItem()`, so the two can never disagree about which cell owns an item.
 * Every bucket holds at least
 * `floor(total / cellCount) >= 1` items while `cellCount <= total`, so no cell is ever empty.
 */
function bucketStartIndex(cell: number, total: number, cellCount: number): number {
  return Math.ceil((cell * total) / cellCount);
}

/** Projects `items` into at most `MAX_RENDERED_CELLS` span-preserving cells. */
function buildSequenceStripCells(items: readonly SequenceStripItem[]): SequenceStripCell[] {
  const total = finiteCount(items.length);
  if (total === 0) return [];
  const cellCount = Math.min(total, MAX_RENDERED_CELLS);
  if (cellCount === total) {
    return items.map((item, index) => ({
      start: index,
      end: index,
      categoryId: item.categoryId,
      marker: item.marker === true,
    }));
  }
  const cells: SequenceStripCell[] = [];
  for (let cell = 0; cell < cellCount; cell++) {
    const start = bucketStartIndex(cell, total, cellCount);
    const end = bucketStartIndex(cell + 1, total, cellCount) - 1;
    const counts = new Map<string, number>();
    let marker = false;
    for (let index = start; index <= end; index++) {
      // Buckets tile 0..total-1 exactly, and `items` is dense.
      const item = items[index]!;
      if (item.marker === true) marker = true;
      counts.set(item.categoryId, (counts.get(item.categoryId) ?? 0) + 1);
    }
    // A Map iterates in insertion order, which here is first-occurrence order, so the strict `>`
    // resolves a tie to the category that appears EARLIEST in the range. Comparing as the counts
    // were accumulated instead would hand a tie to whichever category reached the shared maximum
    // last, which reads as an arbitrary flicker when one item is appended.
    let categoryId = '';
    let dominantCount = 0;
    for (const [id, count] of counts) {
      if (count > dominantCount) {
        dominantCount = count;
        categoryId = id;
      }
    }
    cells.push({ start, end, categoryId, marker });
  }
  return cells;
}

/** Detail of `lr-item-activate`: which strip item the user picked. */
export interface LyraSequenceStripActivateDetail {
  readonly index: number;
  readonly id: string;
  readonly item: SequenceStripItem;
}

export interface LyraSequenceStripEventMap {
  'lr-item-activate': CustomEvent<LyraSequenceStripActivateDetail>;
}

/**
 * `<lr-sequence-strip>` — a compact, one-thin-cell-per-item strip visualizing a sequence of
 * categorical states, with an optional secondary per-cell marker. Pure CSS/flex, no chart.js/SVG/
 * canvas — sized/named consistently with the sparkline/heatmap family, but a glanceable aggregate
 * visualization. The strip is a labeled `role="list"` and each cell is a named list item.
 * Exactly one cell is tabbable; Left/Right and Home/End rove through the cells and show the same
 * detail tooltip as mouse or pen hover (a touch contact opens no hover tooltip). Clicking a cell, or pressing Enter/Space on the roving cell,
 * emits the controlled `lr-item-activate` event without moving selection. The list is named by a
 * host `aria-label`, then by `label`, and otherwise by its generated category summary.
 * A category whose label is omitted or blank uses the localized unnamed-category label for
 * affected list-item names and tooltips, its summary clause, and its legend row.
 * Controlled item refreshes preserve the focused
 * item by id, clamp to the nearest survivor, and focus the stable list when the strip becomes empty.
 * A queued arrow/Home/End focus is generation- and identity-bound: replacing `items`, disconnecting,
 * or reconnecting before that update settles cannot focus the same numeric index in a new model.
 * At most 200 cells are rendered. Past that cap the strip becomes a span-preserving OVERVIEW rather
 * than a window: the retained items are distributed over exactly 200 contiguous ranges, each cell
 * painted by its range's dominant category and marked when any item in it is, so the strip still
 * represents the whole sequence at full width. Roving focus, `aria-posinset`/`aria-setsize`,
 * `aria-current` and activation all address those cells; activating a range emits its FIRST item.
 * Assignment
 * retains at most the first 10,000 items and categories as detached frozen snapshots; reassign a
 * collection after changing it.
 *
 * An item may also set `disabled`, marking it non-actionable: the cell that represents it gets
 * `aria-disabled="true"` and no hover or press styling, but still shows the selection while
 * `selectedIndex` points at it. Activating it (click or Enter/Space)
 * emits nothing, and roving Left/Right/Home/End navigation -- including the default resting tab
 * stop -- steps past it instead of landing on it. Above the cell cap, a range cell's disabled state
 * follows its own activated item, the range's first (see `lr-item-activate` above). Omitted or
 * `false` leaves the item fully actionable.
 *
 * A non-null source supplies complete indexed access instead of the bounded items snapshot.
 * Source summaries partition the full logical sequence into at most 200 proportional ranges,
 * with at most 200 distinct categories and 40,000 count pairs. Providers own indexing and
 * aggregation. Source dominant-category ties use category configuration order, then lexical ID;
 * legacy ties still use earliest occurrence. Mixed ranges report their enabled count; activation
 * resolves the first exact item and emits nothing if it is disabled or unavailable.
 * revealSourceItem(indexOrId) and the exact inspector address arbitrary original positions.
 * Arrow keys, Home and End inspect exact positions; Enter activates the admitted enabled item.
 * Inspection does not change selectedIndex. Exact item text is limited to 65,536 aggregate UTF-16
 * units and summary category IDs to 1,024 units. Loading/errors revoke previous actions. Null or
 * undefined restores legacy inputs; other invalid source values fail visibly.
 *
 * @customElement lr-sequence-strip
 * @event lr-item-activate - Fired when a cell is clicked, or activated with Enter/Space on the
 *   roving-tabindex focus. `detail: { index, id, item }` identifies the picked item — the range's
 *   FIRST item once the strip is past its cell cap. Not
 *   cancelable, and it does not move `selectedIndex` on its own -- the selection is controlled,
 *   so the consumer stays the single source of truth for a playback index this strip does not own.
 * @csspart base - The root strip wrapper (`role="list"`).
 * @csspart cell - Each named, roving-focus cell, background-colored by its category — one item
 * below the render cap, one dominant-coloured item range above it. Carries `aria-disabled="true"`
 * while the item it activates sets `disabled`.
 * @csspart marker - The small bottom marker on a cell any of whose items sets `marker: true`.
 * @csspart tooltip - The hover/focus tooltip showing the active cell's label, positioned from that
 * active cell.
 * @csspart legend - The static category key rendered below the strip when `with-legend` is set
 * (`aria-hidden` — it repeats the strip's own `aria-label` visually).
 * @csspart legend-item - One swatch + label pair in the legend, one per `categories` entry (plus one
 * trailing marker row when `markerLabel` is set).
 * @csspart legend-swatch - The color chip of a legend item, matching that category's cell color.
 * @csspart legend-marker-swatch - The chip of the `markerLabel` legend row: a neutral chip carrying
 * the same bottom bar a `marker: true` cell paints, in the same `--lr-sequence-strip-marker-color`.
 * @csspart legend-label - The text of a legend item (the category's `label`, or the localized
 * unnamed-category label).
 * @csspart empty - Visible localized "no items" text, rendered only while `items` is empty.
 * @csspart bucket-summary - Visible item-total/range-count disclosure, rendered only while the
 * strip is past its cell cap and therefore showing ranges rather than individual items.
 * @csspart limit - Localized notice when more than 10,000 items or in-use categories are supplied.
 * @csspart legend-limit - Visible rendered/total category count when the legend is bounded.
 * @cssprop [--lr-sequence-strip-height=var(--lr-size-1-5rem)] - Block size of the strip.
 * @cssprop [--lr-sequence-strip-marker-color=var(--lr-color-text)] - Color of the bottom marker on a `marker: true` cell, and of the marker legend row's bar.
 * @cssprop [--lr-sequence-strip-legend-swatch-size=var(--lr-size-0-625rem)] - Inline and block size of a legend swatch (category and marker rows alike).
 * @cssprop [--lr-sequence-strip-legend-marker-bg=var(--lr-color-surface-raised)] - Neutral chip background behind the marker legend row's bar; it stands in for "any cell", so it deliberately matches no category color.
 * @cssprop [--lr-sequence-strip-disabled-opacity=var(--lr-opacity-disabled)] - Opacity of a cell whose activated item sets `disabled`.
 * @cssprop [--lr-sequence-strip-selected-color=var(--lr-color-text)] - Colour of the persistent selection ring on a cell whose index is in `selectedIndex`.
 * @cssprop [--lr-sequence-strip-selected-focus-color=var(--lr-focus-ring-color)] - Colour of that same selection ring while the cell also has keyboard focus.
 * @csspart source-status - Complete-source loading and failure message.
 * @csspart source-retry - Retry the current source failure.
 * @csspart source-exact - Exact item inspection and activation control.
 * @status stable
 * @since 4.0.0
 */
export class LyraSequenceStrip extends LyraElement<LyraSequenceStripEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    loading: LYRA_DEFAULT_loading,
    retry: LYRA_DEFAULT_retry,
    sequenceStripBucketLabel: LYRA_DEFAULT_sequenceStripBucketLabel,
    sequenceStripBucketSummary: LYRA_DEFAULT_sequenceStripBucketSummary,
    sequenceStripCategoryCount: LYRA_DEFAULT_sequenceStripCategoryCount,
    sequenceStripCellKeyboardHelp: LYRA_DEFAULT_sequenceStripCellKeyboardHelp,
    sequenceStripEmpty: LYRA_DEFAULT_sequenceStripEmpty,
    sequenceStripItemCount: LYRA_DEFAULT_sequenceStripItemCount,
    sequenceStripRangeCount: LYRA_DEFAULT_sequenceStripRangeCount,
    sequenceStripSourceError: LYRA_DEFAULT_sequenceStripSourceError,
    sequenceStripSourceItemLabel: LYRA_DEFAULT_sequenceStripSourceItemLabel,
    sequenceStripSourceItemUnavailable: LYRA_DEFAULT_sequenceStripSourceItemUnavailable,
    sequenceStripSourceKeyboardHelp: LYRA_DEFAULT_sequenceStripSourceKeyboardHelp,
    sequenceStripSourceRangeDetails: LYRA_DEFAULT_sequenceStripSourceRangeDetails,
    sequenceStripUnnamedCategory: LYRA_DEFAULT_sequenceStripUnnamedCategory,
    treeLimit: LYRA_DEFAULT_treeLimit,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles];

  private _source: LyraSequenceSource<SequenceStripItem> | null = null;
  private sourceInputs?: readonly unknown[];
  private sourceEpoch = 0;
  private sourceMetadataFailed = false;
  private sourceSelection?: readonly unknown[];
  private sourceCursor?: number;
  private sourceFocusIntent = 0;
  /** The focused range (its first index) or exact button that a refresh removes, until the new summary is there. */
  private sourceFocus?: { readonly start?: number; readonly retained: () => boolean };
  private sequenceController?: SequenceStripSourceController;
  private sourceAnnouncements?: AnnouncementSinkController;
  private sourceStatusInitialized = false;
  private previousSourceStatus = '';

  private sourceModuleFailed = false;

  private loadSourceController(): Promise<typeof import('./sequence-strip-source-controller.js')> {
    return import('./sequence-strip-source-controller.js');
  }

  private retrySourceModule(): void {
    this.previousSourceStatus = '';
    this.sourceModuleFailed = false;
    this.requestUpdate('source');
  }

  protected override async scheduleUpdate(): Promise<unknown> {
    // One attempt per source, retry and connection: a repeated one would delay every later render.
    if (this.needsSequenceController) {
      try {
        const module = await this.loadSourceController();
        if (this.sourceMode && this.isConnected) {
          this.sequenceController = new module.SequenceStripSourceController(this, () => { this.requestUpdate('sourceVersion', null); }, () => this.effectiveLocale);
        }
      } catch {
        this.sourceModuleFailed = true;
      }
    }
    return super.scheduleUpdate();
  }

  private get sourceController(): SequenceStripSourceController {
    return this.sequenceController!;
  }

  /** Complete indexed sequence. Null or undefined restores items; invalid defined sources fail visibly.
   * Same-source assignment or a keyless requestUpdate refreshes the immutable provider revision. */
  @property({ attribute: false })
  get source(): LyraSequenceSource<SequenceStripItem> | null { return this._source; }
  set source(value: LyraSequenceSource<SequenceStripItem> | null) {
    const previous = this._source; this._source = value;
    if (value != null) {
      this.sourceAnnouncements ??= new AnnouncementSinkController(this);
      this.sourceAnnouncements.setExclusiveChannel('polite');
    } else {
      this.sourceAnnouncements?.setExclusiveChannel(undefined);
      this.sourceFocus = undefined;
    }
    this.invalidateSource(); this.requestUpdate('sourceVersion', null); this.requestUpdate('source', previous);
  }
  private get sourceMode(): boolean { return this.source != null; }
  private get needsSequenceController(): boolean { return this.sourceMode && !this.sequenceController && !this.sourceModuleFailed; }

  /** Values set before registration arrive during the first render, so what they need loads for a second one. */
  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    if (this.needsSequenceController) queueMicrotask(() => this.requestUpdate());
  }
  private invalidateSource(): void {
    this.sourceEpoch += 1;
    this.sourceFocusIntent += 1;
    this.sourceMetadataFailed = false;
    this.sourceModuleFailed = false;
    this.sourceInputs = undefined; this.sourceSelection = undefined; this.sourceCursor = undefined;
    this.sequenceController?.detach();
    this.hoverIndex = null; this.keyboardIndex = null;
    this.restoringOwnedFocus = false;
    this.pendingFocusTarget = undefined;
    this.pendingFocusContinuity = undefined;
    this.focusRestoreGeneration += 1;
  }
  override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
    if (args[0] === undefined && (this.sequenceController || this.sourceModuleFailed)) this.invalidateSource();
    super.requestUpdate(...args);
  }
  /** A source written while this one is read (from one of its accessors) runs one more pass: Lit
   *  schedules no further update for a write made during the current one. A source that is still
   *  replaced during that pass is reported as failed, never re-read without bound. */
  private syncSource(retry = true): void {
    if (!this.sourceMode || !this.isConnected) return;
    const source = this.source!;
    const epoch = this.sourceEpoch;
    if (this.sourceMetadataFailed && this.sourceInputs?.[0] === source && this.sourceInputs[1] === this.effectiveLocale) return;
    try {
      const revision = source.revision;
      if (source !== this.source || epoch !== this.sourceEpoch) return;
      const inputs = [source, revision, this.effectiveLocale];
      if (this.sourceInputs && inputs.every((value, index) => value === this.sourceInputs![index])) return;
      this.sourceInputs = inputs; this.sourceSelection = undefined; this.sourceFocusIntent++;
      this.sourceCursor = undefined; this.hoverIndex = null; this.keyboardIndex = null;
      const focused = shadowFocusTarget(this) as HTMLElement | null;
      if (focused?.matches('[part="cell"], [part="source-exact"]')) {
        const start = focused.dataset['rangeStart'];
        this.sourceFocus = { ...(start === undefined ? {} : { start: Number(start) }), retained: captureFocusContinuity(this) };
      }
      this.sourceController.configure(source);
    } catch {
      if (source === this.source && epoch === this.sourceEpoch) {
        this.sourceMetadataFailed = true; this.sourceInputs = [source, this.effectiveLocale]; this.sourceController.fail();
      }
    } finally {
      if (epoch !== this.sourceEpoch && this.sourceMode && this.isConnected) {
        if (retry) this.syncSource(false);
        else { this.sourceMetadataFailed = true; this.sourceInputs = [this.source, this.effectiveLocale]; this.sourceController.fail(); }
      }
    }
  }

  private restoreSourceFocus({ start, retained }: NonNullable<LyraSequenceStrip['sourceFocus']>): void {
    if (!retained()) return;
    let selector = '[part="source-exact"]';
    if (start !== undefined) {
      const ranges = this.sequenceController?.snapshot?.ranges ?? [];
      const owner = ranges.findIndex(range => start < range.endIndex);
      const index = nearestEnabledIndex(owner < 0 ? ranges.length - 1 : owner, ranges.length, at => !ranges[at]!.enabledCount);
      selector = `[part="cell"][data-index="${index}"]`;
    }
    const root = this.shadowRoot;
    (root?.querySelector<HTMLElement>(selector) ?? root?.querySelector<HTMLElement>('[part="base"]'))?.focus();
  }

  /** Inspect an exact source index or stable ID and focus its control. Does not change selection
   * or emit activation. Disabled items remain inspectable. Unavailable or revoked requests return false. */
  async revealSourceItem(target: number | string): Promise<boolean> {
    return this.inspectSourceItem(target, true, false);
  }
  private async inspectSourceItem(target: number | string, focus: boolean, activate: boolean): Promise<boolean> {
    if (!this.sourceMode || !this.isConnected) return false;
    if (!this.sequenceController) {
      const epoch = this.sourceEpoch;
      if (this.sourceModuleFailed) this.retrySourceModule();
      await this.updateComplete;
      if (!this.sequenceController || epoch !== this.sourceEpoch || !this.isConnected) return false;
    }
    // An explicit inspection supersedes selection writes already present in this turn.
    // A subsequent selection write still differs when the pending update runs.
    if (this.sourceController.snapshot) this.sourceSelection = [this.sourceController.snapshot, this.selectedIndex];
    const intent = ++this.sourceFocusIntent;
    const source = this.source;
    const epoch = this.sourceController.requests.epoch;
    const owner = this.ownerDocument;
    const focused = shadowFocusTarget(this);
    const outside = activeFocusFromHost(this);
    const current = () => this.isConnected && this.ownerDocument === owner && this.source === source
      && this.sourceFocusIntent === intent && this.sourceController.requests.epoch === epoch;
    if (typeof target === 'number' && Number.isSafeInteger(target) && target >= 0 && target < this.sourceController.length) this.sourceCursor = target;
    const record = await this.sourceController.resolve(target);
    if (!current() || !record) return false;
    this.sourceCursor = record.index;
    if (activate && !record.item.disabled) {
      this.emit('lr-item-activate', { index: record.index, id: record.item.id, item: record.item });
      if (!current()) return false;
    }
    if (focus) {
      await this.updateComplete;
      if (!current()) return false;
      const stillOwned = focused ? shadowFocusTarget(this) === focused : activeFocusFromHost(this) === outside;
      if (stillOwned) this.shadowRoot?.querySelector<HTMLElement>('[part="source-exact"]')?.focus();
    }
    return current();
  }

  private _items: readonly SequenceStripItem[] = [];
  private _categories: readonly SequenceStripCategory[] = [];
  private itemsSource?: unknown;
  private itemsCut = false;
  private categoriesSource?: unknown;
  private categoriesCut = false;
  /** Bumped by every write, a rebind of the current value included, so a write made from inside a record getter (a reentrant
   *  assignment) is not overwritten when the outer snapshot finishes. */
  private itemsWrite = 0;
  private categoriesWrite = 0;

  /** Frozen snapshot of at most the first 10,000 items. Empty/blank ids are omitted and duplicate
   * ids use the first entry. Each record field is read once; an assignment made from inside a
   * record accessor wins over the one still being read. Reassign to update. */
  @property({ attribute: false })
  get items(): readonly SequenceStripItem[] { return this._items; }
  set items(value: readonly SequenceStripItem[]) {
    const write = ++this.itemsWrite;
    if (value === this.itemsSource || value === this._items) return;
    const previous = this._items;
    const seen = new Set<string>();
    const next: SequenceStripItem[] = [];
    const length = sequenceLength(value);
    for (const entry of boundedEntries(value, length)) {
      const item = entry as SequenceStripItem | null | undefined;
      try {
        if (!item) continue;
        // Each field is read exactly once, so an accessor cannot pass a check and then change type.
        const { id, categoryId, marker, label, disabled } = item as { [K in keyof SequenceStripItem]: unknown };
        if (typeof id !== 'string' || id.trim().length === 0 || seen.has(id)) continue;
        seen.add(id);
        next.push(Object.freeze({
          id,
          categoryId: typeof categoryId === 'string' ? categoryId : '',
          ...(marker === undefined ? {} : { marker: Boolean(marker) }),
          ...(typeof label === 'string' ? { label } : {}),
          ...(disabled === undefined ? {} : { disabled: Boolean(disabled) }),
        }));
      } catch {
        // Retain later valid entries when an untyped record getter throws.
      }
      if (write !== this.itemsWrite) return;
    }
    if (write !== this.itemsWrite) return;
    this.itemsSource = value;
    this.itemsCut = length > MAX_SEQUENCE_COLLECTION_ENTRIES;
    this._items = Object.freeze(next);
    this.requestUpdate('items', previous);
  }

  /** Frozen snapshot of at most the first 10,000 categories. Empty/blank ids are omitted and
   * duplicate ids use the first entry. Each record field is read once; an assignment made from
   * inside a record accessor wins over the one still being read. Reassign to update. */
  @property({ attribute: false })
  get categories(): readonly SequenceStripCategory[] { return this._categories; }
  set categories(value: readonly SequenceStripCategory[]) {
    const write = ++this.categoriesWrite;
    if (value === this.categoriesSource || value === this._categories) return;
    const previous = this._categories;
    const seen = new Set<string>();
    const next: SequenceStripCategory[] = [];
    const length = sequenceLength(value);
    for (const entry of boundedEntries(value, length)) {
      const category = entry as SequenceStripCategory | null | undefined;
      try {
        if (!category) continue;
        // Each field is read exactly once, so an accessor cannot pass a check and then change type.
        const { id, color, label } = category as { [K in keyof SequenceStripCategory]: unknown };
        if (typeof id !== 'string' || id.trim().length === 0 || seen.has(id)) continue;
        seen.add(id);
        next.push(Object.freeze({
          id,
          color: typeof color === 'string' ? color : '',
          ...(typeof label === 'string' ? { label } : {}),
        }));
      } catch {
        // Retain later valid entries when an untyped record getter throws.
      }
      if (write !== this.categoriesWrite) return;
    }
    if (write !== this.categoriesWrite) return;
    this.categoriesSource = value;
    this.categoriesCut = length > MAX_SEQUENCE_COLLECTION_ENTRIES;
    this._categories = Object.freeze(next);
    this.requestUpdate('categories', previous);
  }
  /**
   * Accessible name for the strip's list. A host `aria-label` wins over it. Unset or blank keeps the
   * generated category summary as the list's name.
   */
  @property({ converter: optionalStringConverter }) label?: string;

  /** The host `aria-label` attribute, observed so a change re-renders the list's name. */
  @property({ attribute: 'aria-label' }) private hostAccessibleLabel: string | null = null;

  /** The list's accessible name: host `aria-label` (an explicit empty one included, a blank one
   *  ignored), then `label`, then the generated summary. */
  private listName(summary: string): string {
    return (this.hostAccessibleLabel === null ? null : hostAriaLabel(this)) ?? normalizeLabel(this.label) ?? summary;
  }

  /**
   * Index of the currently selected item, or `-1` (the default) for none — the controlled selection
   * this strip's natural companion, `lr-sequence-playback`, scrubs through. Mirrors the shape
   * `lr-lite-chart`'s `selectedIndices` and `lr-heatmap`'s `selectedCell` already establish.
   *
   * Controlled, not self-managing: activating a cell emits `lr-item-activate` and does **not**
   * move the selection on its own, so the consumer stays the single source of truth and the
   * component cannot drift from a playback index it does not own. Before focus enters, a valid
   * selection anchors the strip's sole keyboard entry stop; keyboard roving remains authoritative
   * after focus. Past the 200-cell cap it is the whole range containing the index that reads as
   * selected, since that range is the only thing the strip draws for it. An out-of-range or
   * non-integer value selects nothing rather than throwing.
   */
  // numeric-guard-exempt: selectedCellIndex() below rejects anything that is not an in-range
  // integer before cellIndexForItem() reaches the bucket division, so a non-finite or fractional
  // write selects nothing rather than reaching layout, Intl, canvas or timer math.
  @property({ converter: blankNumberConverter(-1), attribute: 'selected-index' }) selectedIndex = -1;

  /** Index of the cell that owns `index`, an in-range item index (the caller checks it). Below the
   *  cell cap this is the identity mapping; past it, the bucket whose range contains the item. */
  private cellIndexForItem(index: number): number {
    const total = this.items.length;
    const cellCount = Math.min(total, MAX_RENDERED_CELLS);
    if (cellCount === total) return index;
    return Math.min(cellCount - 1, Math.floor((index * cellCount) / total));
  }

  /** The cell carrying the controlled selection, or `null` when `selectedIndex` is not an in-range
   *  integer. Past the cell cap the selected item's whole RANGE reads as selected, since that range
   *  is the only thing the strip still draws for it. */
  private selectedCellIndex(): number | null {
    if (
      !Number.isInteger(this.selectedIndex) ||
      this.selectedIndex < 0 ||
      this.selectedIndex >= this.items.length
    ) {
      return null;
    }
    return this.cellIndexForItem(this.selectedIndex);
  }

  /**
   * Emits `lr-item-activate` for `index`.
   *
   * Not cancelable: nothing in this component branches on `defaultPrevented`, and the library's
   * contract reserves cancelable events for real veto points.
   */
  private activateItem(index: number): void {
    const item = this.items[index];
    if (!item || item.disabled) return;
    this.emit('lr-item-activate', { index, id: item.id, item });
  }

  /** A cell's disabled state follows the item it activates: the first item in its range. */
  private cellDisabled(cell: SequenceStripCell): boolean {
    // Every caller passes a cell of this.cells(), which always projects the current items.
    return this.items[cell.start]!.disabled === true;
  }

  /** Returns the nearest enabled cell, preferring forward then backward; `-1` means none exists. */
  private nearestEnabledCellIndex(cells: readonly SequenceStripCell[], index: number): number {
    return nearestEnabledIndex(index, cells.length, (at) => this.cellDisabled(cells[at]!));
  }

  /** Renders a static `[part="legend"]` key of every `categories` entry below the strip, so the
   *  color-to-category mapping is readable without hovering each cell. Deliberately
   *  non-interactive: unlike `<lr-graph-legend>` this toggles nothing and emits nothing — the
   *  strip is a presentational aggregate, and the key describes the scheme, not the current data
   *  (a category with no matching item still gets a row). */
  @property({ type: Boolean, reflect: true, attribute: 'with-legend' }) withLegend = false;

  /** Names what a cell's `marker` means (e.g. `"Subagent"`). Set it to key the marker in the legend
   *  — with `withLegend` on it adds one trailing `[part="legend-item"]` whose swatch reproduces the
   *  cell's own marker treatment — and to have the marker counted in the auto-generated summary,
   *  which is otherwise per-category only. Unset (the default) nothing changes: no extra legend row
   *  and no extra summary clause. */
  @property({ attribute: 'marker-label', converter: optionalStringConverter }) markerLabel?: string;

  /** The CELL index currently under the pointer (`null` when not hovering any cell). */
  @state() private hoverIndex: number | null = null;
  /** The roving keyboard-focus CELL index (`null` while focus is outside the strip). */
  @state() private keyboardIndex: number | null = null;
  @state() private keyboardTooltip = false;
  /** Identity-keyed projection cache. Hover and focus re-render on every pointer move, so the
   *  O(items) bucket pass must not run again while the same frozen `items` snapshot is installed. */
  private cellCacheSource: readonly SequenceStripItem[] | undefined;
  private cellCache: readonly SequenceStripCell[] = [];
  private pendingFocusTarget: number | 'base' | undefined;
  /** Whether focus still starts where it was when the refresh queued its restore. */
  private pendingFocusContinuity?: () => boolean;
  private restoringOwnedFocus = false;
  private focusRestoreGeneration = 0;

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (this.sourceMode) {
      if (!this.sequenceController) return;
      this.syncSource();
      const snapshot = this.sourceController.snapshot;
      const selection = [snapshot, this.selectedIndex];
      if (snapshot && (!this.sourceSelection || selection.some((value, index) => value !== this.sourceSelection![index]))) {
        this.sourceSelection = selection;
        // Selecting the item already inspected (an activation listener writing the index it was
        // given) keeps that settled record: no second fetch and no loading state. A pending
        // inspection has no settled record yet, so a different request still supersedes it.
        if (this.sourceController.exact?.index === this.selectedIndex && !this.sourceController.exactPending) return;
        if (Number.isSafeInteger(this.selectedIndex) && this.selectedIndex >= 0 && this.selectedIndex < this.sourceController.length) {
          void this.inspectSourceItem(this.selectedIndex, false, false);
        }
      }
      return;
    }
    if (changed.has('items')) {
      this.focusRestoreGeneration++;
      this.hoverIndex = null;
      const focusedCell = shadowFocusTarget(this) as HTMLElement | null;
      const focusedCellIndex = Number(focusedCell?.dataset?.['index']);
      if (!Number.isInteger(focusedCellIndex) || focusedCellIndex < 0) {
        this.keyboardIndex = null;
        return;
      }
      // The focused cell already carries the id of the item it stands for, so retention reads it
      // straight off the DOM rather than indexing the previous array by the focused position --
      // past the cell cap that position is a RANGE index, and indexing `items` with it would
      // retain an unrelated item (or none) every time.
      const focusedId = focusedCell?.dataset?.['itemId'];
      const retainedItemIndex =
        focusedId === undefined || focusedId === ''
          ? -1
          : this.items.findIndex((item) => item.id === focusedId);
      const cells = this.cells();
      const nextIndex = retainedItemIndex >= 0
        ? this.cellIndexForItem(retainedItemIndex)
        : cells.length
          ? Math.min(focusedCellIndex, cells.length - 1)
          : -1;
      const reachableIndex = nextIndex >= 0 ? this.nearestEnabledCellIndex(cells, nextIndex) : -1;
      this.keyboardIndex = reachableIndex >= 0 ? reachableIndex : null;
      this.pendingFocusTarget = reachableIndex >= 0 ? reachableIndex : 'base';
      this.pendingFocusContinuity = captureFocusContinuity(this);
      this.restoringOwnedFocus = true;
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.syncTooltip();
    if (this.sourceMode) {
      const controller = this.sequenceController;
      if (!controller && !this.sourceModuleFailed) return;
      const status = controller?.pending ? this.localize('loading') : !controller || controller.error ? this.localize('sequenceStripSourceError')
        : controller.exactUnavailable ? this.localize('sequenceStripSourceItemUnavailable') : '';
      // A failed module is known only after its fetch, so even the first render reports news.
      if ((this.sourceStatusInitialized || !controller) && status && status !== this.previousSourceStatus) this.sourceAnnouncements?.announcePolite(status);
      this.sourceStatusInitialized = true; this.previousSourceStatus = status;
      const focus = this.sourceFocus;
      if (focus && (controller?.snapshot || controller?.error)) {
        this.sourceFocus = undefined;
        this.scheduleAfterUpdate(() => this.restoreSourceFocus(focus), 'sequence-strip-source-focus');
      }
      return;
    }
    const pending = this.pendingFocusTarget;
    const retainsFocus = this.pendingFocusContinuity;
    if (pending === undefined) return;
    this.pendingFocusTarget = undefined;
    this.pendingFocusContinuity = undefined;
    const generation = this.focusRestoreGeneration;
    this.scheduleAfterUpdate(() => {
      try {
        // Focus moved elsewhere on purpose (by the page or the user) since the refresh began.
        if (generation !== this.focusRestoreGeneration || !this.isConnected || retainsFocus?.() === false) return;
        if (pending === 'base') {
          this.shadowRoot?.querySelector<HTMLElement>('[part="base"]')?.focus();
          return;
        }
        this.shadowRoot?.querySelector<HTMLElement>(`[part="cell"][data-index="${pending}"]`)?.focus();
      } finally {
        this.restoringOwnedFocus = false;
      }
    }, 'sequence-strip-focus');
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.sourceMode) this.retrySourceModule();
  }
  override adoptedCallback(): void {
    super.adoptedCallback();
    this.sequenceController?.requests.adopted(); this.sourceAnnouncements?.adopted();
    this.invalidateSource(); this.requestUpdate('source');
  }
  private tooltipOverlay?: OverlayHandle;

  constructor() {
    super();
    new AllocationObserverController(this, { onInlineSize: () => this.placeTooltip() });
  }

  override disconnectedCallback(): void {
    this.closeTooltip();
    this.invalidateSource(); this.sourceStatusInitialized = false; this.previousSourceStatus = '';
    this.sourceFocus = undefined;

    this.focusRestoreGeneration++;
    this.pendingFocusTarget = undefined;
    this.pendingFocusContinuity = undefined;
    this.restoringOwnedFocus = false;
    this.hoverIndex = null;
    this.keyboardIndex = null;
    super.disconnectedCallback();
  }

  /** The current cell projection, rebuilt only when a new `items` snapshot is installed. */
  private cells(): readonly SequenceStripCell[] {
    const items = this._items;
    if (this.cellCacheSource === items) return this.cellCache;
    this.cellCacheSource = items;
    this.cellCache = Object.freeze(buildSequenceStripCells(items));
    return this.cellCache;
  }

  private viewKey: readonly unknown[] = [];
  private view?: { labels: readonly string[]; colors: readonly string[]; summary: string; overview: string | undefined };

  /** Cell names, cell colours and the generated summary, rebuilt only when one of their inputs changes. */
  private cellView(cells: readonly SequenceStripCell[]): NonNullable<LyraSequenceStrip['view']> {
    const locale = this.effectiveLocale;
    const messageLocale = this.renderMessageLocale;
    const key = [cells, this._categories, this.markerLabel, locale, messageLocale, this.strings, lyraLocaleCatalogVersion(messageLocale)];
    if (!this.view || key.some((part, index) => part !== this.viewKey[index])) {
      const categories = this.categoryMap();
      const number = getPlainNumberFormat(locale);
      this.viewKey = key;
      const overview = this.bucketSummary();
      this.view = {
        labels: cells.map((cell) => this.cellLabel(cell, categories, number)),
        colors: cells.map((cell) => this.categoryColor(cell.categoryId, categories)),
        summary: this.autoSummary(overview),
        overview,
      };
    }
    return this.view;
  }

  private categoryMemo?: { source: readonly SequenceStripCategory[]; map: ReadonlyMap<string, SequenceStripCategory> };
  private categoryMap(): ReadonlyMap<string, SequenceStripCategory> {
    if (this.categoryMemo?.source !== this.categories) this.categoryMemo = { source: this.categories, map: new Map(this.categories.map(category => [category.id, category])) };
    return this.categoryMemo.map;
  }

  private categoryColor(categoryId: string, categories: ReadonlyMap<string, SequenceStripCategory>): string {
    return sanitizeCssColor(categories.get(categoryId)?.color) ?? 'transparent';
  }

  private categoryLabel(
    categoryId: string,
    categories: ReadonlyMap<string, SequenceStripCategory>,
  ): string {
    const label = categories.get(categoryId)?.label;
    return label !== undefined && label.trim().length > 0
      ? label
      : this.localize('sequenceStripUnnamedCategory');
  }

  private autoSummary(overview: string | undefined): string {
    const counts = new Map<string, number>();
    const categories = this.categoryMap();
    let markerCount = 0;
    for (const item of this.items) {
      counts.set(item.categoryId, (counts.get(item.categoryId) ?? 0) + 1);
      if (item.marker) markerCount++;
    }
    if (counts.size === 0) return this.localize('sequenceStripEmpty');
    const locale = this.effectiveLocale;
    const number = getPlainNumberFormat(locale);
    const clauses = [...counts.entries()].map(([categoryId, count]) => {
      const label = this.categoryLabel(categoryId, categories);
      return this.localize('sequenceStripCategoryCount', undefined, {
        label,
        count: number.format(count),
        pluralCount: count,
      });
    });
    // The marker is a second, independent axis, so it gets its own trailing clause rather than
    // folding into any category's count -- and only once `markerLabel` names it, since the summary
    // has no other word for it. Counted like a category: only a non-zero count is announced (a
    // zero-count category is likewise absent from the summary while still keying the legend), and
    // the same '{label}: {count}' string is reused so it translates through one key.
    const markerLabel = normalizeLabel(this.markerLabel);
    if (markerLabel !== undefined && markerCount > 0) {
      clauses.push(this.localize('sequenceStripCategoryCount', undefined, {
        label: markerLabel,
        count: number.format(markerCount),
        pluralCount: markerCount,
      }));
    }
    // Past the cell cap the list itself only exposes 200 positions for a far longer sequence, so
    // the label is the only place a screen-reader user can learn that each position is a range.
    // It is a clause of the same summary rather than a second live region: `[part="bucket-summary"]`
    // repeats it visually and is `aria-hidden` for exactly that reason.
    if (overview !== undefined) clauses.push(overview);
    return getPlainListFormat(locale, { style: 'long', type: 'unit' }).format(clauses);
  }

  /** The localized "N items in M ranges" disclosure, or `undefined` while every item has its own
   *  cell and there is nothing to disclose. */
  private bucketSummary(): string | undefined {
    const cells = this.cells();
    if (cells.length === 0 || cells.length >= this.items.length) return undefined;
    const number = getPlainNumberFormat(this.effectiveLocale);
    return this.bucketSummaryText(number, this.items.length, cells.length);
  }

  /** "N items in M ranges", each count inflecting its own noun. */
  private bucketSummaryText(number: Intl.NumberFormat, items: number, ranges: number): string {
    return this.localize('sequenceStripBucketSummary', undefined, {
      items: this.localize('sequenceStripItemCount', undefined, { count: number.format(items), pluralCount: items }),
      ranges: this.localize('sequenceStripRangeCount', undefined, { count: number.format(ranges), pluralCount: ranges }),
    });
  }

  /** A cell's accessible name and tooltip text: the item's own label for a one-item cell, and a
   *  "dominant category, items X to Y" range name once the cell stands for several. */
  private cellLabel(cell: SequenceStripCell, categories: ReadonlyMap<string, SequenceStripCategory>, number: Intl.NumberFormat): string {
    // Callers pass cells of this.cells(), which always projects the current items.
    if (cell.end <= cell.start) return this.itemLabel(this.items[cell.start]!, categories);
    return this.localize('sequenceStripBucketLabel', undefined, {
      label: this.categoryLabel(cell.categoryId, categories),
      start: number.format(cell.start + 1),
      end: number.format(cell.end + 1),
      pluralCount: cell.end - cell.start + 1,
    });
  }

  private itemLabel(item: SequenceStripItem, categories = this.categoryMap()): string {
    if (item.label !== undefined && item.label.trim().length > 0) return item.label;
    return this.categoryLabel(item.categoryId, categories);
  }

  /** Hover detail follows a mouse or pen; a touch contact gets the focus and activation paths. */
  private onCellEnter(index: number, event: PointerEvent): void {
    if (event.pointerType === 'touch') return;
    this.hoverIndex = index;
  }

  /** Only the hovered cell's own leave clears the hover detail. */
  private onCellLeave(index: number): void {
    if (this.hoverIndex === index) this.hoverIndex = null;
  }

  private onCellFocus(index: number, event: FocusEvent): void {
    if (this.restoringOwnedFocus) return;
    this.keyboardIndex = index;
    this.keyboardTooltip = isKeyboardFocusEvent(event);
  }

  private onStripFocusOut(e: FocusEvent): void {
    if (this.restoringOwnedFocus) return;
    const next = e.relatedTarget;
    if (!isElementNode(next) || !this.renderRoot.contains(next) || next.getAttribute('part') !== 'cell') this.keyboardIndex = null;
  }

  private tooltip(): HTMLElement | null {
    return this.renderRoot.querySelector('[part="tooltip"]:not([hidden])');
  }

  private closeTooltip(): void {
    this.tooltipOverlay?.deactivate({ restoreFocus: false });
    this.tooltipOverlay = undefined;
    this.hoverIndex = null;
    this.keyboardTooltip = false;
  }

  private syncTooltip(): void {
    const tip = this.tooltip();
    if (!tip) {
      this.tooltipOverlay?.deactivate({ restoreFocus: false });
      this.tooltipOverlay = undefined;
      return;
    }
    this.placeTooltip(tip);
    this.tooltipOverlay ??= activateNonmodalOverlay({
      host: this,
      panel: () => this.tooltip(),
      onEscape: () => this.closeTooltip(),
    });
  }

  private placeTooltip(tip = this.tooltip()): void {
    if (!tip) return;
    const base = tip.parentElement;
    const cell = base?.querySelector<HTMLElement>(`[part="cell"][data-index="${tip.dataset['anchorIndex']}"]`);
    if (!base || !cell) return;
    const width = base.clientWidth;
    const center = cell.offsetLeft + cell.offsetWidth / 2;
    const start = this.effectiveDirection === 'rtl' ? width - center : center;
    const half = tip.offsetWidth / 2;
    const minCenter = Math.min(half, width / 2);
    const maxCenter = Math.max(minCenter, width - half);
    tip.style.insetInlineStart = `${Math.max(minCenter, Math.min(maxCenter, start))}px`;
  }

  private onCellKeyDown(e: KeyboardEvent, index: number, cell: SequenceStripCell): void {
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
      if (shouldIgnoreActivationKey(e)) return;
      e.preventDefault();
      this.activateItem(cell.start);
      return;
    }
    const cells = this.cells();
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key) || cells.length === 0) return;
    if (shouldIgnoreNavigationKey(e)) return;
    e.preventDefault();
    const moved = resolveListMove(e, {
      count: cells.length,
      current: index,
      orientation: 'horizontal',
      direction: this.effectiveDirection,
      wrap: false,
      isAvailable: (cellIndex) => !this.cellDisabled(cells[cellIndex]!),
    });
    const next = moved ?? (e.key === 'Home' || e.key === 'End' ? -1 : index);
    if (next < 0) return;
    const items = this.items;
    const targetStart = cells[next]?.start;
    const targetId = targetStart === undefined ? undefined : items[targetStart]?.id;
    if (targetId === undefined) return;
    const generation = this.focusRestoreGeneration;
    const retainsFocus = captureFocusContinuity(this);
    this.keyboardIndex = next;
    this.keyboardTooltip = true;
    void this.updateComplete.then(() => {
      if (
        generation !== this.focusRestoreGeneration ||
        !retainsFocus() ||
        this.items !== items
      ) {
        return;
      }
      const target = this.shadowRoot?.querySelector<HTMLElement>(`[part="cell"][data-index="${next}"]`);
      if (target?.dataset['itemId'] === targetId) target.focus();
    });
  }

  /** The legend repeats, in visible form, the category names already exposed by the named
   *  `role="list"` summary and its individually named `role="listitem"` cells. Exposing the key to
   *  assistive technology as well would read the same scheme twice, so the whole subtree is
   *  `aria-hidden` — it is a decorative duplicate rendered outside the list, and hiding it removes
   *  nothing from the inspectable sequence. */
  private renderLegend(): TemplateResult | typeof nothing {
    const renderedCategories = this.categories.slice(0, MAX_RENDERED_CATEGORIES);
    const categoryMap = this.categoryMap();
    const number = getPlainNumberFormat(this.effectiveLocale);
    const markerLabel = normalizeLabel(this.markerLabel);
    if (renderedCategories.length === 0 && markerLabel === undefined) return nothing;
    return html`
      <div part="legend" aria-hidden="true">
        ${renderedCategories.map(
          (category) => html`
            <span part="legend-item">
              <span
                part="legend-swatch"
                style=${styleMap({ backgroundColor: sanitizeCssColor(category.color) ?? 'transparent' })}
              ></span>
              <span part="legend-label">${this.categoryLabel(category.id, categoryMap)}</span>
            </span>
          `,
        )}
        ${markerLabel !== undefined
          ? html`
              <span part="legend-item">
                <span part="legend-marker-swatch"></span>
                <span part="legend-label">${markerLabel}</span>
              </span>
            `
          : nothing}
        ${this.categories.length > renderedCategories.length
          ? html`<span part="legend-limit">${number.format(renderedCategories.length)} / ${number.format(this.categories.length)}</span>`
          : nothing}
      </div>
    `;
  }

  private sourceCategory(range: LyraSequenceRangeSummary, rank: ReadonlyMap<string, number>): string {
    let winner = ''; let maximum = -1;
    for (const [id, count] of Object.entries(range.categoryCounts)) {
      const position = rank.get(id) ?? Number.MAX_SAFE_INTEGER;
      const previous = rank.get(winner) ?? Number.MAX_SAFE_INTEGER;
      if (count > maximum || (count === maximum && (position < previous || (position === previous && id < winner)))) { winner = id; maximum = count; }
    }
    return winner;
  }
  private sourceExactKey(event: KeyboardEvent): void {
    const current = this.sourceController.exact;
    const length = this.sourceController.length;
    if (shouldIgnoreNavigationKey(event)) return;
    let next: number;
    if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = length - 1;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      const forward = (event.key === 'ArrowRight') !== (this.effectiveDirection === 'rtl');
      next = Math.max(0, Math.min(length - 1, (current?.index ?? this.sourceCursor ?? 0) + (forward ? 1 : -1)));
    } else return;
    event.preventDefault(); void this.inspectSourceItem(next, true, false);
  }
  private renderSource(): TemplateResult {
    if (!this.sequenceController && !this.sourceModuleFailed) return html`<div part="source-status" aria-busy="true">${this.localize('loading')}</div>`;
    if (!this.sequenceController) return html`<div part="source-status" aria-busy="false">${this.localize('sequenceStripSourceError')}</div>
      <button part="source-retry" type="button" @click=${() => { this.retrySourceModule(); }}>${this.localize('retry')}</button>`;
    const controller = this.sourceController;
    const snapshot = controller.snapshot;
    const source = this.source;
    const epoch = controller.requests.epoch;
    const owner = this.ownerDocument;
    const current = () => this.isConnected && this.ownerDocument === owner && this.source === source && controller.requests.epoch === epoch && controller.snapshot === snapshot;
    const categories = this.categoryMap();
    const number = getPlainNumberFormat(this.effectiveLocale);
    const ranges = snapshot?.ranges ?? [];
    const categoryRanks = new Map(this.categories.map((category, index) => [category.id, index]));
    const clauses = snapshot ? [...snapshot.counts].map(([id, count]) => this.localize('sequenceStripCategoryCount', undefined, {
      label: this.categoryLabel(id, categories), count: number.format(count), pluralCount: count,
    })) : [];
    const markerLabel = normalizeLabel(this.markerLabel);
    if (snapshot && markerLabel !== undefined && snapshot.markerCount) clauses.push(this.localize('sequenceStripCategoryCount', undefined, {
      label: markerLabel, count: number.format(snapshot.markerCount), pluralCount: snapshot.markerCount,
    }));
    const overview = snapshot && controller.length ? this.bucketSummaryText(number, controller.length, ranges.length) : undefined;
    if (overview) clauses.push(overview);
    const summary = snapshot ? clauses.length ? getPlainListFormat(this.effectiveLocale, { style: 'long', type: 'unit' }).format(clauses) : this.localize('sequenceStripEmpty') : this.localize(controller.error ? 'sequenceStripSourceError' : 'loading');
    const exact = controller.exact;
    const unavailableLabel = this.localize(controller.exactPending ? 'loading' : 'sequenceStripSourceItemUnavailable');
    const inspectedIndex = exact?.index ?? this.sourceCursor;
    const exactLabel = inspectedIndex !== undefined ? this.localize('sequenceStripSourceItemLabel', undefined, {
      label: exact ? this.itemLabel(exact.item, categories) : unavailableLabel, index: number.format(inspectedIndex + 1), total: number.format(controller.length),
    }) : unavailableLabel;
    const active = this.hoverIndex ?? (this.keyboardTooltip ? this.keyboardIndex : null);
    const selected = ranges.findIndex(range => Number.isSafeInteger(this.selectedIndex) && this.selectedIndex >= range.startIndex && this.selectedIndex < range.endIndex);
    const requestedEntry = this.keyboardIndex ?? (selected >= 0 ? selected : 0);
    // The same resting-stop rule as the items path: the nearest enabled range, forward first; the
    // clamped request only when every range is disabled, so one range always stays tabbable.
    const enabledEntry = nearestEnabledIndex(requestedEntry, ranges.length, (index) => !ranges[index]!.enabledCount);
    const entry = enabledEntry >= 0 ? enabledEntry : clampIndex(requestedEntry, ranges.length);
    return html`
      ${!snapshot ? html`<div part="source-status" aria-busy=${controller.pending ? 'true' : 'false'}>${summary}</div>
        ${controller.error ? html`<button part="source-retry" type="button" @click=${() => { if (current()) { this.invalidateSource(); this.requestUpdate('source'); } }}>${this.localize('retry')}</button>` : nothing}` : nothing}
      <div part="base" role="list" aria-label=${this.listName(summary)} tabindex=${ranges.length ? '-1' : '0'} @focusout=${this.onStripFocusOut} ?data-dense=${ranges.length >= MAX_RENDERED_CELLS}>
        ${ranges.map((range, index) => {
          const category = this.sourceCategory(range, categoryRanks);
          const label = this.localize('sequenceStripSourceRangeDetails', undefined, {
            label: this.categoryLabel(category, categories), start: number.format(range.startIndex + 1), end: number.format(range.endIndex),
            enabled: number.format(range.enabledCount), total: number.format(range.endIndex - range.startIndex), markers: number.format(range.markerCount),
          });
          const activate = () => { if (current() && range.enabledCount) void this.inspectSourceItem(range.startIndex, false, true); };
          return html`<span part="cell" role="listitem" data-index=${index} data-range-start=${range.startIndex} data-range-end=${range.endIndex - 1}
            aria-posinset=${index + 1} aria-setsize=${ranges.length} aria-label=${label} aria-disabled=${range.enabledCount ? 'false' : 'true'}
            aria-describedby=${range.enabledCount ? 'sequence-strip-help' : nothing}
            aria-current=${selected === index ? 'true' : 'false'} ?data-selected=${selected === index} tabindex=${entry === index ? '0' : '-1'}
            style=${styleMap({ backgroundColor: this.categoryColor(category, categories), flexGrow: String((range.endIndex - range.startIndex) / controller.length) })}
            @click=${activate} @pointerenter=${(event: PointerEvent) => { if (current()) this.onCellEnter(index, event); }} @pointerleave=${() => { if (current()) this.onCellLeave(index); }}
            @focus=${(event: FocusEvent) => { if (current()) this.onCellFocus(index, event); }}
            @keydown=${(event: KeyboardEvent) => {
              if (!current()) return;
              if (event.key === 'Enter' || event.key === ' ' || event.key === 'Spacebar') {
                if (shouldIgnoreActivationKey(event)) return;
                event.preventDefault(); activate(); return;
              }
              if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key) || shouldIgnoreNavigationKey(event)) return;
              // Claimed even at either end, so a boundary arrow never scrolls the page instead.
              event.preventDefault();
              const next = resolveListMove(event, { count: ranges.length, current: index, orientation: 'horizontal', direction: this.effectiveDirection, wrap: false, isAvailable: target => ranges[target]!.enabledCount > 0 });
              if (next !== null) {
                this.keyboardIndex = next; this.keyboardTooltip = true;
                const retainsFocus = captureFocusContinuity(this);
                void this.updateComplete.then(() => {
                  if (current() && retainsFocus()) this.shadowRoot?.querySelector<HTMLElement>(`[part="cell"][data-index="${next}"]`)?.focus();
                });
              }
            }}>${range.markerCount ? html`<span part="marker"></span>` : nothing}
            </span>
            ${active === index ? html`<div part="tooltip" aria-hidden="true" data-anchor-index=${index}>${label}</div>` : nothing}`;
        })}
      </div>
      <span id="sequence-strip-help" hidden>${this.localize('sequenceStripCellKeyboardHelp')}</span>
      ${snapshot && !controller.length ? html`<span part="empty" aria-hidden="true">${this.localize('sequenceStripEmpty')}</span>` : nothing}
      ${overview ? html`<div part="bucket-summary" aria-hidden="true">${overview}</div>` : nothing}
      ${snapshot && controller.length ? html`<button part="source-exact" type="button" aria-disabled=${!exact || exact.item.disabled ? 'true' : 'false'}
        title=${this.localize('sequenceStripSourceKeyboardHelp')} aria-describedby="sequence-strip-source-help" aria-busy=${controller.exactPending ? 'true' : 'false'} @keydown=${(event: KeyboardEvent) => { if (current() && controller.exact === exact) this.sourceExactKey(event); }}
        @click=${() => { if (current() && exact && controller.exact === exact && !exact.item.disabled) this.emit('lr-item-activate', { index: exact.index, id: exact.item.id, item: exact.item }); }}>${exactLabel}</button>
        <span id="sequence-strip-source-help" class="source-help" aria-hidden="true">${this.localize('sequenceStripSourceKeyboardHelp')}</span>` : nothing}
      ${renderItemLimit(this, this.categoryLimit(!!snapshot && controller.length > 0))}
      ${this.withLegend ? this.renderLegend() : nothing}
    `;
  }

  /** How many categories a cut list kept, while cells or the legend use them. */
  private categoryLimit(hasCells: boolean): number | undefined {
    return this.categoriesCut && (hasCells || this.withLegend) ? this._categories.length || MAX_SEQUENCE_COLLECTION_ENTRIES : undefined;
  }

  /** The legend re-renders only when one of its inputs changes. */
  private renderGuardedLegend(): unknown {
    const messageLocale = this.renderMessageLocale;
    return guard([this.categories, this.markerLabel, this.effectiveLocale, messageLocale, this.strings, lyraLocaleCatalogVersion(messageLocale)], () => this.renderLegend());
  }

  override render(): TemplateResult {
    if (this.sourceMode) return this.renderSource();
    const items = this.items;
    const current = (): boolean => this.isConnected && !this.sourceMode && this.items === items;
    const cells = this.cells();
    const view = this.cellView(cells);
    const ariaLabel = this.listName(view.summary);
    const activeIndex = this.hoverIndex ?? (this.keyboardTooltip ? this.keyboardIndex : null);
    const active = activeIndex !== null ? cells[activeIndex] : undefined;
    const selectedCell = this.selectedCellIndex();
    const requestedTabStop = this.keyboardIndex ?? selectedCell ?? 0;
    // Degrades off a disabled cell to the nearest enabled one, so the resting `tabindex="0"` stop
    // is never one a keyboard user cannot reach; falls back to the raw request only when every
    // cell is disabled, the one case with no reachable stop to degrade to.
    const nearestEnabledTabStop = this.nearestEnabledCellIndex(cells, requestedTabStop);
    const tabStop = nearestEnabledTabStop >= 0 ? nearestEnabledTabStop : requestedTabStop;
    const tooltipIndex = activeIndex ?? tabStop;
    const overview = view.overview;
    return html`
      <div
        part="base"
        role="list"
        aria-label=${ariaLabel}
        tabindex="-1"
        ?data-dense=${cells.length >= MAX_RENDERED_CELLS}
        @focusout=${this.onStripFocusOut}
      >
        ${cells.map(
          (cell, index) => html`
            <span
              part="cell"
              data-item-id=${this.items[cell.start]!.id}
              data-index=${index}
              data-range-start=${cell.start}
              data-range-end=${cell.end}
              role="listitem"
              aria-label=${view.labels[index]}
              aria-posinset=${index + 1}
              aria-setsize=${cells.length}
              aria-disabled=${this.cellDisabled(cell) ? 'true' : nothing}
              aria-describedby=${this.cellDisabled(cell) ? nothing : 'sequence-strip-help'}
              tabindex=${index === tabStop ? '0' : '-1'}
              style=${styleMap({ backgroundColor: view.colors[index] })}
              @pointerenter=${(event: PointerEvent) => this.onCellEnter(index, event)}
              @pointerleave=${() => this.onCellLeave(index)}
              @focus=${(e: FocusEvent) => this.onCellFocus(index, e)}
              @keydown=${(e: KeyboardEvent) => { if (current()) this.onCellKeyDown(e, index, cell); }}
              @click=${() => { if (current()) this.activateItem(cell.start); }}
              aria-current=${selectedCell === index ? 'true' : 'false'}
              ?data-selected=${selectedCell === index}
            >
              ${cell.marker ? html`<span part="marker"></span>` : nothing}
            </span>
          `,
        )}
        <div part="tooltip" aria-hidden="true" data-anchor-index=${tooltipIndex} ?hidden=${!active}>${active ? view.labels[tooltipIndex] : ''}</div>
      </div>
      <span id="sequence-strip-help" hidden>${this.localize('sequenceStripCellKeyboardHelp')}</span>
      ${cells.length === 0
        ? html`<span part="empty" aria-hidden="true">${this.localize('sequenceStripEmpty')}</span>`
        : nothing}
      ${overview === undefined
        ? nothing
        : html`<div part="bucket-summary" aria-hidden="true">${overview}</div>`}
      ${renderItemLimit(this, this.itemsCut ? this._items.length || MAX_SEQUENCE_COLLECTION_ENTRIES : undefined, this.categoryLimit(cells.length > 0))}
      ${this.withLegend ? this.renderGuardedLegend() : nothing}
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-sequence-strip': LyraSequenceStrip;
  }
}
