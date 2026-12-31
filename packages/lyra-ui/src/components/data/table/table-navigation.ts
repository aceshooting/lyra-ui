import type { PropertyValues } from 'lit';
import { focusFirstAvailable, nextHostUpdateOpportunity } from '../../../internal/focus-navigation.js';
import { closestOf, matchesOf } from '../../../internal/safe-dom-read.js';
import { isElementNode, isHtmlElement, isShadowRoot } from '../../../internal/dom-guards.js';
import { ownRegistry } from '../../../internal/definition-registry.js';
import { isRtl } from '../../../internal/rtl.js';
import { finiteInteger } from '../../../internal/numbers.js';
import { activeElementIn, mayRestoreHostFocus, shadowFocusTarget } from '../../../internal/active-element.js';
import type { RovingItemStates } from '../../../internal/accessibility-exposure.js';
import { isRovingTargetAvailable, isRovingTargetEnabled, isRovingTargetFocusable } from '../../../internal/list-navigation.js';
import { FirstStopCheck } from '../../../internal/first-stop-check.js';
import { isRepeatedActivationKey, shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import {
  HEADER_CELL_SELECTOR, BODY_CELL_SELECTOR, normalizedEditTrigger, encodeKey, eventInteractiveTarget,
  type TableMoreFocusTarget, type TableRovingFocusSnapshot
} from './table-support.js';
import type { TableSurface, TableView } from './table-view.js';
// Registration of the composed `<lr-empty>` comes from `lr-table.ts`.
import type {} from '../../overlays/empty/empty.class.js';

export function elementWithAttribute(
  host: Pick<TableSurface<unknown>, 'ownerDocument' | 'renderRoot'>, selector: string, attribute: string, value: string
): HTMLElement | undefined {
  const root = host.renderRoot;
  const css = host.ownerDocument.defaultView?.CSS;
  if (css?.escape) return root.querySelector<HTMLElement>(`${selector}[${attribute}="${css.escape(value)}"]`) ?? undefined;
  return [...root.querySelectorAll<HTMLElement>(selector)].find(element => element.getAttribute(attribute) === value);
}

interface LoadingFocus { readonly snapshot: TableRovingFocusSnapshot; readonly holder: HTMLElement; used: boolean }

const EXPANSION_PROPERTIES = ['expandedRowKeys', 'expandedContent', 'canExpand', 'expansionMode'];

/** Roving tab stops and focus recovery for the header, row, and editable cell targets. */
export class TableNavigation<T> {
  constructor(
    private readonly host: TableSurface<T> & {
      readonly priorityColumnsVisible: boolean;
      readonly hasMore: boolean;
      readonly loading: boolean;
      readonly moreFocusTarget?: TableMoreFocusTarget<T, string | number>;
    },
    private readonly view: TableView<T>,
    private readonly actions: {
      stacked(): boolean;
      firstSelectedKey(): string | number | undefined;
      retainsRowsDuringLoad(): boolean;
      activateColumn(key: string): void;
      activateRow(key: string): void;
      startEditing(rowKey: string, columnKey: string): void;
    },
  ) {}

  /** Before header interaction, fall back to the first visible column. */
  #columnKey: string | null = null;
  get activeColKey(): string | null { return this.#columnKey; }
  set activeColKey(value: string | null) {
    this.#columnKey = value;
    this.#patchRovingTabStop(HEADER_CELL_SELECTOR, 'data-col-key', value);
  }
  /** Before row interaction, prefer the first selected key if visible, otherwise the first row. */
  #rowKey: string | null = null;
  get activeRowKey(): string | null { return this.#rowKey; }
  set activeRowKey(value: string | null) {
    this.#rowKey = value;
    this.#patchRovingTabStop('tbody tr[data-row-key]', 'data-row-key', value);
  }

  #patchRovingTabStop(selector: string, attribute: string, value: string | null): void {
    const next = value === null ? null : elementWithAttribute(this.host, selector, attribute, value);
    if (!next) return;
    const previous = this.host.renderRoot.querySelector<HTMLElement>(`${selector}[tabindex="0"]`);
    if (previous && previous !== next) previous.tabIndex = -1;
    next.tabIndex = 0;
  }

  /** Resolve the captured key before render so the new tab stop is ready when focus returns. */
  #rovingFocusSnapshot: TableRovingFocusSnapshot | null = null;
  /** Row focus that a load displaced, until the load ends or the reader does something at `holder`. */
  #loadingFocus: LoadingFocus | null = null;
  /** Focus held inside the grid as a row update starts; it moves to the empty state if the grid goes. */
  #gridFocusBeforeUpdate: Element | null = null;
  /** Snapshot captured when `hasMore` hides `[part='more-button']` while it owns focus. */
  #moreButtonFocusSnapshot: { readonly element: HTMLElement; readonly previousRowTokens: ReadonlySet<string> } | null = null;
  /** Pre-append row tokens remembered while `[part='more-button']` holds focus across a two-step load. */
  #morePreAppendTokens: ReadonlySet<string> | null = null;

  rehomeColumn(headers?: HTMLElement[]): void {
    if (this.activeColKey === null) return;
    const visible = headers ?? this.visibleHeaders();
    if (visible.length === 0) return;
    if (!visible.some((header) => header.dataset['colKey'] === this.activeColKey)) {
      // The selector requires data-col-key and the array is nonempty.
      this.activeColKey = visible[0]!.dataset['colKey']!;
    }
  }

  /** The header that owns the header row's `tabindex="0"`. Event handlers pass nothing and read
   *  live layout (`visibleHeaders()`); `render()` passes `displayedColumnKeys()`, which derives the
   *  same answer from this element's own priority-hide markers without forcing a layout. */
  focusedColKey(displayed?: readonly string[]): string | null {
    const visibleKeys =
      displayed ??
      this.visibleHeaders()
        .map((el) => el.dataset['colKey'])
        .filter((key): key is string => key !== undefined && this.view.columnsByKey.has(key));
    if (this.activeColKey !== null && this.view.columnsByKey.has(this.activeColKey)) {
      if (visibleKeys.length === 0 || visibleKeys.includes(this.activeColKey)) return this.activeColKey;
    }
    return visibleKeys[0] ?? this.host.columns[0]?.key ?? null;
  }

  /** Column keys in header order, minus the priority tiers `[part='base']` currently hides (the
   *  markers `measurePriorities()` writes; `priorityColumnsVisible` overrides them). */
  displayedColumnKeys(): string[] {
    const base = this.host.renderRoot?.querySelector?.('[part="base"]');
    const hides = !this.host.priorityColumnsVisible && !this.actions.stacked();
    const hideLow = hides && Boolean(base?.hasAttribute('data-hide-priority-low'));
    const hideMedium = hides && Boolean(base?.hasAttribute('data-hide-priority-medium'));
    return this.host.columns
      .filter((col) => !(hideLow && col.priority === 'low') && !(hideMedium && col.priority === 'medium'))
      .map((col) => col.key);
  }

  /** The body row that currently owns `tabindex="0"`. */
  focusedRowKey(): string | null {
    if (this.activeRowKey !== null && this.view.rowsByKey.has(this.activeRowKey)) {
      return this.activeRowKey;
    }
    const selectedKey = this.actions.firstSelectedKey();
    const selected = selectedKey === undefined ? undefined : encodeKey(selectedKey);
    const first = this.view.renderedEntries()[0];
    const preferred = selected !== undefined && this.view.rowsByKey.has(selected) ? selected : first ? encodeKey(first.key) : null;
    const shown = this.#shownRow;
    return shown && shown.instead === preferred && this.view.rowsByKey.has(shown.key) ? shown.key : preferred;
  }

  /** Capture focus before keyed DOM moves. Nested controls and persistent editors own their focus
   * recovery. */
  #captureRovingFocus(changed: PropertyValues, active: Element | null): void {
    this.#rovingFocusSnapshot = null;
    if (!isHtmlElement(active)) return;

    if (changed.has('columns') && matchesOf(active, HEADER_CELL_SELECTOR)) {
      const headers = this.visibleHeaders();
      const key = active.dataset['colKey'];
      const index = headers.indexOf(active);
      if (key !== undefined && index >= 0) {
        this.#rovingFocusSnapshot = { kind: 'header', key, index, targetKey: null, element: active };
      }
      return;
    }

    const rowsChanged = this.view.rowsChanged(changed);
    if (!rowsChanged && !EXPANSION_PROPERTIES.some((name) => changed.has(name))) return;
    const snapshot = this.#snapshotRowFocus(active);
    // Expansion takes controls away, never a row or a data cell.
    if (rowsChanged || snapshot?.kind === 'control') this.#rovingFocusSnapshot = snapshot;
  }

  #snapshotRowFocus(active: HTMLElement): TableRovingFocusSnapshot | null {
    const cell = matchesOf(active, BODY_CELL_SELECTOR) ? active : null;
    const row = closestOf(active, 'tbody tr:is([data-row-key], [data-expanded-row-key])') as HTMLElement | null;
    if (!row || matchesOf(active, '[part="cell-editor"]')) return null;
    const key = row.dataset['rowKey'] ?? row.dataset['expandedRowKey']!;
    const index = this.#bodyRows().findIndex((candidate) => candidate.dataset['rowKey'] === key);
    if (index < 0) return null;
    if (active !== row && active !== cell) {
      return { kind: 'control', key, index, targetKey: null, element: active, counterpart: this.#counterpartOf(active, row), expanded: row.hasAttribute('data-expanded-row-key') };
    }
    const columnKey = cell?.dataset['colKey'];
    return cell && columnKey !== undefined
      ? { kind: 'cell', key, index, targetKey: null, element: active, columnKey }
      : { kind: 'row', key, index, targetKey: null, element: active };
  }

  #bodyRows(): HTMLElement[] {
    return [...this.host.renderRoot.querySelectorAll<HTMLElement>('tbody tr[data-row-key]')];
  }

  /** Finds the control of the same kind at the same place of the same column in another row. */
  #counterpartOf(control: HTMLElement, row: HTMLElement): (other: HTMLElement) => HTMLElement | undefined {
    const own = ([...row.children] as HTMLElement[]).find((cell) => cell.contains(control))!;
    const column = own.dataset['colKey'];
    const cellOf = (other: HTMLElement): HTMLElement | undefined => ([...other.children] as HTMLElement[]).find((cell) =>
      cell.dataset['colKey'] === column && (column !== undefined || cell.getAttribute('part') === own.getAttribute('part')));
    const kind = (element: Element): string => `${element.getAttribute('part')} ${element.getAttribute('class')}`;
    const wanted = kind(control);
    const alike = (cell: HTMLElement | undefined): HTMLElement[] =>
      [...(cell?.querySelectorAll<HTMLElement>(control.localName) ?? [])].filter((element) => kind(element) === wanted);
    const ordinal = alike(own).indexOf(control);
    return (other) => alike(cellOf(other))[ordinal];
  }

  /** Resolves the captured key against the new controlled collection before render, so the new
   * DOM immediately assigns `tabindex="0"` to the member `updated()` will focus. */
  resolveTarget(): void {
    const snapshot = this.#rovingFocusSnapshot;
    if (snapshot === null || snapshot.kind === 'control') return;
    // Exclude priority-hidden headers because display:none prevents focus.
    const keys = snapshot.kind === 'header' ? this.displayedColumnKeys() : [...this.view.rowsByKey.keys()];
    snapshot.targetKey = keys.includes(snapshot.key)
      ? snapshot.key
      : keys[Math.min(snapshot.index, keys.length - 1)] ?? null;
    if (snapshot.kind === 'header') this.activeColKey = snapshot.targetKey;
    else this.activeRowKey = snapshot.targetKey;
  }

  /** Restores only focus that the current render displaced. If another internal control or an
   * outside element owns focus now, the snapshot is discarded instead of stealing it back. */
  restoreFocus(): void {
    this.#checkStops();
    const snapshot = this.#rovingFocusSnapshot;
    this.#rovingFocusSnapshot = null;
    if (snapshot === null) return;

    if (!mayRestoreHostFocus(this.host, snapshot.element)) return;

    if (snapshot.kind === 'header') {
      const headers = this.visibleHeaders();
      const exact = headers.find((candidate) => candidate.dataset['colKey'] === snapshot.targetKey);
      this.#focusHeader(exact ?? headers[Math.min(snapshot.index, headers.length - 1)] ?? null);
      return;
    }
    if (snapshot.kind === 'control') {
      this.#restoreControlFocus(snapshot);
      return;
    }
    // A focused cell returns to the same cell when its row survived, else to the nearest row.
    if (snapshot.kind === 'cell' && snapshot.targetKey === snapshot.key && snapshot.columnKey !== undefined) {
      const cell = this.cellElementForToken(snapshot.key, snapshot.columnKey);
      if (cell && cell.offsetParent !== null) {
        this.activeRowKey = snapshot.key;
        cell.focus();
        if (shadowFocusTarget(this.host) === cell) return;
      }
    }
    this.focusRowNear(snapshot.targetKey, snapshot.index);
  }

  /** Counts the calls below; a later one replaces what an earlier one still waits for. */
  #controlRestores = 0;

  /** After a render moved, replaced, disabled or removed a focused control: the same control in its
   *  row or, without that row, in the nearest later and then earlier row, else the nearest row. */
  #restoreControlFocus({ element, key, index, counterpart, expanded, loaded }: TableRovingFocusSnapshot): void {
    const turn = ++this.#controlRestores;
    if (this.#holdsFocus(element)) return;
    const rows = this.#bodyRows();
    const own = rows.find((row) => row.dataset['rowKey'] === key);
    const panel = expanded && own ? elementWithAttribute(this.host, 'tbody tr[data-expanded-row-key]', 'data-expanded-row-key', key) : null;
    const places = expanded ? [panel] : own ? [own] : [...rows.slice(index), ...rows.slice(0, index).reverse()];
    for (const place of places) {
      if (!place || !focusFirstAvailable([counterpart!(place)])) continue;
      this.activeRowKey = place.dataset['rowKey'] ?? key;
      return;
    }
    if (loaded || !(expanded ? panel : own)) {
      this.focusRowNear(key, index);
      return;
    }
    // What replaced the control in its row, such as a confirmation, may still place the focus itself.
    const { ownerDocument } = this.host;
    void nextHostUpdateOpportunity(ownerDocument).then(() => nextHostUpdateOpportunity(ownerDocument)).then(() => {
      if (turn === this.#controlRestores && this.host.isConnected && !this.#holdsFocus(element) && mayRestoreHostFocus(this.host, element)) this.focusRowNear(key, index);
    });
  }

  #holdsFocus(control: HTMLElement): boolean {
    return shadowFocusTarget(this.host) === control && closestOf(control, 'tbody') !== null && !matchesOf(control, ':disabled');
  }

  #holdLoadingFocus(snapshot: TableRovingFocusSnapshot, holder: HTMLElement): void {
    const held: LoadingFocus = { snapshot, holder, used: false };
    this.#loadingFocus = held;
    for (const type of ['keydown', 'pointerdown']) holder.addEventListener(type, () => { held.used = true; }, { once: true });
  }

  /** The table itself takes a focus that has nowhere else to go; with a snapshot until a load ends. */
  #focusBase(snapshot?: TableRovingFocusSnapshot): void {
    const base = this.host.renderRoot.querySelector<HTMLElement>('[part="base"]');
    if (!base) return;
    if (base.tabIndex < 0) base.tabIndex = -1;
    base.focus({ preventScroll: true });
    if (snapshot) this.#holdLoadingFocus(snapshot, base);
  }

  /** Relocates focus cleanly when `hasMore` transitions from `true` to `false` while
   *  `[part='more-button']` holds focus, preventing focus from dropping to `document.body`. */
  relocateMoreButtonFocus(): void {
    const snapshot = this.#moreButtonFocusSnapshot;
    this.#moreButtonFocusSnapshot = null;
    if (!snapshot || this.host.hasMore) return;
    if (!mayRestoreHostFocus(this.host, snapshot.element)) return;

    const renderedEntries = this.view.renderedEntries();
    const addedEntries = renderedEntries.filter((entry) => !snapshot.previousRowTokens.has(entry.token));
    const addedRowKeys = Object.freeze(addedEntries.map((entry) => entry.key));
    const addedRows = Object.freeze(addedEntries.map((entry) => entry.row));

    const hasFocus = (candidate: HTMLElement): boolean => {
      if (shadowFocusTarget(this.host) === candidate) return true;
      return activeElementIn(candidate.getRootNode() as Document | ShadowRoot) === candidate;
    };

    const tryFocusElement = (candidate: HTMLElement | null | undefined): boolean => {
      if (!candidate || !candidate.isConnected) return false;
      if (candidate.matches('tbody tr[data-row-key]') && candidate.dataset['rowKey']) {
        this.activeRowKey = candidate.dataset['rowKey'];
      }
      candidate.focus({ preventScroll: true });
      if (hasFocus(candidate)) return true;
      if (candidate.tabIndex < 0) {
        candidate.tabIndex = -1;
        candidate.focus({ preventScroll: true });
        return hasFocus(candidate);
      }
      return false;
    };

    const focusScrollRegion = (): boolean => {
      const base = this.host.renderRoot.querySelector<HTMLElement>('[part="base"]');
      if (base) {
        if (base.tabIndex < 0) base.tabIndex = -1;
        base.focus({ preventScroll: true });
        if (shadowFocusTarget(this.host) === base) return true;
      }
      const grid = this.host.renderRoot.querySelector<HTMLElement>('[role="grid"]');
      if (grid) {
        if (grid.tabIndex < 0) grid.tabIndex = -1;
        grid.focus({ preventScroll: true });
        if (shadowFocusTarget(this.host) === grid) return true;
      }
      return false;
    };

    const target = this.host.moreFocusTarget;
    if (typeof target === 'function') {
      try {
        const resolved = target({ addedRowKeys, addedRows, table: this.host });
        if (isHtmlElement(resolved) && tryFocusElement(resolved)) return;
      } catch {
        // Fall through to built-in recovery if a consumer callback throws.
      }
    } else if (isHtmlElement(target)) {
      if (tryFocusElement(target)) return;
    } else if (target === 'scroll-region') {
      if (focusScrollRegion()) return;
    } else if (typeof target === 'string' && target !== 'first-new-row' && target.trim().length > 0) {
      try {
        const hostRoot = this.host.getRootNode();
        const matched =
          this.host.renderRoot.querySelector<HTMLElement>(target) ??
          (isShadowRoot(hostRoot) ? hostRoot.querySelector<HTMLElement>(target) : null) ??
          this.host.ownerDocument.querySelector<HTMLElement>(target);
        if (tryFocusElement(matched)) return;
      } catch {
        // Invalid selector falls through to built-in recovery.
      }
    }

    const states: RovingItemStates = new Map();
    for (const entry of addedEntries) {
      const row = this.rowElementForToken(entry.token);
      if (row && isRovingTargetAvailable(row, this.host, states) && tryFocusElement(row)) return;
    }

    const availableRows = this.#availableRows();
    const lastRow = this.#reachable(availableRows, availableRows.length - 1, -1, states);
    if (lastRow && tryFocusElement(lastRow)) return;

    if (focusScrollRegion()) return;
    this.#focusHeader(this.#reachable(this.visibleHeaders(), 0, 1, states));
  }

  /** Rows emptied under focus remove the whole grid (the no-rows state has no header to take it):
   *  focus moves to the empty state's heading, which becomes programmatically focusable. Focus the
   *  user moved anywhere else is left alone. */
  focusEmptyState(): void {
    if (this.#loadingFocus && mayRestoreHostFocus(this.host, null)) this.#focusBase(this.#loadingFocus.snapshot);
    const origin = this.#gridFocusBeforeUpdate;
    this.#gridFocusBeforeUpdate = null;
    if (!origin || this.view.canonicalRowEntries().length > 0 || this.host.renderRoot.querySelector('[role="grid"]')) return;
    const empty = this.host.renderRoot.querySelector<HTMLElementTagNameMap['lr-empty']>('[part="empty"]');
    if (!empty) {
      if (mayRestoreHostFocus(this.host, origin)) this.#focusBase();
      return;
    }
    const focus = (): void => {
      if (!this.host.isConnected || !empty.isConnected || this.host.renderRoot.querySelector('[role="grid"]') ||
        !mayRestoreHostFocus(this.host, origin)) return;
      const slotted = (empty.parentNode as Partial<HTMLSlotElement>).assignedElements?.()[0];
      const shown = (slotted ?? empty) as typeof empty;
      if (shown.focusHeading?.({ preventScroll: true })) return;
      if (slotted && shown.tabIndex < 0) shown.tabIndex = -1;
      shown.focus({ preventScroll: true });
    };
    const ready = typeof empty.updateComplete?.then === 'function'
      ? empty.updateComplete
      : ownRegistry(empty)?.whenDefined(empty.localName).then(() => empty.updateComplete);
    if (ready) void ready.then(focus);
  }

  /** Focuses the row with `token`, else the rendered row nearest `index` (later rows first), else
   *  the first visible header, else the grid itself -- so focus displaced from the body always
   *  stays in the table. A row that cannot take focus (inert, hidden) is passed over. */
  focusRowNear(token: string | null, index: number): void {
    const rows = this.#bodyRows();
    const start = Math.min(index, rows.length - 1);
    const states: RovingItemStates = new Map();
    const row = [
      rows.find((candidate) => candidate.dataset['rowKey'] === token),
      ...rows.slice(start),
      ...rows.slice(0, start).reverse(),
    ].find((candidate) => candidate !== undefined && isRovingTargetAvailable(candidate, this.host, states));
    if (row) {
      this.#focusRow(row);
      return;
    }
    const header = this.#reachable(this.visibleHeaders(), 0, 1, states);
    if (header) {
      this.#focusHeader(header);
      return;
    }
    const grid = this.host.renderRoot.querySelector<HTMLElement>('[role="grid"]');
    if (grid) {
      grid.tabIndex = -1;
      grid.focus({ preventScroll: true });
    }
  }

  /** Row lookup by the already-encoded `data-row-key` token, shared by the public API above and
   *  the internal editor-focus bookkeeping, which only ever holds encoded tokens. Walks the rows
   *  rather than interpolating the token into a selector, for the escaping reason above. */
  rowElementForToken(token: string): HTMLElement | null {
    return (
      [...this.host.renderRoot.querySelectorAll<HTMLElement>('tbody tr[data-row-key]')].find(
        (el) => el.dataset['rowKey'] === token
      ) ?? null
    );
  }

  cellElementForToken(token: string, columnKey: string): HTMLElement | null {
    const row = this.rowElementForToken(token);
    return (
      [...(row?.querySelectorAll<HTMLElement>(BODY_CELL_SELECTOR) ?? [])].find(
        (el) => el.dataset['colKey'] === columnKey
      ) ?? null
    );
  }

  /** Exclude priority-hidden and inert headers from the roving tab stop. */
  visibleHeaders(): HTMLElement[] {
    return [...(this.host.renderRoot?.querySelectorAll<HTMLElement>(HEADER_CELL_SELECTOR) ?? [])].filter(
      (el) => el.offsetParent !== null && isRovingTargetEnabled(el)
    );
  }

  /** The nearest member from `index` on, in direction `step`, that can hold focus. The lists only
   *  filter by attributes; computed styles are read for the member focus is about to land on. */
  #reachable(items: readonly HTMLElement[], index: number, step: 1 | -1, states: RovingItemStates = new Map()): HTMLElement | null {
    let at = index;
    while (items[at] && !isRovingTargetAvailable(items[at]!, this.host, states)) at += step;
    return items[at] ?? null;
  }

  #nearest(items: readonly HTMLElement[], index: number, states: RovingItemStates = new Map()): HTMLElement | null {
    return this.#reachable(items, index, 1, states) ?? this.#reachable(items, index, -1, states);
  }

  /** The row that holds the tab stop for the preferred row `instead` of which it was chosen. */
  #shownRow: { readonly instead: string; readonly key: string } | null = null;
  #checkedStops = '';
  /** CSS can hide a tab stop at any time, and no event tells it. The key that would look for the stop does. */
  readonly #onTab = (event: KeyboardEvent): void => {
    if (event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey) return;
    if (isRovingTargetFocusable(this.host)) this.#leaveHiddenStops();
  };
  #tabDocument?: Document | undefined;

  connect(): void {
    this.disconnect();
    this.#tabDocument = this.host.ownerDocument;
    this.#tabDocument.addEventListener('keydown', this.#onTab, true);
  }

  disconnect(): void {
    this.#tabDocument?.removeEventListener('keydown', this.#onTab, true);
    this.#tabDocument = undefined;
  }

  /** The render chooses both tab stops without reading styles; a stop on a hidden header or row
   *  moves to the nearest one that is shown. */
  readonly #firstStops = new FirstStopCheck(() => this.#leaveHiddenStops());

  #leaveHiddenStops(): boolean {
    const { host } = this;
    if (!host.isConnected) return false;
    const states: RovingItemStates = new Map();
    const header = this.#stop<HTMLTableCellElement>(HEADER_CELL_SELECTOR);
    if (header && !isRovingTargetAvailable(header, host, states)) {
      const headers = [...host.renderRoot.querySelectorAll<HTMLElement>(HEADER_CELL_SELECTOR)];
      const next = this.#nearest(headers, headers.indexOf(header), states);
      if (next) this.activeColKey = next.dataset['colKey']!;
    }
    const row = this.#stop<HTMLTableRowElement>('tbody tr[data-row-key]');
    if (row && !isRovingTargetAvailable(row, host, states)) {
      const rows = [...host.renderRoot.querySelectorAll<HTMLElement>('tbody tr[data-row-key]')];
      const key = this.#nearest(rows, rows.indexOf(row), states)?.dataset['rowKey'];
      if (key !== undefined) {
        if (this.activeRowKey === null) this.#shownRow = { instead: row.dataset['rowKey']!, key };
        else this.#rowKey = key;
        this.#patchRovingTabStop('tbody tr[data-row-key]', 'data-row-key', key);
      }
    }
    return true;
  }

  #stop<E extends HTMLElement>(selector: string): E | null {
    return this.host.renderRoot.querySelector<E>(`${selector}[tabindex="0"]`);
  }

  /** Checks again when a stop changes or moves, because a style can depend on the position. */
  #checkStops(): void {
    const header = this.#stop<HTMLTableCellElement>(HEADER_CELL_SELECTOR);
    const row = this.#stop<HTMLTableRowElement>('tbody tr[data-row-key]');
    if (!header && !row) {
      this.#checkedStops = '';
      return;
    }
    const stops = JSON.stringify([header?.dataset['colKey'], header?.cellIndex, row?.dataset['rowKey'], row?.sectionRowIndex]);
    this.#firstStops.request(this.host.ownerDocument, stops !== this.#checkedStops);
    this.#checkedStops = stops;
  }

  #focusHeader(el: HTMLElement | null): void {
    if (!el?.dataset['colKey']) return;
    this.activeColKey = el.dataset['colKey'];
    el.focus();
  }

  #focusRow(el: HTMLElement | null): void {
    if (!el?.dataset['rowKey']) return;
    this.activeRowKey = el.dataset['rowKey'];
    el.focus();
  }

  onClick = (e: MouseEvent): void => {
    const target = e.target;
    if (!isElementNode(target)) return;
    const table = e.currentTarget as HTMLElement;
    // Nested controls own clicks. Passive cell content still activates its row.
    if (eventInteractiveTarget(e, table)) return;
    const th = closestOf(target, HEADER_CELL_SELECTOR) as HTMLElement | null;
    if (th) return this.actions.activateColumn(th.dataset['colKey']!);
    const tr = closestOf(target, '[data-row-key]') as HTMLElement | null;
    if (tr) this.actions.activateRow(tr.dataset['rowKey']!);
  };

  onKeyDown = (e: KeyboardEvent): void => {
    const target = e.target;
    if (!isElementNode(target)) return;
    const table = e.currentTarget as HTMLElement;
    // Let nested controls handle Enter and Space.
    if (eventInteractiveTarget(e, table)) return;
    // Composition and Alt/Ctrl/Cmd shortcuts (history, zoom, copy) belong to the platform.
    if (shouldIgnoreNavigationKey(e)) return;
    // A held Enter/Space/F2 activates once; held arrows and paging keys keep moving focus.
    if (isRepeatedActivationKey(e) && (e.key === 'Enter' || e.key === ' ' || e.key === 'F2')) return;
    const th = closestOf(target, HEADER_CELL_SELECTOR) as HTMLElement | null;
    if (th) return this.#onHeaderKeyDown(e, th);
    const tr = closestOf(target, '[data-row-key]') as HTMLElement | null;
    if (tr) this.#onRowKeyDown(e, tr);
  };

  #onHeaderKeyDown(e: KeyboardEvent, th: HTMLElement): void {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      this.actions.activateColumn(th.dataset['colKey']!);
      return;
    }
    const headers = this.visibleHeaders();
    const index = headers.indexOf(th);
    if (index < 0) return;
    // Native tables mirror column order under RTL. Swap horizontal keys to follow visual order.
    const forwardKey = isRtl(this.host) ? 'ArrowLeft' : 'ArrowRight';
    switch (e.key) {
      case 'ArrowLeft':
      case 'ArrowRight': {
        e.preventDefault();
        const step = e.key === forwardKey ? 1 : -1;
        this.#focusHeader(this.#reachable(headers, index + step, step) ?? th);
        return;
      }
      case 'Home':
        e.preventDefault();
        this.#focusHeader(this.#reachable(headers, 0, 1));
        return;
      case 'End':
        e.preventDefault();
        this.#focusHeader(this.#reachable(headers, headers.length - 1, -1));
        return;
      case 'PageUp':
      case 'PageDown': {
        const rows = this.#availableRows();
        e.preventDefault();
        this.#focusPagedRow(rows, e.key === 'PageUp' ? 0 : Math.min(rows.length - 1, this.view.pageSize() - 1), 1);
        return;
      }
      case 'ArrowDown': {
        e.preventDefault();
        const rows = this.#availableRows();
        const key = this.focusedRowKey();
        this.#focusRow(this.#nearest(rows, Math.max(0, rows.findIndex((r) => r.dataset['rowKey'] === key))));
        return;
      }
      default:
        return;
    }
  }

  /** Paging lands on `index`, past hidden rows in its direction, else on the last row before them. */
  #focusPagedRow(rows: readonly HTMLElement[], index: number, step: 1 | -1): void {
    this.#focusRow(this.#reachable(rows, index, step) ?? this.#reachable(rows, index, step === 1 ? -1 : 1));
  }

  #availableRows(): HTMLElement[] {
    return [...this.host.renderRoot.querySelectorAll<HTMLElement>('[data-row-key]')].filter((element) => isRovingTargetEnabled(element));
  }

  /** Only a focusable double-click cell itself can own an edit key, never its descendants. */
  #editableCellFor(target: HTMLElement): { element: HTMLElement; columnKey: string } | null {
    if (!matchesOf(target, BODY_CELL_SELECTOR)) return null;
    const columnKey = target.dataset['colKey'];
    if (columnKey === undefined) return null;
    return normalizedEditTrigger(this.view.columnsByKey.get(columnKey)?.editTrigger) === 'double-click'
      ? { element: target, columnKey }
      : null;
  }

  /** Follow DOM order, skipping priority-hidden and inert cells. */
  #editableCellsInRow(tr: HTMLElement): HTMLElement[] {
    return [...tr.querySelectorAll<HTMLElement>(':is(td, th[scope="row"])[data-editable]')].filter(
      (td) => td.offsetParent !== null && isRovingTargetEnabled(td)
    );
  }

  /** Vertical navigation uses the owning row even from an editable cell. Enter/F2 opens the
   * cell while Space activates the row. */
  #onRowKeyDown(e: KeyboardEvent, tr: HTMLElement): void {
    const cell = this.#editableCellFor(e.target as HTMLElement);
    if ((e.key === 'Enter' || e.key === 'F2') && cell) {
      e.preventDefault();
      this.actions.startEditing(tr.dataset['rowKey']!, cell.columnKey);
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      this.actions.activateRow(tr.dataset['rowKey']!);
      return;
    }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      this.#onRowLateralKeyDown(e, tr, cell);
      return;
    }
    const bodyRows = this.#availableRows();
    const index = bodyRows.indexOf(tr);
    if (index < 0) return;
    switch (e.key) {
      case 'PageUp':
      case 'PageDown': {
        e.preventDefault();
        const step = e.key === 'PageDown' ? 1 : -1;
        const next = finiteInteger(index + step * this.view.pageSize(), index, 0, bodyRows.length - 1);
        this.#focusPagedRow(bodyRows, next, step);
        return;
      }
      case 'ArrowDown':
        e.preventDefault();
        this.#focusRow(this.#reachable(bodyRows, index + 1, 1) ?? tr);
        return;
      case 'ArrowUp': {
        e.preventDefault();
        const above = this.#reachable(bodyRows, index - 1, -1);
        if (above) {
          this.#focusRow(above);
          return;
        }
        const headers = this.visibleHeaders();
        const key = this.focusedColKey();
        const column = Math.max(0, headers.findIndex((h) => h.dataset['colKey'] === key));
        this.#focusHeader(this.#nearest(headers, column));
        return;
      }
      case 'Home':
        e.preventDefault();
        this.#focusRow(this.#reachable(bodyRows, 0, 1));
        return;
      case 'End':
        e.preventDefault();
        this.#focusRow(this.#reachable(bodyRows, bodyRows.length - 1, -1));
        return;
      default:
        return;
    }
  }

  /** Visual arrows follow RTL. From a row, enter its first or last editable cell. Moving back
   * from the first returns to the row. Clamp at the last and leave non-editable rows alone. */
  #onRowLateralKeyDown(
    e: KeyboardEvent,
    tr: HTMLElement,
    cell: { element: HTMLElement; columnKey: string } | null
  ): void {
    const cells = this.#editableCellsInRow(tr);
    if (cells.length === 0) return;
    e.preventDefault();
    const forward = e.key === (isRtl(this.host) ? 'ArrowLeft' : 'ArrowRight');
    if (cell === null) {
      (forward ? this.#reachable(cells, 0, 1) : this.#reachable(cells, cells.length - 1, -1))?.focus();
      return;
    }
    const index = cells.indexOf(cell.element);
    if (forward) {
      this.#reachable(cells, index + 1, 1)?.focus();
      return;
    }
    const previous = this.#reachable(cells, index - 1, -1);
    if (previous) previous.focus();
    else this.#focusRow(tr);
  }

  beforeUpdate(changed: PropertyValues): void {
    if (!this.host.renderRoot) return;
    let gridFocus = shadowFocusTarget(this.host);
    let held = this.#loadingFocus;
    if (held && (held.used || (gridFocus ? gridFocus !== held.holder : held.holder.isConnected))) held = this.#loadingFocus = null;
    const displaced = changed.has('loading') && this.host.loading && isHtmlElement(gridFocus) ? this.#snapshotRowFocus(gridFocus) : null;
    if ((changed.has('loading') || changed.has('loadingAppearance')) && this.actions.retainsRowsDuringLoad() &&
        gridFocus && closestOf(gridFocus, 'tbody')) {
      const grid = this.host.renderRoot.querySelector<HTMLElement>('[role="grid"]');
      // Focusing a priority-hidden header would drop focus to the document.
      const headers = this.visibleHeaders();
      const target = this.host.renderRoot.querySelector<HTMLElement>('[part="filter"]') ??
        headers.find((header) => header.tabIndex === 0) ?? headers[0] ?? grid;
      if (target === grid && grid) grid.tabIndex = -1;
      else if (target?.dataset['colKey']) this.activeColKey = target.dataset['colKey'];
      target?.focus({ preventScroll: true });
      gridFocus = shadowFocusTarget(this.host);
    }
    if (displaced && isHtmlElement(gridFocus)) this.#holdLoadingFocus(displaced, gridFocus);
    const moreButton = this.host.renderRoot.querySelector<HTMLElement>('[part="more-button"]');
    const moreButtonFocused = moreButton !== null && gridFocus === moreButton;
    this.#gridFocusBeforeUpdate =
      this.view.rowsChanged(changed) && ((gridFocus && closestOf(gridFocus, '[role="grid"]')) || moreButtonFocused)
        ? gridFocus : null;
    if (moreButtonFocused && this.view.rowsChanged(changed) && this.host.hasMore) {
      this.#morePreAppendTokens ??= new Set(this.view.rowsByKey.keys());
    } else if (!moreButtonFocused && !changed.has('hasMore')) {
      this.#morePreAppendTokens = null;
    }
    if (changed.has('hasMore') && !this.host.hasMore && changed.get('hasMore') === true && moreButtonFocused) {
      this.#moreButtonFocusSnapshot = {
        element: moreButton,
        previousRowTokens: this.#morePreAppendTokens ?? new Set(this.view.rowsByKey.keys()),
      };
      this.#morePreAppendTokens = null;
    } else if (changed.has('hasMore')) {
      this.#moreButtonFocusSnapshot = null;
      if (!this.host.hasMore) this.#morePreAppendTokens = null;
    }
    this.#captureRovingFocus(changed, gridFocus);
    if (held && !this.host.loading) {
      this.#rovingFocusSnapshot = { ...held.snapshot, element: held.holder, loaded: true };
      this.#gridFocusBeforeUpdate = held.holder;
      this.#loadingFocus = null;
    }
  }
}
