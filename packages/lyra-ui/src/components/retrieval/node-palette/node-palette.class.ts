import { shouldIgnoreNavigationKey } from '../../../internal/list-navigation.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { property, state } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { nextId, srOnly } from '../../../internal/a11y.js';
import {
  Announcer,
  AnnouncementSinkController,
} from '../../../internal/announcer.js';
import {
  getOwnDataDescriptor,
  projectFrozenRows,
  projectStringList,
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
} from '../../../internal/data-descriptors.js';
import { getNumberFormat, resolveIntlLocale } from '../../../internal/intl-cache.js';
import { FLOW_PALETTE_MIME_TYPE } from '../../../internal/flow-palette-mime.js';
import { styles } from './node-palette.styles.js';
import { captureFocusContinuity, shadowFocusTarget } from '../../../internal/active-element.js';
import { renderNativeSearch } from '../../../internal/native-search.js';
import { createHaystackMemo } from '../../../internal/search-haystack.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_nodePaletteDragHint, LYRA_DEFAULT_nodePaletteEmpty, LYRA_DEFAULT_nodePaletteLabel, LYRA_DEFAULT_nodePalettePlaceholder, LYRA_DEFAULT_nodePaletteResultCount } from '../../../internal/default-strings/retrieval.generated.js';
import { LYRA_DEFAULT_clear, LYRA_DEFAULT_reorderItemMoved, LYRA_DEFAULT_search } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export interface LyraPaletteItem {
  /** The `FlowNode.type` a placement/drop creates. */
  type: string;
  /** Nonblank text used as the option's visible and accessible name. */
  label: string;
  description?: string | undefined;
  /** Items group under localized-by-host category headings, in first-appearance array order. A
   *  blank or whitespace-only value stays in the uncategorized group. */
  category?: string | undefined;
  keywords?: string[] | undefined;
  /** Optional TemplateResult glyph (`TreeItem.icon` precedent). */
  icon?: unknown;
  /** Visible but not draggable/placeable. */
  disabled?: boolean | undefined;
}

const MAX_PALETTE_KEYWORDS = 10_000;
const MAX_PALETTE_ITEMS = 10_000;

/** The safe, once-read values the component is permitted to use after admitting an item. The
 * retained source object is intentionally opaque: it exists solely for documented identity-based
 * focus/reorder/event contracts and is never read after projection. */
interface CanonicalPaletteItem {
  readonly source: LyraPaletteItem;
  readonly sourceIndex: number;
  readonly type: string;
  readonly label: string;
  readonly description?: string;
  readonly category?: string;
  readonly keywords: readonly string[];
  readonly icon?: unknown;
  readonly disabled: boolean;
}

const EMPTY_CANONICAL_PALETTE_ITEMS: readonly CanonicalPaletteItem[] =
  Object.freeze([]);


function projectKeywords(value: unknown): readonly string[] | undefined {
  return projectStringList(value, MAX_PALETTE_KEYWORDS, { strict: true, rejectOversized: true });
}
function projectPaletteItem(
  candidate: unknown,
  sourceIndex: number
): CanonicalPaletteItem | undefined {
  try {
    if (
      candidate === null ||
      typeof candidate !== 'object' ||
      Array.isArray(candidate)
    )
      return undefined;
    const typeDescriptor = getOwnDataDescriptor(candidate, 'type');
    const labelDescriptor = getOwnDataDescriptor(candidate, 'label');
    const descriptionDescriptor = getOwnDataDescriptor(candidate, 'description');
    const categoryDescriptor = getOwnDataDescriptor(candidate, 'category');
    const keywordsDescriptor = getOwnDataDescriptor(candidate, 'keywords');
    const iconDescriptor = getOwnDataDescriptor(candidate, 'icon');
    const disabledDescriptor = getOwnDataDescriptor(candidate, 'disabled');
    if (
      typeDescriptor === MISSING_OWN_DATA_DESCRIPTOR ||
      typeDescriptor === UNSAFE_OWN_DATA_DESCRIPTOR ||
      labelDescriptor === MISSING_OWN_DATA_DESCRIPTOR ||
      labelDescriptor === UNSAFE_OWN_DATA_DESCRIPTOR ||
      descriptionDescriptor === UNSAFE_OWN_DATA_DESCRIPTOR ||
      categoryDescriptor === UNSAFE_OWN_DATA_DESCRIPTOR ||
      keywordsDescriptor === UNSAFE_OWN_DATA_DESCRIPTOR ||
      iconDescriptor === UNSAFE_OWN_DATA_DESCRIPTOR ||
      disabledDescriptor === UNSAFE_OWN_DATA_DESCRIPTOR ||
      typeof typeDescriptor.value !== 'string' ||
      typeDescriptor.value.trim() === '' ||
      typeof labelDescriptor.value !== 'string' ||
      labelDescriptor.value.trim() === ''
    )
      return undefined;

    const description =
      descriptionDescriptor === MISSING_OWN_DATA_DESCRIPTOR
        ? undefined
        : descriptionDescriptor.value;
    const category =
      categoryDescriptor === MISSING_OWN_DATA_DESCRIPTOR
        ? undefined
        : categoryDescriptor.value;
    const keywordsValue =
      keywordsDescriptor === MISSING_OWN_DATA_DESCRIPTOR
        ? undefined
        : keywordsDescriptor.value;
    const icon =
      iconDescriptor === MISSING_OWN_DATA_DESCRIPTOR
        ? undefined
        : iconDescriptor.value;
    const disabled =
      disabledDescriptor === MISSING_OWN_DATA_DESCRIPTOR
        ? undefined
        : disabledDescriptor.value;
    if (
      (description !== undefined && typeof description !== 'string') ||
      (category !== undefined && typeof category !== 'string') ||
      (disabled !== undefined && typeof disabled !== 'boolean')
    )
      return undefined;
    const keywords =
      keywordsValue === undefined ? Object.freeze([]) : projectKeywords(keywordsValue);
    if (!keywords) return undefined;

    return Object.freeze({
      source: candidate as LyraPaletteItem,
      sourceIndex,
      type: typeDescriptor.value,
      label: labelDescriptor.value,
      description,
      // A blank heading names nothing, so it joins the uncategorized group rather than splitting
      // it with an invisible boundary or rendering an empty group heading.
      category: category !== undefined && category.trim() !== '' ? category : undefined,
      keywords,
      icon,
      disabled: disabled ?? false,
    });
  } catch {
    return undefined;
  }
}

function projectPaletteItems(value: unknown): readonly CanonicalPaletteItem[] {
  return projectFrozenRows(value, projectPaletteItem, MAX_PALETTE_ITEMS,
    EMPTY_CANONICAL_PALETTE_ITEMS);
}

/** Case-folded search text per projected item, built once per item snapshot and locale rather
 *  than on every keystroke. Plain locale case folding keeps locale-specific letters distinct. */
const paletteSearchText = createHaystackMemo<CanonicalPaletteItem>((item, locale) =>
  [item.label, item.category ?? '', ...item.keywords].join(' ').toLocaleLowerCase(resolveIntlLocale(locale)));

export interface LyraNodePaletteEventMap {
  'lr-palette-place': CustomEvent<{ type: string }>;
  'lr-select': CustomEvent<Readonly<{ item: LyraPaletteItem }>>;
  /** A keyboard reorder *request*, only while `reorderable`. `fromIndex`/`toIndex` index into the
   *  host's own `items` array, so applying it is a plain splice; `category` names the group the
   *  move stayed inside (`null` for the ungrouped bucket). This component never reorders `items`
   *  itself, so nothing consults `defaultPrevented` and the event is deliberately not cancelable. */
  'lr-reorder': CustomEvent<{
    type: string;
    category: string | null;
    fromIndex: number;
    toIndex: number;
  }>;
  focus: FocusEvent;
  blur: FocusEvent;
}

/**
 * `<lr-node-palette>` — the searchable, categorized node library for workflow editors: drag an
 * item onto a canvas, or place it by keyboard. Never creates nodes or touches a canvas's data
 * itself — the drop/place handshake ends at `lr-node-add`/`lr-palette-place`; the host mutates
 * `nodes`. Fully decoupled from `lr-flow-canvas` (no `for` resolution, unlike
 * `lr-flow-minimap`/`lr-flow-controls`/`lr-flow-run-status`) — it only needs to agree with a
 * `droppable` canvas on the `FLOW_PALETTE_MIME_TYPE` drag payload shape.
 *
 * Set `reorderable` to opt into keyboard reordering of the catalog itself: Ctrl/Cmd+ArrowUp/
 * ArrowDown on the focused item emits `lr-reorder` — a *request*, exactly like every other event
 * here. `items` stays host-owned; nothing moves until the host applies the reported indices and
 * reassigns it. The move is scoped to the item's own category group, matching the group-first
 * rendering order, and mirrors `<lr-tree>`'s already-shipped `reorderable`/`lr-reorder` contract.
 * A disabled item never requests a reorder, placement or drag, and arrow keys from a
 * pointer-focused disabled row move to the neighbouring enabled rows. The search field's native
 * `input` events stay inside the component; only the documented `focus`/`blur` relay crosses it.
 *
 * Public collection properties take bounded, clone-owned readonly snapshots. Create a new
 * collection and reassign it after changes; mutating the assigned array does not update the view.
 * Each rendered item is projected once from its own data descriptors. Accessor-backed or malformed
 * rows are omitted, while an admitted source object's identity remains available only for focus,
 * reorder, and `lr-select` contracts.
 *
 * @customElement lr-node-palette
 * @slot header - Content above the search field (e.g. a heading or tabs).
 * @slot footer - Content below the list.
 * @event lr-palette-place - An item was placed (pointer click or Enter/Space — the click/keyboard
 *   alternative to dragging). `detail: { type }`.
 * @event lr-select - Carries the admitted item in `detail: { item }` after placement if the
 *   palette is connected and the placement listener retained the same items collection.
 * @event lr-reorder - `detail: { type, category, fromIndex, toIndex }` — Ctrl/Cmd+ArrowUp/ArrowDown
 *   on the focused item requests moving it past its neighbour **inside its own category group**, so
 *   a reorder can never turn into a recategorization. `fromIndex`/`toIndex` index into `items`
 *   itself, so the host applies the move with a plain splice. Only fired while `reorderable`, never
 *   at a group boundary, and never cancelable — this component does not mutate `items`. Success is
 *   announced only once the re-rendered group order confirms the host applied it.
 * @event focus - A realm-correct native `FocusEvent`, relayed exactly once when the internal
 *   search field gains focus; preserves `relatedTarget` and crosses the shadow boundary.
 * @event blur - A realm-correct native `FocusEvent`, relayed exactly once when the internal
 *   search field loses focus; preserves `relatedTarget` and crosses the shadow boundary.
 * @cssprop [--lr-node-palette-item-hover-bg=var(--lr-color-neutral-fill-quiet)] - Background of the hovered control.
 * @csspart base - The root wrapper.
 * @csspart search - The search input.
 * @csspart search-clear - The button that clears the search field, rendered only while it has a
 *   value -- the native `type="search"` cancel button is suppressed (its unthemed glyph does not
 *   match the field's own border/background), so this replaces it rather than merely hiding it.
 * @csspart list - The listbox.
 * @csspart group-header - A category heading (`role="presentation"`).
 * @csspart item - A single option row.
 * @csspart item-icon - An item's icon wrapper.
 * @csspart item-label - An item's label text.
 * @csspart item-description - An item's description text.
 * @csspart search-field - The wrapper around the search input and its clear button.
 * @csspart empty - The no-results message.
 * @csspart live-region - The result-count announcement.
 * Search geometry honors shared input and form-control tokens before its default values; the
 * component-specific search tokens take precedence. Clear actions honor icon-button paint tokens.
 *
 * @cssprop [--lr-node-palette-search-min-height=var(--lr-icon-button-size)] - Minimum row height of
 *   the search field, for matching it to a themed search field of a chosen density tier. Point it
 *   at `--lr-form-control-height-l` (or any tier of that ladder) to line this field up with the
 *   rest of an application's controls. It can only raise the height: the shared tappable-target
 *   minimum stays underneath it, so no tier can shrink the field past the WCAG floor.
 * @cssprop [--lr-node-palette-search-font-size=inherit] - Text size of the search field.
 * @cssprop [--lr-node-palette-search-padding-inline=var(--lr-space-s)] - Leading gutter of the
 *   search field. The trailing gutter is reserved for the overlaid clear button.
 * @cssprop [--lr-node-palette-search-padding-block=var(--lr-space-xs)] - Block gutter of the search
 *   field.
 * @cssprop [--lr-node-palette-search-radius=var(--lr-radius)] - Corner radius of the search field.
 * @cssprop [--lr-icon-button-bg=transparent] - Icon action background in the resting state.
 * @cssprop [--lr-icon-button-active-bg=color-mix(in oklab, var(--lr-color-surface), var(--lr-color-mix-partner) var(--lr-color-mix-active))] - Icon action background in the pressed state.
 * @cssprop [--lr-icon-button-hover-bg=color-mix(in oklab, var(--lr-color-surface), var(--lr-color-mix-partner) var(--lr-color-mix-hover))] - Icon action background in the hover state.
 * @cssprop [--lr-icon-button-border=0] - Icon action border in the resting state.
 * @cssprop [--lr-icon-button-active-border=var(--lr-icon-button-hover-border, var(--lr-icon-button-border, 0))] - Icon action border in the pressed state.
 * @cssprop [--lr-icon-button-hover-border=var(--lr-icon-button-border, 0)] - Icon action border in the hover state.
 * @cssprop [--lr-icon-button-color=var(--lr-input-action-color, var(--lr-color-text-quiet))] - Icon action foreground color in the resting state.
 * @cssprop [--lr-icon-button-active-color=var(--lr-icon-button-hover-color, var(--lr-icon-button-color, inherit))] - Icon action foreground color in the pressed state.
 * @cssprop [--lr-icon-button-hover-color=var(--lr-input-action-hover-color, var(--lr-color-text))] - Icon action foreground color in the hover state.
 * @cssprop [--lr-icon-button-radius=var(--lr-radius)] - Icon action corner radius in the resting state.
 * @cssprop [--lr-input-action-color=var(--lr-color-text-quiet)] - Search field action and placeholder fallback color.
 * @cssprop [--lr-input-action-hover-color=var(--lr-color-text)] - Search clear action hover color.
 * @cssprop [--lr-input-border-color=var(--lr-color-border)] - Search field border color.
 * @cssprop [--lr-input-fill=var(--lr-color-surface)] - Search field background.
 * @cssprop [--lr-input-focus-border-color=var(--lr-color-border-strong)] - Search field hover border color.
 * @cssprop [--lr-input-placeholder-color=var(--lr-input-action-color, var(--lr-color-text-quiet))] - Search placeholder color.
 * @status stable
 * @since 4.0.0
 */
export class LyraNodePalette extends LyraElement<LyraNodePaletteEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    clear: LYRA_DEFAULT_clear,
    nodePaletteDragHint: LYRA_DEFAULT_nodePaletteDragHint,
    nodePaletteEmpty: LYRA_DEFAULT_nodePaletteEmpty,
    nodePaletteLabel: LYRA_DEFAULT_nodePaletteLabel,
    nodePalettePlaceholder: LYRA_DEFAULT_nodePalettePlaceholder,
    nodePaletteResultCount: LYRA_DEFAULT_nodePaletteResultCount,
    reorderItemMoved: LYRA_DEFAULT_reorderItemMoved,
    search: LYRA_DEFAULT_search,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze([
    'items',
  ]);
  /** Focus and reorder match items by identity. Icons can hold opaque Lit templates. */
  protected static override readonly identityCollectionProperties =
    Object.freeze(['items']);
  protected static override readonly identityEventDetailProperties =
    Object.freeze({ 'lr-select': Object.freeze(['item']) });

  static override styles = [LyraElement.styles, styles, srOnly];
  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-select',
  ]);

  /** Node templates available for filtering, activation, dragging, and optional reordering.
   * Accessor-backed or malformed rows are omitted; accepted fields are read once from own data
   * descriptors while the original item object stays available for documented identity contracts. Assign a new array to update: mutating an array and assigning it again does not. */
  @property({ attribute: false }) items: readonly LyraPaletteItem[] = [];
  /** Accessible name for the actual listbox; omitted, empty, or whitespace-only values use the
   * localized default while the public property's raw readback remains unchanged. */
  @property() label?: string;
  /** Enables Ctrl/Cmd+ArrowUp/ArrowDown reorder requests. With reordering off, plain arrows move focus. */
  @property({ type: Boolean, reflect: true }) reorderable = false;
  /** JS-only accessible-name override for the listbox. Setting this property does not reflect a
   * host `aria-label`; an authored host attribute, including `aria-label=""`, names only the
   * component and leaves the listbox to `label` or its localized fallback. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;

  @state() private queryText = '';
  @state() private activeIndex = 0;
  @state() private liveText = '';

  private readonly listId = nextId('node-palette-list');
  private readonly hintId = nextId('node-palette-hint');
  private readonly announcementSink = new AnnouncementSinkController(this, { eager: ['polite'] });
  private readonly announcer = new Announcer({
    onFlush: (text) => {
      this.liveText = text;
      this.announcementSink.announcePolite(text);
    },
  });
  /** Gates the item-count announcement so a freshly-mounted palette (or one that receives its
   *  initial `items` before/at connect) never announces its own starting count -- mirrors
   *  `<lr-chat-message>`/`<lr-branch-picker>`'s identical `isMounting` gate. */
  private isMounting = true;

  // `canonicalItems`/`filtered`/`categorized`/`rovingList` are each memoized off the inputs they
  // actually read (`items` reference for `canonicalItems`; canonical items + folded query + locale
  // for `filtered`; the `filtered` array reference
  // itself for `categorized`/`rovingList`, which are always called with `this.filtered`). Within
  // a single Lit update cycle those inputs never change between willUpdate()/render()/updated(),
  // so the second and third call each cycle are cache hits instead of full re-scans -- see
  // `lastRenderedRovingList` below for the keydown-handler side of this (no per-keystroke
  // recomputation at all).
  private canonicalItemsCache: {
    items: unknown;
    result: readonly CanonicalPaletteItem[];
  } | null = null;
  private filteredCache: {
    items: readonly CanonicalPaletteItem[];
    query: string;
    locale: string;
    result: readonly CanonicalPaletteItem[];
  } | null = null;
  private categorizedCache: {
    filtered: readonly CanonicalPaletteItem[];
    result: { category: string | null; items: CanonicalPaletteItem[] }[];
  } | null = null;
  private rovingListCache: {
    filtered: readonly CanonicalPaletteItem[];
    result: CanonicalPaletteItem[];
  } | null = null;

  private get canonicalItems(): readonly CanonicalPaletteItem[] {
    const items = this.items;
    const cache = this.canonicalItemsCache;
    if (cache && cache.items === items) return cache.result;
    const result = projectPaletteItems(items);
    this.canonicalItemsCache = { items, result };
    return result;
  }

  private get filtered(): readonly CanonicalPaletteItem[] {
    const locale = this.effectiveLocale;
    // A registered catalog tag need not be a valid BCP 47 tag; case folding uses the same
    // resolved Intl locale as the item haystack, so both sides of the match fold alike.
    const q = this.queryText.trim().toLocaleLowerCase(resolveIntlLocale(locale));
    const items = this.canonicalItems;
    const cache = this.filteredCache;
    if (
      cache &&
      cache.items === items &&
      cache.query === q &&
      cache.locale === locale
    ) {
      return cache.result;
    }
    const result: CanonicalPaletteItem[] = q ? [] : [...items];
    if (q) {
      const haystack = paletteSearchText(items, locale);
      for (let index = 0; index < items.length; index++) {
        if (haystack[index]!.includes(q)) result.push(items[index]!);
      }
    }
    this.filteredCache = { items, query: q, locale, result };
    return result;
  }

  private categorized(
    filtered: readonly CanonicalPaletteItem[]
  ): { category: string | null; items: CanonicalPaletteItem[] }[] {
    const cache = this.categorizedCache;
    if (cache && cache.filtered === filtered) return cache.result;
    const groups = new Map<string | null, CanonicalPaletteItem[]>();
    for (const item of filtered) {
      const key = item.category ?? null;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(item);
    }
    const result = Array.from(groups, ([category, groupItems]) => ({
      category,
      items: groupItems,
    }));
    this.categorizedCache = { filtered, result };
    return result;
  }

  private rovingList(filtered = this.filtered): CanonicalPaletteItem[] {
    const cache = this.rovingListCache;
    if (cache && cache.filtered === filtered) return cache.result;
    const result = this.categorized(filtered)
      .flatMap((group) => group.items)
      .filter((item) => !item.disabled);
    this.rovingListCache = { filtered, result };
    return result;
  }

  /** Enabled items in the order represented by the currently committed item elements. */
  private lastRenderedRovingList: CanonicalPaletteItem[] = [];
  private pendingFocusIndex: number | null = null;
  private connectionGeneration = 0;

  private itemElements(): HTMLElement[] {
    return Array.from(
      this.renderRoot.querySelectorAll(
        '[part="item"]:not([aria-disabled="true"])'
      )
    ) as HTMLElement[];
  }

  private occurrenceAt(
    items: readonly CanonicalPaletteItem[],
    index: number
  ): number {
    const item = items[index]?.source;
    let occurrence = 0;
    for (let i = 0; i < index; i++) {
      if (items[i]?.source === item) occurrence++;
    }
    return occurrence;
  }

  private indexOfOccurrence(
    items: readonly CanonicalPaletteItem[],
    item: LyraPaletteItem,
    occurrence: number
  ): number {
    let seen = 0;
    for (let index = 0; index < items.length; index++) {
      if (items[index]?.source !== item) continue;
      if (seen === occurrence) return index;
      seen++;
    }
    return -1;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) this.isMounting = false;
    const ownerWindow = this.ownerDocument.defaultView;
    if (ownerWindow) this.announcer.setTimerHost(ownerWindow);
  }

  override disconnectedCallback(): void {
    this.connectionGeneration += 1;
    this.pendingFocusIndex = null;
    this.pendingReorder = undefined;
    this.announcer.cancel();
    this.liveText = '';
    // The cleared live text starts a new announcement baseline for the next connection.
    this.lastAnnouncedCount = '';
    this.isMounting = true;
    // Release the former window as the throttle timer host; reconnecting installs the new one.
    this.announcer.setTimerHost(undefined);
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.connectionGeneration += 1;
    this.announcementSink.adopted();
    // A viewless document (e.g. from `document.implementation`) has no window to own timers, so
    // the former window is released instead of being retained.
    this.announcer.setTimerHost(this.ownerDocument.defaultView ?? undefined);
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    const previous = this.lastRenderedRovingList;
    const next = this.rovingList();
    const structureChanged =
      previous.length !== next.length ||
      previous.some((item, index) => item !== next[index]);
    if (!this.hasUpdated || !structureChanged) return;

    const oldElements = this.itemElements();
    const focusedIndex = oldElements.indexOf(
      shadowFocusTarget(this) as HTMLElement
    );
    const referenceIndex =
      focusedIndex >= 0
        ? focusedIndex
        : Math.min(
            Math.max(0, this.activeIndex),
            Math.max(0, previous.length - 1)
          );

    let nextIndex = 0;
    const previousItem = previous[referenceIndex];
    if (!changed.has('queryText') && previousItem) {
      const occurrence = this.occurrenceAt(previous, referenceIndex);
      const preservedIndex = this.indexOfOccurrence(
        next,
        previousItem.source,
        occurrence
      );
      nextIndex =
        preservedIndex >= 0
          ? preservedIndex
          : Math.min(referenceIndex, Math.max(0, next.length - 1));
    }

    if (focusedIndex >= 0) {
      if (next.length === 0) {
        (
          this.renderRoot.querySelector('input') as HTMLInputElement | null
        )?.focus();
      } else {
        const nextItem = next[nextIndex]!;
        const nextOccurrence = this.occurrenceAt(next, nextIndex);
        const survivingOldIndex = this.indexOfOccurrence(
          previous,
          nextItem.source,
          nextOccurrence
        );
        const survivingOldElement = oldElements[survivingOldIndex];
        if (survivingOldElement) survivingOldElement.focus();
        else
          (
            this.renderRoot.querySelector('input') as HTMLInputElement | null
          )?.focus();
        this.pendingFocusIndex = nextIndex;
      }
    }
    this.activeIndex = next.length === 0 ? 0 : nextIndex;
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.lastRenderedRovingList = this.rovingList();
    const pendingFocusIndex = this.pendingFocusIndex;
    if (pendingFocusIndex !== null) {
      this.pendingFocusIndex = null;
      this.itemElements()[
        Math.min(pendingFocusIndex, this.lastRenderedRovingList.length - 1)
      ]?.focus();
    }
    if (changed.has('items')) this.confirmPendingReorder();
    const wasMounting = this.isMounting;
    this.isMounting = false;
    if (!wasMounting && (changed.has('queryText') || changed.has('items'))) {
      const count = this.filtered.length;
      const countText = getNumberFormat(this.effectiveLocale).format(count);
      const text = this.localize('nodePaletteResultCount', undefined, {
        count: countText,
        pluralCount: count,
      });
      // A same-size reassignment or a keystroke that keeps the count says nothing new.
      if (text !== this.lastAnnouncedCount) {
        this.lastAnnouncedCount = text;
        this.announcer.announce(text);
      }
    }
  }

  private lastAnnouncedCount = '';

  private onFieldKeyDown = (e: KeyboardEvent): void => {
    if (e.defaultPrevented || shouldIgnoreNavigationKey(e)) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (this.lastRenderedRovingList.length === 0) return;
      this.activeIndex = 0;
      this.focusItem(0);
    }
  };

  private focusMoveGeneration = 0;

  /** Focuses the enabled item at `index` once the pending render commits. A newer move, a
   *  disconnect or adoption, or focus deliberately moved elsewhere meanwhile cancels it. */
  private focusItem(index: number): void {
    const generation = this.connectionGeneration;
    const move = ++this.focusMoveGeneration;
    const retainsFocus = captureFocusContinuity(this);
    void this.updateComplete.then(() => {
      if (!this.isConnected || generation !== this.connectionGeneration ||
        move !== this.focusMoveGeneration || !retainsFocus()) return;
      this.itemElements()[index]?.focus();
    });
  }

  private onItemKeyDown(
    e: KeyboardEvent,
    rovingIndex: number,
    item: CanonicalPaletteItem
  ): void {
    if (e.defaultPrevented) return;
    const list = this.lastRenderedRovingList;
    if (
      this.reorderable &&
      (e.ctrlKey || e.metaKey) &&
      !e.altKey &&
      !e.isComposing && e.keyCode !== 229 &&
      (e.key === 'ArrowUp' || e.key === 'ArrowDown')
    ) {
      e.preventDefault();
      // A disabled row (focusable by pointer) or a row whose item has already left the palette
      // cannot be moved; only a live, enabled item requests a reorder.
      if (!item.disabled && this.isLiveItem(item))
        this.requestReorder(item, e.key === 'ArrowDown' ? 1 : -1);
      return;
    }
    if (shouldIgnoreNavigationKey(e)) return;
    // A disabled row holds no roving index; it navigates from its place among the enabled rows,
    // and with no enabled row at all there is no target, so the active index never goes negative.
    const enabledBefore = rovingIndex >= 0 ? rovingIndex : this.enabledItemsBefore(item);
    const moveTo = (index: number): void => {
      this.activeIndex = index;
      this.focusItem(index);
    };
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = rovingIndex >= 0 ? Math.min(list.length - 1, rovingIndex + 1) : enabledBefore;
      if (next >= 0 && next < list.length) moveTo(next);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (enabledBefore === 0) {
        (
          this.renderRoot.querySelector('input') as HTMLInputElement | null
        )?.focus();
        return;
      }
      if (list.length > 0) moveTo(Math.min(list.length - 1, enabledBefore - 1));
    } else if (e.key === 'Home') {
      e.preventDefault();
      if (list.length > 0) moveTo(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      if (list.length > 0) moveTo(list.length - 1);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (!e.repeat) this.place(item);
    }
  }

  /** Whether `item` is still one of the items the palette currently shows. A handler bound by an
   *  earlier render can run after `items` or the filter changed but before the re-render. */
  private isLiveItem(item: CanonicalPaletteItem): boolean {
    return this.filtered.includes(item);
  }

  /** Enabled items rendered before `item`, in group-first render order. */
  private enabledItemsBefore(item: CanonicalPaletteItem): number {
    let count = 0;
    for (const group of this.categorized(this.filtered)) {
      for (const candidate of group.items) {
        if (candidate === item) return count;
        if (!candidate.disabled) count += 1;
      }
    }
    return count;
  }

  /** The rendered items of one category group, disabled entries included: a reorder moves the
   *  focused item past the neighbour a user can actually see, which is not the same list the
   *  roving-tabindex order walks. */
  private groupItemsFor(category: string | null): CanonicalPaletteItem[] {
    return (
      this.categorized(this.filtered).find(
        (group) => group.category === category
      )?.items ?? []
    );
  }

  private pendingReorder?: {
    item: LyraPaletteItem;
    itemOccurrence: number;
    category: string | null;
    neighbor: LyraPaletteItem;
    neighborOccurrence: number;
    wasBefore: boolean;
  };

  private requestReorder(item: CanonicalPaletteItem, delta: 1 | -1): void {
    const category = item.category ?? null;
    const group = this.groupItemsFor(category);
    const position = group.indexOf(item);
    const neighbor = position < 0 ? undefined : group[position + delta];
    if (!neighbor) return; // already at the group's own boundary -- a move here would recategorize
    const fromIndex = item.sourceIndex;
    const toIndex = neighbor.sourceIndex;
    this.pendingReorder = {
      item: item.source,
      itemOccurrence: this.occurrenceAt(group, position),
      category,
      neighbor: neighbor.source,
      neighborOccurrence: this.occurrenceAt(group, position + delta),
      wasBefore: delta === 1,
    };
    this.emit('lr-reorder', { type: item.type, category, fromIndex, toIndex });
  }

  /** Announce a move only once the re-rendered group proves the host accepted the request -- the
   *  same "confirm, don't assume" contract `<lr-tree>`'s own reorder announcement follows. Relative
   *  order is the test rather than an absolute index, so a host that applies the move *and* other
   *  edits in the same reassignment still confirms. */
  private confirmPendingReorder(): void {
    const pending = this.pendingReorder;
    if (!pending) return;
    this.pendingReorder = undefined;
    const group = this.groupItemsFor(pending.category);
    const position = this.indexOfOccurrence(
      group,
      pending.item,
      pending.itemOccurrence
    );
    const neighborPosition = this.indexOfOccurrence(
      group,
      pending.neighbor,
      pending.neighborOccurrence
    );
    if (position < 0 || neighborPosition < 0 || (position < neighborPosition) === pending.wasBefore) return;
    const numberFormat = getNumberFormat(this.effectiveLocale);
    const text = this.localize('reorderItemMoved', undefined, {
      index: numberFormat.format(position + 1),
      total: numberFormat.format(group.length),
    });
    // A discrete, user-initiated action, so it bypasses the result-count throttle window rather
    // than collapsing into it -- but only once this update has settled: a forced flush from inside
    // updated() writes the mirrored live text mid-cycle and schedules a second update.
    const generation = this.connectionGeneration;
    void this.updateComplete.then(() => {
      if (!this.isConnected || generation !== this.connectionGeneration) return;
      this.announcer.announce(text, { force: true });
    });
  }

  private place(item: CanonicalPaletteItem): void {
    if (item.disabled || !this.isLiveItem(item)) return;
    const items = this.items;
    this.emit('lr-palette-place', { type: item.type });
    if (!this.isConnected || this.items !== items) return;
    this.emit('lr-select', { item: item.source });
  }

  private onItemDragStart(e: DragEvent, item: CanonicalPaletteItem): void {
    if (item.disabled || !this.isLiveItem(item)) {
      // Never start a drag carrying an unavailable item's payload.
      e.preventDefault();
      return;
    }
    if (!e.dataTransfer) return;
    e.dataTransfer.setData(
      FLOW_PALETTE_MIME_TYPE,
      JSON.stringify({ type: item.type })
    );
    e.dataTransfer.setData('text/plain', item.label);
    e.dataTransfer.effectAllowed = 'copy';
  }

  private itemTemplate(
    item: CanonicalPaletteItem,
    rovingIndex: number
  ): TemplateResult {
    return html`<div
      part="item"
      role="option"
      aria-selected="false"
      aria-disabled=${item.disabled ? 'true' : 'false'}
      aria-describedby=${item.disabled ? nothing : this.hintId}
      tabindex=${rovingIndex === this.activeIndex && !item.disabled
        ? '0'
        : '-1'}
      draggable=${item.disabled ? 'false' : 'true'}
      @click=${() => this.place(item)}
      @focus=${() => {
        if (rovingIndex >= 0) this.activeIndex = rovingIndex;
      }}
      @keydown=${(e: KeyboardEvent) => this.onItemKeyDown(e, rovingIndex, item)}
      @dragstart=${(e: DragEvent) => this.onItemDragStart(e, item)}
    >
      ${item.icon
        ? html`<span part="item-icon" aria-hidden="true"
            >${item.icon as TemplateResult}</span
          >`
        : nothing}
      <span part="item-label">${item.label}</span>
      ${item.description
        ? html`<span part="item-description">${item.description}</span>`
        : nothing}
    </div>`;
  }

  override render(): TemplateResult {
    const filtered = this.filtered;
    const groups = this.categorized(filtered);
    let nextRovingIndex = 0;
    const componentLabel =
      typeof this.label === 'string' && this.label.trim() !== ''
        ? this.label
        : this.localize('nodePaletteLabel');
    const listLabel =
      !this.hasAttribute('aria-label') &&
      typeof this.accessibleLabel === 'string' &&
      this.accessibleLabel.trim() !== ''
        ? this.accessibleLabel
        : componentLabel;
    return html`<div part="base">
      <slot name="header"></slot>
      <div part="search-field">
        ${renderNativeSearch({
          host: this, part: 'search', value: this.queryText, containInput: true,
          label: this.localize('search'), placeholder: this.localize('nodePalettePlaceholder'),
          clearLabel: this.localize('clear'), controls: this.listId,
          // A node-type name is not prose: no spelling marks or autocorrection.
          spellcheck: false, autocorrect: 'off',
          onValue: (value) => { this.queryText = value; this.activeIndex = 0; },
          onKeydown: this.onFieldKeyDown,
        })}
      </div>
      <div part="list" id=${this.listId} role="listbox" aria-label=${listLabel}>
        ${groups.length === 0
          ? html`<div
              part="empty"
              role="option"
              aria-selected="false"
              aria-disabled="true"
            >${this.localize('nodePaletteEmpty')}</div>`
          : groups.map((group, groupIndex) => {
              const headingId = `${this.listId}-group-${groupIndex}`;
              const content = group.items.map((item) => {
                const rovingIndex = item.disabled ? -1 : nextRovingIndex++;
                return this.itemTemplate(item, rovingIndex);
              });
              return group.category
                ? html`<div role="group" aria-labelledby=${headingId}
                    ><div
                      id=${headingId}
                      part="group-header"
                      role="presentation"
                    >${group.category}</div
                    >${content}</div>`
                : content;
            })}
      </div>
      <div part="live-region" class="sr-only" aria-hidden="true">${this.liveText}</div>
      <span id=${this.hintId} class="sr-only"
        >${this.localize('nodePaletteDragHint')}</span
      >
      <slot name="footer"></slot>
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-node-palette': LyraNodePalette;
  }
}
