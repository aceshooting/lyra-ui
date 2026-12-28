import { normalizeLabel } from '../../../internal/accessible-name.js';
import type { EmojiPickerGroup, EmojiPickerItem } from './emoji-types.js';

export interface VirtualEmojiRow {
  heading: EmojiPickerGroup;
  group?: EmojiPickerGroup;
  startIndex: number;
  items: readonly EmojiPickerItem[];
}

export interface EmojiVirtualBatchEntry {
  read: () => void;
  write: () => void;
}

const sharedFlatItems = new WeakMap<readonly EmojiPickerGroup[], readonly EmojiPickerItem[]>();
const sharedVirtualRows = new WeakMap<readonly EmojiPickerGroup[], Map<number, VirtualEmojiRow[]>>();
const emojiVirtualBatchesByWindow = new WeakMap<Window, Set<EmojiVirtualBatchEntry>>();

export function sharedUnfilteredItems(groups: readonly EmojiPickerGroup[]): readonly EmojiPickerItem[] {
  let shared = sharedFlatItems.get(groups);
  if (!shared) {
    shared = Object.freeze(groups.flatMap((group) => group.emojis));
    sharedFlatItems.set(groups, shared);
  }
  return shared;
}

export function buildVirtualRows(groups: readonly EmojiPickerGroup[], columns: number): VirtualEmojiRow[] {
  let startIndex = 0;
  const rows: VirtualEmojiRow[] = [];
  for (const group of groups) {
    for (let offset = 0; offset < group.emojis.length; offset += columns) {
      const items = group.emojis.slice(offset, offset + columns);
      rows.push({
        heading: group,
        group: offset === 0 ? group : undefined,
        startIndex,
        items,
      });
      startIndex += items.length;
    }
  }
  return rows;
}

export function sharedUnfilteredVirtualRows(
  groups: readonly EmojiPickerGroup[],
  columns: number,
): VirtualEmojiRow[] {
  let byCols = sharedVirtualRows.get(groups);
  if (!byCols) {
    byCols = new Map();
    sharedVirtualRows.set(groups, byCols);
  }
  let rows = byCols.get(columns);
  if (!rows) {
    rows = buildVirtualRows(groups, columns);
    byCols.set(columns, rows);
  }
  return rows;
}

export function scheduleEmojiVirtualBatch(
  host: HTMLElement,
  entry: EmojiVirtualBatchEntry,
): (() => void) | undefined {
  const view = host.ownerDocument.defaultView;
  if (!view) return undefined;
  let batch = emojiVirtualBatchesByWindow.get(view);
  if (!batch) {
    batch = new Set();
    emojiVirtualBatchesByWindow.set(view, batch);
    view.queueMicrotask(() => {
      const pending = emojiVirtualBatchesByWindow.get(view);
      emojiVirtualBatchesByWindow.delete(view);
      if (!pending) return;
      // Strict read-then-write split: all sibling pickers measure in one layout pass, then patch DOM.
      for (const item of pending) item.read();
      for (const item of pending) item.write();
    });
  }
  batch.add(entry);
  return () => {
    emojiVirtualBatchesByWindow.get(view)?.delete(entry);
  };
}

/** The windowed row holding option `index` (rows ascend and are never empty), or `-1`. */
export function findVirtualRowIndex(rows: readonly VirtualEmojiRow[], index: number): number {
  let low = 0;
  let high = rows.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    const row = rows[middle]!;
    if (row.startIndex + row.items.length - 1 < index) low = middle + 1;
    else high = middle;
  }
  return low < rows.length && rows[low]!.startIndex <= index ? low : -1;
}

// Both the recycled and hydrated grids keep the active option mounted outside the window.
export function virtualRowIndices(rows: readonly VirtualEmojiRow[], start: number, end: number, activeIndex: number): number[] {
  const indices: number[] = [];
  const active = findVirtualRowIndex(rows, activeIndex);
  if (active >= 0 && active < start) indices.push(active);
  for (let index = start; index < end; index += 1) indices.push(index);
  if (active >= end) indices.push(active);
  return indices;
}

export interface VirtualRowSyncParams {
  rows: readonly VirtualEmojiRow[];
  rowHeight: number;
  scrollTop: number;
  viewportHeight: number;
  total: number;
  activeIndex: number;
  selectedIndex: number;
  disabled: boolean;
  gridId: string;
  groupLabel: (group: EmojiPickerGroup) => string;
}

interface PooledVirtualRow {
  rowEl: HTMLDivElement;
  labelEl: HTMLDivElement;
  itemsEl: HTMLDivElement;
  buttons: HTMLButtonElement[];
  rowIndex: number;
  row?: VirtualEmojiRow;
  headingLabel: string;
  isGroupLabel: boolean;
  transformY: number;
}

/**
 * Recycled imperative DOM pool for `<lr-emoji-picker>`'s virtualized grid.
 *
 * Replaces Lit's per-button template instances and comment markers inside `[part="virtual-spacer"]`
 * with direct DOM nodes reused in place across scroll and filter updates, cutting per-button DOM
 * nodes from ~7 to 2 (`<button>` + text) and eliminating per-button Lit Part/Directive allocations.
 * All dynamic styles go through CSSOM `style.setProperty()` for `style-src` CSP safety.
 */
export class EmojiVirtualRowPool {
  constructor(_host?: unknown) {}
  private spacer?: HTMLElement;
  private spacerHeight = -1;
  private mounted = new Map<number, PooledVirtualRow>();

  clear(): void {
    for (const entry of this.mounted.values()) entry.rowEl.remove();
    this.mounted.clear();
    this.spacer = undefined;
    this.spacerHeight = -1;
  }

  syncDisabled(disabled: boolean): void {
    for (const entry of this.mounted.values()) {
      for (const button of entry.buttons) {
        if (button.disabled !== disabled) button.disabled = disabled;
      }
    }
  }

  sync(spacer: HTMLElement, params: VirtualRowSyncParams): number {
    const {
      rows,
      rowHeight,
      viewportHeight,
      total,
      activeIndex,
      selectedIndex,
      disabled,
      gridId,
      groupLabel,
    } = params;

    if (this.spacer !== spacer) {
      this.mounted.clear();
      this.spacer = spacer;
      this.spacerHeight = -1;
    }

    const totalHeight = rows.length * rowHeight;
    if (this.spacerHeight !== totalHeight) {
      spacer.style.setProperty('block-size', `${totalHeight}px`);
      this.spacerHeight = totalHeight;
    }

    const clampedScrollTop = Math.max(0, Math.min(params.scrollTop, totalHeight - viewportHeight));
    const overscan = clampedScrollTop > 0 ? 1 : 0;
    const start = Math.max(0, Math.floor(clampedScrollTop / rowHeight) - overscan);
    const end = Math.min(rows.length, Math.ceil((clampedScrollTop + viewportHeight) / rowHeight) + overscan);

    const desiredIndices = virtualRowIndices(rows, start, end, activeIndex);

    const desiredSet = new Set(desiredIndices);
    const reusable: PooledVirtualRow[] = [];
    for (const [index, entry] of this.mounted) {
      if (!desiredSet.has(index)) {
        reusable.push(entry);
        this.mounted.delete(index);
      }
    }

    const doc = spacer.ownerDocument;
    const ordered: PooledVirtualRow[] = [];
    for (const rowIndex of desiredIndices) {
      const row = rows[rowIndex]!;
      let entry = this.mounted.get(rowIndex);
      if (!entry) {
        entry = reusable.pop() ?? this.createRow(doc);
        entry.rowIndex = rowIndex;
        this.mounted.set(rowIndex, entry);
      }
      this.updateRow(
        doc,
        entry,
        row,
        rowIndex,
        rowHeight,
        total,
        activeIndex,
        selectedIndex,
        disabled,
        gridId,
        groupLabel,
      );
      ordered.push(entry);
    }

    for (const unused of reusable) unused.rowEl.remove();

    // Place each row only when not already in position: `insertBefore()` in place drops focus.
    let cursor = spacer.firstElementChild;
    for (const entry of ordered) {
      if (entry.rowEl === cursor) {
        cursor = cursor.nextElementSibling;
      } else {
        spacer.insertBefore(entry.rowEl, cursor);
      }
    }

    return clampedScrollTop;
  }

  private createRow(doc: Document): PooledVirtualRow {
    const rowEl = doc.createElement('div');
    rowEl.setAttribute('part', 'virtual-row');
    rowEl.setAttribute('role', 'group');
    const labelEl = doc.createElement('div');
    labelEl.setAttribute('part', 'virtual-label');
    labelEl.setAttribute('aria-hidden', 'true');
    const itemsEl = doc.createElement('div');
    itemsEl.setAttribute('part', 'virtual-items');
    rowEl.append(labelEl, itemsEl);
    return {
      rowEl,
      labelEl,
      itemsEl,
      buttons: [],
      rowIndex: -1,
      headingLabel: '',
      isGroupLabel: false,
      transformY: -1,
    };
  }

  private updateRow(
    doc: Document,
    entry: PooledVirtualRow,
    row: VirtualEmojiRow,
    rowIndex: number,
    rowHeight: number,
    total: number,
    activeIndex: number,
    selectedIndex: number,
    disabled: boolean,
    gridId: string,
    groupLabel: (group: EmojiPickerGroup) => string,
  ): void {
    const headingText = groupLabel(row.heading);
    if (entry.headingLabel !== headingText) {
      entry.rowEl.setAttribute('aria-label', headingText);
      entry.headingLabel = headingText;
    }

    const transformY = rowIndex * rowHeight;
    if (entry.transformY !== transformY) {
      entry.rowEl.style.setProperty('transform', `translateY(${transformY}px)`);
      entry.transformY = transformY;
    }

    const rowGroup = row.group;
    if (rowGroup !== undefined) {
      if (!entry.isGroupLabel) {
        entry.labelEl.setAttribute('part', 'group-label');
        entry.labelEl.removeAttribute('aria-hidden');
        entry.isGroupLabel = true;
      }
      const groupText = rowGroup === row.heading ? headingText : groupLabel(rowGroup);
      if (entry.labelEl.textContent !== groupText) entry.labelEl.textContent = groupText;
    } else if (entry.isGroupLabel) {
      entry.labelEl.setAttribute('part', 'virtual-label');
      entry.labelEl.setAttribute('aria-hidden', 'true');
      entry.labelEl.textContent = '';
      entry.isGroupLabel = false;
    }

    const { items, startIndex } = row;
    const { buttons, itemsEl } = entry;
    const itemCount = items.length;
    const totalText = String(total);

    while (buttons.length > itemCount) {
      buttons.pop()!.remove();
    }

    const sameRowData = entry.row === row;
    entry.row = row;

    for (let offset = 0; offset < itemCount; offset += 1) {
      const item = items[offset]!;
      const itemIndex = startIndex + offset;
      const existing = buttons[offset];
      const fresh = existing === undefined;
      let button: HTMLButtonElement;
      if (fresh) {
        button = doc.createElement('button');
        button.type = 'button';
        button.setAttribute('part', 'emoji');
        button.setAttribute('role', 'option');
        buttons.push(button);
        itemsEl.append(button);
      } else {
        button = existing;
      }

      if (fresh || !sameRowData) {
        const id = `${gridId}-item-${itemIndex}`;
        if (button.id !== id) button.id = id;
        const indexText = String(itemIndex);
        if (button.dataset['index'] !== indexText) button.dataset['index'] = indexText;
        if (button.getAttribute('aria-posinset') !== String(itemIndex + 1)) {
          button.setAttribute('aria-posinset', String(itemIndex + 1));
        }
        const label = normalizeLabel(item.name);
        if (label !== undefined) {
          if (button.getAttribute('aria-label') !== label) button.setAttribute('aria-label', label);
        } else if (button.hasAttribute('aria-label')) {
          button.removeAttribute('aria-label');
        }
        if (button.textContent !== item.emoji) button.textContent = item.emoji;
      }

      if (button.getAttribute('aria-setsize') !== totalText) {
        button.setAttribute('aria-setsize', totalText);
      }
      const isActive = itemIndex === activeIndex;
      const desiredTabIndex = isActive ? 0 : -1;
      if (button.tabIndex !== desiredTabIndex) button.tabIndex = desiredTabIndex;
      if (button.hasAttribute('data-active') !== isActive) {
        button.toggleAttribute('data-active', isActive);
      }
      const selectedText = itemIndex === selectedIndex ? 'true' : 'false';
      if (button.getAttribute('aria-selected') !== selectedText) {
        button.setAttribute('aria-selected', selectedText);
      }
      if (button.disabled !== disabled) button.disabled = disabled;
    }
  }
}
