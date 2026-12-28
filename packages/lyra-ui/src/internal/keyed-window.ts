import { html, nothing, type TemplateResult } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import type { RowWindow } from './row-window.js';
import { styleMap } from './style-map.js';

const LIST_END = Symbol('list-end');
const SPACER_START = Symbol('start');
const SPACER_END = Symbol('end');

/**
 * `repeat()` for a window of a longer list. Moving an element drops its focus, and `repeat()` moves the first
 * old item when it becomes the last new one, although the order is the same: a focused row that stays mounted
 * while the window jumps past it. An end entry with a new key every time never pairs with an item, so only
 * items whose order changed move.
 */
export function repeatWindow<T>(items: readonly T[], key: (item: T) => unknown, template: (item: T) => unknown): unknown {
  return repeat<T | typeof LIST_END>(
    [...items, LIST_END],
    (item) => (item === LIST_END ? Symbol() : key(item as T)),
    (item) => (item === LIST_END ? nothing : template(item as T)),
  );
}

export interface WindowedRows {
  readonly window: RowWindow;
  readonly count: number;
  /** Block offset of a row in pixels; at `count`, the size of the whole list. */
  readonly offsetOf: (index: number) => number;
  readonly keyOf: (index: number) => unknown;
  readonly row: (index: number) => TemplateResult;
}

/**
 * The rows of a window and its pinned row, each at its own place in one keyed list, with spacers for the others.
 * A spacer beside the pinned row is new every time: paired with the one beside another pinned row, it would move rows.
 */
export function renderWindowedRows({ window, count, offsetOf, keyOf, row }: WindowedRows): TemplateResult {
  const { start, endExclusive: end, pinned } = window;
  const entries: { readonly key: unknown; readonly content: () => TemplateResult }[] = [];
  const spacer = (key: symbol, from: number, to: number): void => {
    const size = offsetOf(to) - offsetOf(from);
    if (size <= 0) return;
    entries.push({
      key,
      content: () => html`<div class="virtual-spacer" aria-hidden="true" role="presentation" style=${styleMap({ 'block-size': `${size}px` })}></div>`,
    });
  };
  const rows = (from: number, to: number): void => {
    for (let index = from; index < to; index += 1) entries.push({ key: keyOf(index), content: () => row(index) });
  };
  const before = pinned !== undefined && pinned < start;
  const after = pinned !== undefined && pinned >= end;
  spacer(SPACER_START, 0, before ? pinned : start);
  if (before) {
    rows(pinned, pinned + 1);
    spacer(Symbol(), pinned + 1, start);
  }
  rows(start, end);
  if (after) {
    spacer(Symbol(), end, pinned);
    rows(pinned, pinned + 1);
  }
  spacer(SPACER_END, after ? pinned + 1 : end, count);
  return html`${repeatWindow(entries, (entry) => entry.key, (entry) => entry.content())}`;
}
