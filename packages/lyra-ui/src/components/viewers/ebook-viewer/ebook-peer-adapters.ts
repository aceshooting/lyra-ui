import { getOwnDataDescriptor, getInheritedPropertyDescriptor, isObjectValue, MISSING_OWN_DATA_DESCRIPTOR, UNSAFE_OWN_DATA_DESCRIPTOR, readOwnArrayLength } from '../../../internal/data-descriptors.js';
import { styles } from './ebook-viewer.styles.js';
import { ViewerSearchWorkBudget } from '../viewer-search-limits.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';
import type { EbookTocItem } from './ebook-viewer.class.js';

// Validates what the ebook engine returns and projects it into plain records.

/** One `search()` match: the CFI epub.js's own `item.find()` resolved it to, and the surrounding
 *  excerpt it reported alongside that CFI. */
export interface EbookSearchMatch {
  cfi: string;
  excerpt: string;
}

const MAX_TOC_ITEMS = 10_000;

const MAX_TOC_DEPTH = 100;

const MAX_SEARCH_SPINE_ITEMS = 1_000;

const MAX_FIND_RESULTS = 10_000;

export interface SafeEpubBook {
  readonly ready: Promise<void>;
  readonly spine?: unknown;
  readonly load?: (...args: unknown[]) => unknown;
  getNavigation(): unknown;
  renderTo(element: Element, options?: Record<string, unknown>): unknown;
  destroy(): void;
}

interface SafeEpubAnnotations {
  highlight(
    cfi: string,
    data: Record<string, unknown>,
    callback?: (() => void) | undefined,
    className?: string,
    styles?: Record<string, unknown>,
  ): unknown;
  remove(cfi: string, type: string): void;
}

export interface SafeEpubRendition {
  readonly annotations: SafeEpubAnnotations;
  display(target?: string): Promise<void>;
  prev(): Promise<void>;
  next(): Promise<void>;
  on(
    type: 'relocated' | 'selected',
    callback: ((location: unknown) => void) | ((cfiRange: string, contents: unknown) => void),
  ): void;
}

interface SafeEpubSpineItem {
  load(request?: unknown): unknown;
  find(query: string): unknown;
  unload(): void;
}

interface FindResultProjection {
  readonly matches: readonly EbookSearchMatch[];
  readonly exact: boolean;
}

interface TocWorkBudget {
  positions: number;
  nodes: number;
  readonly seen: WeakSet<object>;
}

/** Resolves an own/inherited data descriptor without invoking a peer getter. An accessor shadows
 * farther prototypes just as normal property lookup would, but fails closed at the boundary. */
function inheritedDataDescriptor(value: object, key: PropertyKey): PropertyDescriptor | undefined {
  const descriptor = getInheritedPropertyDescriptor(value, key);
  return descriptor && 'value' in descriptor ? descriptor : undefined;
}

export function inheritedDataValue(value: unknown, key: PropertyKey): unknown {
  return isObjectValue(value) ? inheritedDataDescriptor(value, key)?.value : undefined;
}

export function savedCallable(value: unknown, key: PropertyKey): ((...args: unknown[]) => unknown) | undefined {
  if (!isObjectValue(value)) return undefined;
  const candidate = inheritedDataDescriptor(value, key)?.value;
  if (typeof candidate !== 'function') return undefined;
  return (...args: unknown[]) => Reflect.apply(candidate, value, args);
}

function savedThenable(value: unknown): Promise<void> | undefined {
  const then = savedCallable(value, 'then');
  if (!then) return undefined;
  return new Promise<void>((resolve, reject) => {
    try {
      // Deliberately discard the fulfillment value. Passing a hostile peer result straight to a
      // native Promise resolver would assimilate it by reading `.then` before a descriptor-safe
      // projection has a chance to inspect it.
      then(() => resolve(), reject);
    } catch (error) {
      reject(error);
    }
  });
}

function taskFrom(call: (...args: unknown[]) => unknown, ...args: unknown[]): Promise<void> {
  try {
    return savedThenable(call(...args)) ?? Promise.resolve();
  } catch (error) {
    return Promise.reject(error);
  }
}

/** Settles with `ready`, or rejects with epub.js's `openFailed` error: a book whose archive or
 *  package document cannot be read reports only that event and never settles `ready`. */
function readyOrOpenFailed(value: object, ready: Promise<void>): Promise<void> {
  const on = savedCallable(value, 'on');
  if (!on) return ready;
  const off = savedCallable(value, 'off');
  const settled = new Promise<void>((resolve, reject) => {
    const detach = (): void => {
      try { off?.('openFailed', failed); } catch { /* Detaching an optional listener cannot fail the load. */ }
    };
    const failed = (error: unknown): void => {
      detach();
      reject(error instanceof Error ? error : new Error('The EPUB could not be opened.'));
    };
    try {
      on('openFailed', failed);
    } catch {
      // A peer without a working event API still settles through `ready`.
    }
    ready.then(() => { detach(); resolve(); }, (error: unknown) => { detach(); reject(error); });
  });
  // A load that never reaches its `await` (an earlier peer failure) must not leave this unhandled.
  settled.catch(() => undefined);
  return settled;
}

/** Captures mandatory book capabilities once, and captures optional navigation only after
 * `ready` settles, when epub.js has finished loading its navigation document. */
export function normalizeBook(value: unknown): SafeEpubBook | undefined {
  if (!isObjectValue(value)) return undefined;
  const peerReady = savedThenable(inheritedDataValue(value, 'ready'));
  const renderTo = savedCallable(value, 'renderTo');
  const destroy = savedCallable(value, 'destroy');
  if (!peerReady || !renderTo || !destroy) return undefined;
  const ready = readyOrOpenFailed(value, peerReady);
  let navigationCaptured = false;
  let navigation: unknown;
  const getNavigation = (): unknown => {
    if (!navigationCaptured) {
      navigationCaptured = true;
      navigation = inheritedDataValue(value, 'navigation');
    }
    return navigation;
  };
  const spine = inheritedDataValue(value, 'spine');
  const load = savedCallable(value, 'load');
  return Object.freeze({
    ready,
    ...(spine === undefined ? {} : { spine }),
    ...(load === undefined ? {} : { load }),
    getNavigation,
    renderTo: (element: Element, options?: Record<string, unknown>) => renderTo(element, options),
    destroy: () => { void destroy(); },
  });
}

/** Captures the mandatory rendition/annotation capabilities once, before any callback is wired. */
export function normalizeRendition(value: unknown): SafeEpubRendition | undefined {
  if (!isObjectValue(value)) return undefined;
  const display = savedCallable(value, 'display');
  const prev = savedCallable(value, 'prev');
  const next = savedCallable(value, 'next');
  const on = savedCallable(value, 'on');
  const annotationsValue = inheritedDataValue(value, 'annotations');
  const highlight = savedCallable(annotationsValue, 'highlight');
  const remove = savedCallable(annotationsValue, 'remove');
  if (!display || !prev || !next || !on || !highlight || !remove) return undefined;
  return Object.freeze({
    display: (target?: string) => taskFrom(display, target),
    prev: () => taskFrom(prev),
    next: () => taskFrom(next),
    on: (
      type: 'relocated' | 'selected',
      callback: ((location: unknown) => void) | ((cfiRange: string, contents: unknown) => void),
    ) => {
      void on(type, callback);
    },
    annotations: Object.freeze({
      highlight: (
        cfi: string,
        data: Record<string, unknown>,
        callback?: (() => void) | undefined,
        className?: string,
        styles?: Record<string, unknown>,
      ) => highlight(cfi, data, callback, className, styles),
      remove: (cfi: string, type: string) => { void remove(cfi, type); },
    }),
  });
}

function normalizeSpineItem(value: unknown): SafeEpubSpineItem | undefined {
  const load = savedCallable(value, 'load');
  const find = savedCallable(value, 'find');
  const unload = savedCallable(value, 'unload');
  if (!load || !find || !unload) return undefined;
  return Object.freeze({
    load: (request?: unknown) => load(request),
    find: (query: string) => find(query),
    unload: () => { void unload(); },
  });
}

export function projectSpineItems(book: SafeEpubBook): { readonly items: readonly SafeEpubSpineItem[]; readonly exact: boolean } {
  const spineItems = inheritedDataValue(book.spine, 'spineItems');
  if (!isRuntimeArray(spineItems)) return Object.freeze({ items: Object.freeze([]), exact: spineItems === undefined });
  const length = readOwnArrayLength(spineItems);
  if (length === undefined) return Object.freeze({ items: Object.freeze([]), exact: false });
  const items: SafeEpubSpineItem[] = [];
  let exact = length <= MAX_SEARCH_SPINE_ITEMS;
  const count = Math.min(length, MAX_SEARCH_SPINE_ITEMS);
  for (let index = 0; index < count; index += 1) {
    const descriptor = getOwnDataDescriptor(spineItems, String(index));
    if (descriptor === MISSING_OWN_DATA_DESCRIPTOR || descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) {
      exact = false;
      continue;
    }
    const item = normalizeSpineItem(descriptor.value);
    if (!item) {
      exact = false;
      continue;
    }
    items.push(item);
  }
  return Object.freeze({ items: Object.freeze(items), exact });
}

/** Projects one peer `find()` result prefix through own data descriptors. Invalid/holey/capped
 * positions make an externally reported count inexact, but never discard a later valid sibling. */
export function projectFindResults(value: unknown, work: ViewerSearchWorkBudget): FindResultProjection {
  if (!isRuntimeArray(value)) return Object.freeze({ matches: Object.freeze([]), exact: false });
  const length = readOwnArrayLength(value);
  if (length === undefined) return Object.freeze({ matches: Object.freeze([]), exact: false });
  const matches: EbookSearchMatch[] = [];
  let exact = length <= MAX_FIND_RESULTS;
  const count = Math.min(length, MAX_FIND_RESULTS);
  for (let index = 0; index < count; index += 1) {
    const descriptor = getOwnDataDescriptor(value, String(index));
    if (descriptor === MISSING_OWN_DATA_DESCRIPTOR || descriptor === UNSAFE_OWN_DATA_DESCRIPTOR || !isObjectValue(descriptor.value)) {
      exact = false;
      continue;
    }
    const cfi = getOwnDataDescriptor(descriptor.value, 'cfi');
    const excerpt = getOwnDataDescriptor(descriptor.value, 'excerpt');
    if (
      cfi === MISSING_OWN_DATA_DESCRIPTOR
      || cfi === UNSAFE_OWN_DATA_DESCRIPTOR
      || typeof cfi.value !== 'string'
    ) {
      exact = false;
      continue;
    }
    // Charge raw strings before trimming or retaining them. An over-budget CFI is skipped without
    // draining the shared budget, so a later bounded sibling can still be used.
    if (!work.canConsume(cfi.value) || !work.consume(cfi.value) || cfi.value.trim() === '') {
      exact = false;
      continue;
    }
    let excerptValue = '';
    if (excerpt !== MISSING_OWN_DATA_DESCRIPTOR) {
      if (excerpt === UNSAFE_OWN_DATA_DESCRIPTOR || typeof excerpt.value !== 'string') {
        exact = false;
      } else if (!work.canConsume(excerpt.value) || !work.consume(excerpt.value)) {
        exact = false;
      } else {
        excerptValue = excerpt.value;
      }
    }
    matches.push({
      cfi: cfi.value,
      excerpt: excerptValue,
    });
  }
  return Object.freeze({ matches: Object.freeze(matches), exact });
}

function pushTocEntries(
  value: unknown,
  level: number,
  budget: TocWorkBudget,
  stack: Array<{ readonly value: unknown; readonly level: number }>,
): void {
  if (!isRuntimeArray(value) || budget.positions >= MAX_TOC_ITEMS) return;
  const length = readOwnArrayLength(value);
  if (length === undefined) return;
  const count = Math.min(length, MAX_TOC_ITEMS - budget.positions);
  for (let index = count - 1; index >= 0; index -= 1) {
    budget.positions += 1;
    const descriptor = getOwnDataDescriptor(value, String(index));
    if (descriptor === MISSING_OWN_DATA_DESCRIPTOR || descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) continue;
    stack.push({ value: descriptor.value, level });
  }
}

/** Bounded non-recursive navigation projection. Its single position/node budget covers every
 * nested child list, so a deep/cyclic optional TOC cannot grow work beyond 10,000 observations. */
export function projectToc(value: unknown): readonly EbookTocItem[] {
  const budget: TocWorkBudget = { positions: 0, nodes: 0, seen: new WeakSet() };
  const stack: Array<{ readonly value: unknown; readonly level: number }> = [];
  pushTocEntries(value, 1, budget, stack);
  const items: EbookTocItem[] = [];
  while (stack.length > 0 && budget.nodes < MAX_TOC_ITEMS) {
    const current = stack.pop()!;
    if (!isObjectValue(current.value) || budget.seen.has(current.value)) continue;
    budget.seen.add(current.value);
    budget.nodes += 1;
    const href = getOwnDataDescriptor(current.value, 'href');
    const id = getOwnDataDescriptor(current.value, 'id');
    const label = getOwnDataDescriptor(current.value, 'label');
    const children = getOwnDataDescriptor(current.value, 'subitems');
    if (
      href !== MISSING_OWN_DATA_DESCRIPTOR
      && href !== UNSAFE_OWN_DATA_DESCRIPTOR
      && typeof href.value === 'string'
    ) {
      const idValue = id !== MISSING_OWN_DATA_DESCRIPTOR
        && id !== UNSAFE_OWN_DATA_DESCRIPTOR
        && typeof id.value === 'string'
        && id.value !== ''
        ? id.value
        : href.value;
      const labelValue = label !== MISSING_OWN_DATA_DESCRIPTOR
        && label !== UNSAFE_OWN_DATA_DESCRIPTOR
        && typeof label.value === 'string'
        ? label.value.trim()
        : '';
      items.push({ id: idValue, label: labelValue, href: href.value, level: current.level });
    }
    if (
      current.level < MAX_TOC_DEPTH
      && children !== MISSING_OWN_DATA_DESCRIPTOR
      && children !== UNSAFE_OWN_DATA_DESCRIPTOR
    ) {
      pushTocEntries(children.value, current.level + 1, budget, stack);
    }
  }
  return Object.freeze(items);
}
