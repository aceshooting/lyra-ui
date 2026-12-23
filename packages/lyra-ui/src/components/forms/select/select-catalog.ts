import { positionIndex } from '../../../internal/keyed-index.js';
import {
  isOptionElement as isLyraOptionElement,
  isOptionSelectedDirty,
  wasOptionInitiallySelected,
} from '../../../internal/option-selection.js';
import { OccurrenceQueue } from '../../../internal/option-catalog-host.js';
import { projectFrozenRows } from '../../../internal/data-descriptors.js';
import { tag } from '../../../internal/prefix.js';
import type { LyraOption } from '../combobox/option.class.js';

/** Upper bound on untrusted `selectedOptions` arrays read per write (`sparse-1e7` safety). */
const MAX_SELECTED_OPTIONS_INPUT = 10_000;

/** Default row height estimate (CSS px) before the first virtualized option is measured. */
export const VIRTUAL_DEFAULT_ROW_HEIGHT = 36;

/** Default viewport height estimate (CSS px) before the listbox clientHeight is measured. */
export const VIRTUAL_DEFAULT_VIEWPORT_HEIGHT = 280;

/** Number of extra virtualized rows mounted above and below the visible scrollport. */
const VIRTUAL_OVERSCAN = 6;

/** Lookup tables built once per option-catalog generation. */
export interface SelectOptionIndex {
  readonly values: Map<string, LyraOption>;
  readonly positions: Map<LyraOption, number>;
  readonly members: Set<LyraOption>;
}

/** One entry in the flat virtualized listbox projection. */
type VirtualSelectEntry =
  | { readonly kind: 'group'; readonly label: string; readonly groupIndex: number }
  | { readonly kind: 'option'; readonly option: LyraOption; readonly rawIndex: number };

/** Flat virtualized projection of options + group headers plus an O(1) lookup by option. */
export interface VirtualSelectProjection {
  readonly entries: readonly VirtualSelectEntry[];
  readonly optionEntryIndex: Map<LyraOption, number>;
}

/** Computed visible window slice and spacer dimensions for virtualized rendering. */
export interface VirtualSelectWindow {
  readonly start: number;
  readonly end: number;
  readonly topSpacerPx: number;
  readonly bottomSpacerPx: number;
}

/** Indexes options by first value occurrence, catalog position, and element membership. */
export function buildSelectOptionIndex(options: readonly LyraOption[]): SelectOptionIndex {
  const values = new Map<string, LyraOption>();
  const positions = new Map<LyraOption, number>();
  options.forEach((option, index) => {
    positions.set(option, index);
    if (!values.has(option.value)) values.set(option.value, option);
  });
  return { values, positions, members: new Set(options) };
}

/** Resolves each committed value onto one live `<lr-option>` slot (`undefined` where unmatched). */
export function resolveSelectOccurrenceSlots(
  values: readonly string[],
  options: readonly LyraOption[],
  preferred: ReadonlyArray<LyraOption | undefined> = [],
): Array<LyraOption | undefined> {
  if (values.length === 0) return [];
  if (values.length === 1) {
    const value = values[0]!;
    const hint = preferred.length === 1
      ? preferred[0]
      : preferred.find((option) => option?.value === value);
    return [
      hint && hint.value === value && options.includes(hint)
        ? hint
        : options.find((option) => option.value === value),
    ];
  }

  const requested = new Set(values);
  const catalog = new Set(options);
  const claimed = new Set<LyraOption>();
  const queue = (source: ReadonlyArray<LyraOption | undefined>) =>
    new OccurrenceQueue(source, (option) => option.value, {
      accept: (value) => requested.has(value),
      claimed,
    });
  const preferredQueue = preferred.length === values.length ? undefined : queue(preferred);
  let fallbackQueue: OccurrenceQueue<LyraOption> | undefined;
  return values.map((value, index) => {
    const hint = preferredQueue ? preferredQueue.peek(value) : preferred[index];
    const match =
      hint && hint.value === value && catalog.has(hint) && !claimed.has(hint)
        ? hint
        : (fallbackQueue ??= queue(options)).peek(value);
    if (!match) return undefined;
    claimed.add(match);
    return match;
  });
}

/** Compacted live option occurrences matching `values` in order. */
export function resolveSelectOccurrences(
  values: readonly string[],
  options: readonly LyraOption[],
  preferred: ReadonlyArray<LyraOption | undefined> = [],
): LyraOption[] {
  return resolveSelectOccurrenceSlots(values, options, preferred).filter(
    (option): option is LyraOption => option !== undefined,
  );
}

/** Safely extracts valid `<lr-option>` elements from an untrusted `selectedOptions` write,
 *  bounding sparse/hostile arrays (`sparse-1e7`) so property assignment never hangs. */
export function extractCandidateOptions(next: unknown): readonly LyraOption[] {
  return projectFrozenRows<LyraOption>(
    next,
    (entry) => (isLyraOptionElement(entry) ? entry : undefined),
    MAX_SELECTED_OPTIONS_INPUT,
    [],
  );
}

/** Filters candidate `<lr-option>` elements to unique live children in the current catalog. */
export function filterLiveSelectedOptions(
  candidates: readonly LyraOption[],
  owner: Element,
  options: readonly LyraOption[],
  multiple: boolean,
): LyraOption[] {
  const catalog = candidates.length > 1 ? new Set(options) : undefined;
  const seen = new Set<LyraOption>();
  const live = candidates.filter((option): option is LyraOption => {
    if (seen.has(option)) return false;
    seen.add(option);
    return owner.contains(option) && (catalog ? catalog.has(option) : options.includes(option));
  });
  return multiple ? live : live.slice(0, 1);
}

/** Parses persisted JSON array state for `multiple` form restoration. */
export function parseRestoredMultipleState(state: string | File | FormData | null): string[] {
  if (typeof state !== 'string') return [];
  try {
    const parsed: unknown = JSON.parse(state);
    if (Array.isArray(parsed) && parsed.every((entry) => typeof entry === 'string')) {
      return parsed;
    }
  } catch {
    // Malformed persisted state restores an empty selection.
  }
  return [];
}

/** Reconciles the keyboard-active option index after catalog reorder, removal, or availability changes. */
export function reconcileSelectActiveIndex(
  previousActive: LyraOption | undefined,
  previousRawIndex: number,
  listboxOptions: readonly LyraOption[],
  navigable: readonly LyraOption[],
): number {
  if (previousActive) {
    const preservedIndex = navigable.indexOf(previousActive);
    if (preservedIndex >= 0) return preservedIndex;
  }
  if (navigable.length === 0) return -1;
  const pivot = Math.max(0, previousRawIndex);
  let nearestIndex = 0;
  let nearestDistance = Number.POSITIVE_INFINITY;
  let nearestRawIndex = -1;
  const rawPositions = positionIndex(listboxOptions);
  navigable.forEach((option, index) => {
    const rawIndex = rawPositions.get(option)!;
    const distance = Math.abs(rawIndex - pivot);
    if (
      distance < nearestDistance ||
      (distance === nearestDistance && rawIndex >= pivot && nearestRawIndex < pivot)
    ) {
      nearestIndex = index;
      nearestDistance = distance;
      nearestRawIndex = rawIndex;
    }
  });
  return nearestIndex;
}

/** Decision produced when the first catalog slot collection captures defaults and initial selection. */
export interface InitialCatalogDecision {
  readonly defaultSelected: string[];
  readonly defaultSelectedOptions: LyraOption[];
  readonly markValueDirty: boolean;
  readonly applySelection?: {
    readonly values: string[];
    readonly preferred: LyraOption[];
  };
}

/** Computes initial reset defaults and live selection on first slot collection. */
export function computeInitialCatalogDecision(params: {
  readonly options: readonly LyraOption[];
  readonly multiple: boolean;
  readonly explicitDefault: boolean;
  readonly currentDefaultSelected: readonly string[];
  readonly valueDirty: boolean;
  readonly restoredStateActive: boolean;
}): InitialCatalogDecision {
  const { options, multiple, explicitDefault, currentDefaultSelected, valueDirty, restoredStateActive } = params;
  const defaults: LyraOption[] = [];
  const allLive: LyraOption[] = [];
  const initialLive: LyraOption[] = [];
  let optionDirty = false;
  let lastDirtySelected: LyraOption | undefined;
  for (let index = 0; index < options.length; index += 1) {
    const option = options[index]!;
    if (option.defaultSelected && (multiple || defaults.length === 0)) defaults.push(option);
    const selected = option.selected;
    if (selected) allLive.push(option);
    if (wasOptionInitiallySelected(option)) initialLive.push(option);
    if (isOptionSelectedDirty(option)) {
      optionDirty = true;
      if (selected) lastDirtySelected = option;
    }
  }
  const live = multiple ? allLive : allLive.slice(0, 1);

  let defaultSelected: string[];
  let defaultSelectedOptions: LyraOption[];
  if (!explicitDefault) {
    const resetOptions =
      defaults.length > 0 ? defaults : initialLive.length > 0 ? initialLive : live;
    defaultSelected = resetOptions.map((option) => option.value);
    defaultSelectedOptions = [...resetOptions];
  } else {
    defaultSelected = [...currentDefaultSelected];
    defaultSelectedOptions = resolveSelectOccurrences(defaultSelected, options);
  }

  const fromDefaults = explicitDefault || defaults.length > 0;
  const initial = optionDirty
    ? multiple
      ? allLive
      : lastDirtySelected
      ? [lastDirtySelected]
      : live
    : explicitDefault
    ? defaultSelectedOptions
    : fromDefaults
    ? defaults
    : live;

  if (initial.length > 0 && !restoredStateActive && !valueDirty) {
    return {
      defaultSelected,
      defaultSelectedOptions,
      markValueDirty: !fromDefaults || optionDirty,
      applySelection: {
        values: initial.map((option) => option.value),
        preferred: [...initial],
      },
    };
  }
  if (explicitDefault && !valueDirty && !restoredStateActive) {
    return {
      defaultSelected,
      defaultSelectedOptions,
      markValueDirty: optionDirty,
      applySelection: {
        values: [...defaultSelected],
        preferred: [...defaultSelectedOptions],
      },
    };
  }
  return {
    defaultSelected,
    defaultSelectedOptions,
    markValueDirty: optionDirty,
  };
}

/** Computes selection additions when new selected `<lr-option>` elements are appended after mount. */
export function computeAddedCatalogSelection(params: {
  readonly options: readonly LyraOption[];
  readonly previous: ReadonlySet<LyraOption>;
  readonly currentSelectedOptions: readonly LyraOption[];
  readonly multiple: boolean;
  readonly valueDirty: boolean;
  readonly restoredStateActive: boolean;
}): { readonly values: string[]; readonly occurrences: LyraOption[]; readonly markValueDirty: boolean } | null {
  const { options, previous, currentSelectedOptions, multiple, valueDirty, restoredStateActive } = params;
  const newDefaults: LyraOption[] = [];
  const newLive: LyraOption[] = [];
  for (let index = 0; index < options.length; index += 1) {
    const option = options[index]!;
    if (previous.has(option)) continue;
    if (option.defaultSelected) newDefaults.push(option);
    else if (option.selected) newLive.push(option);
  }
  const eligible = [
    ...(!restoredStateActive && !valueDirty ? newDefaults : []),
    ...(!restoredStateActive ? newLive : []),
  ];
  if (eligible.length === 0) return null;
  const added = multiple ? eligible : eligible.slice(-1);
  const occurrences = multiple ? [...new Set([...currentSelectedOptions, ...added])] : added;
  return {
    values: occurrences.map((option) => option.value),
    occurrences,
    markValueDirty: newLive.length > 0,
  };
}

/** Reconciles synthetic detached `<lr-option>` elements for `withUnknownOption`. */
export function syncSelectUnknownOptionCache(
  cache: Map<string, LyraOption>,
  values: readonly string[],
  ownerDocument: Document,
  labelFor: (value: string) => string,
): LyraOption[] {
  if (values.length === 0) {
    cache.clear();
    return [];
  }
  const retained = new Set(values);
  for (const key of cache.keys()) {
    if (!retained.has(key)) cache.delete(key);
  }
  return values.map((value) => {
    let option = cache.get(value);
    if (!option) {
      // createElement (never createElementNS): a namespaced custom element never upgrades.
      option = ownerDocument.createElement(tag('option')) as LyraOption;
      cache.set(value, option);
    }
    option.value = value;
    option.label = labelFor(value);
    return option;
  });
}

/** Projects a catalog into flat virtualized entries (interleaving group headings where needed). */
export function projectVirtualSelectEntries(options: readonly LyraOption[]): VirtualSelectProjection {
  const entries: VirtualSelectEntry[] = [];
  const optionEntryIndex = new Map<LyraOption, number>();
  let currentGroup: string | undefined;
  let groupIndex = 0;
  for (let rawIndex = 0; rawIndex < options.length; rawIndex++) {
    const option = options[rawIndex]!;
    if (option.group && option.group !== currentGroup) {
      currentGroup = option.group;
      entries.push({ kind: 'group', label: currentGroup, groupIndex: groupIndex++ });
    } else if (!option.group) {
      currentGroup = undefined;
    }
    optionEntryIndex.set(option, entries.length);
    entries.push({ kind: 'option', option, rawIndex });
  }
  return { entries, optionEntryIndex };
}

/** Computes the mounted slice `[start, end)` and top/bottom spacer block sizes for virtualized mode. */
export function computeVirtualSelectWindow(
  totalEntries: number,
  scrollTop: number,
  viewportHeight: number,
  rowHeight: number,
  overscan: number = VIRTUAL_OVERSCAN,
): VirtualSelectWindow {
  if (totalEntries <= 0) {
    return { start: 0, end: 0, topSpacerPx: 0, bottomSpacerPx: 0 };
  }
  const safeRowHeight = rowHeight > 0 && Number.isFinite(rowHeight) ? rowHeight : VIRTUAL_DEFAULT_ROW_HEIGHT;
  const safeViewport = viewportHeight > 0 && Number.isFinite(viewportHeight)
    ? viewportHeight
    : VIRTUAL_DEFAULT_VIEWPORT_HEIGHT;
  const safeScrollTop = Math.max(0, Number.isFinite(scrollTop) ? scrollTop : 0);
  const firstVisible = Math.floor(safeScrollTop / safeRowHeight);
  const visibleCount = Math.max(1, Math.ceil(safeViewport / safeRowHeight));
  const start = Math.max(0, Math.min(totalEntries - 1, firstVisible - overscan));
  const end = Math.min(totalEntries, firstVisible + visibleCount + overscan);
  return {
    start,
    end,
    topSpacerPx: start * safeRowHeight,
    bottomSpacerPx: Math.max(0, totalEntries - end) * safeRowHeight,
  };
}

/** Computes the `scrollTop` needed to reveal `entryIndex` within the virtualized listbox viewport. */
export function computeVirtualScrollTopForEntry(
  entryIndex: number,
  currentScrollTop: number,
  viewportHeight: number,
  rowHeight: number,
): number | null {
  if (entryIndex < 0) return null;
  const safeRowHeight = rowHeight > 0 && Number.isFinite(rowHeight) ? rowHeight : VIRTUAL_DEFAULT_ROW_HEIGHT;
  const safeViewport = viewportHeight > 0 && Number.isFinite(viewportHeight)
    ? viewportHeight
    : VIRTUAL_DEFAULT_VIEWPORT_HEIGHT;
  const rowTop = entryIndex * safeRowHeight;
  const rowBottom = rowTop + safeRowHeight;
  if (rowTop < currentScrollTop) return rowTop;
  if (rowBottom > currentScrollTop + safeViewport) return Math.max(0, rowBottom - safeViewport);
  return null;
}
