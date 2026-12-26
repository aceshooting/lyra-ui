import { OwnedTimeout } from '../../../internal/owned-timer.js';
import type { LyraTreeNodeData } from './tree-types.js';

/** Long enough to stay out of a mount or a disclosure change, short enough for a keyboard shortcut. */
const BUILD_DELAY_MS = 150;

interface FindRow { readonly nodeId: string; readonly item: LyraTreeNodeData }

/**
 * Keeps the text of unmounted rows available to the browser's find-in-page. Each such row has one
 * `hidden="until-found"` element: it has no box, no style work and no accessibility node, and the
 * browser reports a match in it with `beforematch`, which scrolls the real row into the window.
 * Browsers without that feature get no elements.
 */
export class TreeFindText {
  private _container?: HTMLElement;
  private readonly entries = new Map<string, { element: HTMLElement; item: LyraTreeNodeData }>();
  private readonly elementIds = new WeakMap<Element, string>();
  private readonly timer: OwnedTimeout;

  constructor(host: HTMLElement, private readonly reveal: (id: string) => number | undefined) {
    this.timer = new OwnedTimeout(host);
  }

  get container(): HTMLElement | undefined {
    return this._container;
  }

  set container(next: HTMLElement | undefined) {
    if (this._container === next) return;
    this._container?.removeEventListener('beforematch', this.handleBeforeMatch, true);
    this._container = next;
    if (next && 'onbeforematch' in next) {
      next.addEventListener('beforematch', this.handleBeforeMatch, true);
    }
  }

  schedule(rows: () => readonly FindRow[], mounted: (row: FindRow) => boolean): void {
    this.timer.schedule(BUILD_DELAY_MS, () => this.build(rows(), mounted));
  }

  cancel(): void { this.timer.cancel(); }

  clear(): void {
    this.cancel();
    for (const { element } of this.entries.values()) element.remove();
    this.entries.clear();
  }

  setMounted(id: string, mounted: boolean): void {
    const element = this.entries.get(id)?.element;
    if (element) this.mark(element, mounted);
  }

  /** A mounted row is found by its own text, so its copy here is plainly hidden. */
  private mark(element: HTMLElement, mounted: boolean): void {
    element.setAttribute('hidden', mounted ? '' : 'until-found');
  }

  private build(rows: readonly FindRow[], mounted: (row: FindRow) => boolean): void {
    const container = this._container;
    if (!container || !('onbeforematch' in container)) return;
    const live = new Set<string>();
    let next = container.firstElementChild;
    for (const row of rows) {
      live.add(row.nodeId);
      let entry = this.entries.get(row.nodeId);
      if (!entry || entry.item !== row.item) {
        const element = entry?.element ?? container.ownerDocument.createElement('div');
        const { label, description, badges } = row.item;
        element.textContent = [label, description, ...(badges ?? []).map((badge) => badge.text)].filter(Boolean).join(' ');
        this.elementIds.set(element, row.nodeId);
        entry = { element, item: row.item };
        this.entries.set(row.nodeId, entry);
      }
      this.mark(entry.element, mounted(row));
      if (entry.element === next) next = next.nextElementSibling;
      else container.insertBefore(entry.element, next);
    }
    for (const [id, { element }] of this.entries) {
      if (live.has(id)) continue;
      element.remove();
      this.entries.delete(id);
    }
  }

  private readonly handleBeforeMatch = (event: Event): void => {
    const target = event.target as HTMLElement | null;
    if (!target || target.parentNode !== this._container) return;
    const id = this.elementIds.get(target);
    if (id !== undefined) this.onMatch(id, target);
  };

  /** The browser scrolls to the matching element next, so that has to stand where the row will. */
  private onMatch(id: string, element: HTMLElement): void {
    const offset = this.reveal(id);
    if (offset !== undefined) element.style.insetBlockStart = `${offset}px`;
  }
}
