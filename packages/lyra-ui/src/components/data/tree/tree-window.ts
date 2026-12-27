import { html, nothing, type TemplateResult } from 'lit';
import { ref } from 'lit/directives/ref.js';
import { composedParentElement, deepActiveElementIn } from '../../../internal/active-element.js';
import { isAriaTrue } from '../../../internal/aria-values.js';
import { createElementFor } from '../../../internal/definition-registry.js';
import { tag } from '../../../internal/prefix.js';
import { setVirtualListCompositionProfile, type VirtualListRenderDemand } from '../../../internal/virtual-list-composition.js';
import type { LyraVirtualList } from '../../layout/virtual-list/virtual-list.class.js';
import type { TreeDataExpansion } from './tree-data-expansion.js';
import type { LyraTreeItem } from './tree-item.class.js';
import {
  configureTreeItemOwner,
  setTreeItemSelection,
  TREE_ITEM_CANCEL_REQUEST,
  TREE_ITEM_HISTORY,
  TREE_ITEM_RELEASE,
  TREE_ITEM_SYNC_EXPANDED,
  type TreeItemHistory,
  type TreeItemOwnerContextInput,
} from './tree-owner-controller.js';
import type { TreeNodeLike, TreeSiblings } from './tree-operations.js';
import { TreeFindText } from './tree-find-text.js';
import { TREE_MAX_RENDER_DEPTH, type LyraTreeNodeData } from './tree-types.js';

/** Data trees with more nodes than this mount only the rows near the viewport. */
export const TREE_WINDOW_THRESHOLD = 500;
/** Rows shown while the virtual list is still loading. */
const FIRST_ROWS = 40;
/** The mounted-row ceiling the provider-backed rows use too. */
const MAX_MOUNTED_ROWS = 301;
const FOCUS_ATTEMPTS = 60;

/** One data node of a windowed tree. It holds the row's state while no element renders it; once an
 *  element was created, that element stays the same for this id and owns `selected`. */
export class TreeWindowRow implements TreeNodeLike<TreeWindowRow> {
  children: TreeWindowRow[] = [];
  parent: TreeWindowRow | null = null;
  /** Zero-based position among the siblings. */
  position = 0;
  setSize = 1;
  treeDepth = 0;
  path = '';
  /** Position in the displayed list, or -1 below a closed or hidden row. */
  index = -1;
  /** Whether every ancestor of this row is expanded (including rows with `hidden`). */
  disclosed = false;
  navigable = false;
  /** Exclusion inherited from an ancestor row, which no longer contains this one in the DOM. */
  inheritedInert = false;
  inheritedAriaHidden = false;
  element?: LyraTreeItem;
  /** The toggles made while the row had no item. */
  toggles = 0;
  /** What the item had been through when it was created, which is nothing a listener did. */
  created?: TreeItemHistory;
  /** Waits for its turn in a bulk collapse that already closed the stored state. */
  closing = false;
  /** The state a bulk call is reporting. New data in a listener cannot change what is reported. */
  reporting?: boolean;
  /** The selection the tree last applied, which tells an application's own write apart. */
  appliedSelected: boolean;
  private ownSelected: boolean;
  /** Which presence of the id in the data this row stands for. */
  readonly stay: number | undefined;

  constructor(private readonly expansion: TreeDataExpansion, public item: LyraTreeNodeData) {
    this.stay = expansion.stayOf(item.id);
    this.ownSelected = this.appliedSelected = Boolean(item.selected);
  }

  get nodeId(): string { return this.item.id; }
  get nodeLabel(): string { return this.element?.nodeLabel ?? (this.item.accessibleLabel || this.item.label); }
  get isDisabled(): boolean { return Boolean(this.item.disabled); }
  get lazy(): boolean { return this.element ? this.element.lazy : Boolean(this.item.lazy); }
  get hasChildren(): boolean {
    return this.treeDepth < TREE_MAX_RENDER_DEPTH && (this.lazy || this.children.length > 0);
  }
  get expanded(): boolean { return this.expansion.read(this.item) === 'open'; }
  get selected(): boolean { return this.element ? this.element.selected : this.ownSelected; }

  /** Children count only while disclosed, as `LyraTreeItem.childItems()` answers. */
  childItems(): TreeWindowRow[] { return this.expanded ? this.children : []; }

  setSelection(selected: boolean, indeterminate: boolean): void {
    this.ownSelected = this.appliedSelected = selected;
    this.indeterminate = indeterminate;
    if (this.element) setTreeItemSelection(this.element, selected, indeterminate);
  }
  indeterminate = false;

  /** Rows below a closed branch follow a user's selection of that branch when it opens again. */
  selectHiddenDescendants(selected: boolean): void {
    const stack = [...this.children];
    for (let row = stack.pop(); row; row = stack.pop()) {
      if (row.isDisabled) continue;
      row.setSelection(selected, false);
      stack.push(...row.children);
    }
  }
}

export interface TreeWindowDeps {
  readonly expansion: TreeDataExpansion;
  readonly declaredChildCount: (path: string) => number | undefined;
  /** Context fields every row shares. */
  readonly context: () => Omit<TreeItemOwnerContextInput,
    'activeId' | 'ancestry' | 'depth' | 'setSize' | 'posInSet' | 'ownsSelection' | 'dataPath' | 'expansionVisible' | 'childRows'>;
  readonly activeId: () => string | null;
  readonly created: (element: LyraTreeItem) => void;
  readonly onExclusion?: () => void;
}

function exclusionOf(element: Element | undefined): { inert: boolean; hidden: boolean; ariaHidden: boolean } | undefined {
  if (!element) return undefined;
  const inert = element.hasAttribute('inert');
  const hidden = element.hasAttribute('hidden');
  const ariaHidden = isAriaTrue(element.getAttribute('aria-hidden'));
  return inert || hidden || ariaHidden ? { inert, hidden, ariaHidden } : undefined;
}

/**
 * The windowed form of a data tree: a flat list of the disclosed rows inside `<lr-virtual-list>`,
 * the list provider-backed trees use. Mounted rows stay `<lr-tree-item>` children of the tree and
 * are slotted into the list, so application styles, parts and event targets are those of a small
 * tree. The tree keeps growing with its rows: the nearest scrolling ancestor, or the page, scrolls.
 */
export class TreeWindow {
  roots: TreeWindowRow[] = [];
  private byId = new Map<string, TreeWindowRow>();
  private readonly byElement = new WeakMap<Element, TreeWindowRow>();
  private displayed: readonly TreeWindowRow[] = [];
  private disclosed: readonly TreeWindowRow[] = [];
  private navigableRows: readonly TreeWindowRow[] = [];
  private navigableIndexById = new Map<string, number>();
  /** The rows the list was last given; it can render once more before a newer array reaches it. */
  private listed: readonly TreeWindowRow[] = [];
  private dirty = true;
  private readonly mounted = new Set<TreeWindowRow>();
  private list?: LyraVirtualList<TreeWindowRow>;
  private scrollers?: ResizeObserver;
  private readonly observedScrollers = new Set<Element>();
  private jump = 0;
  /** The scroll-then-focus step in progress, awaited by the tree's `updateComplete`. */
  pendingFocus?: Promise<unknown>;
  private readonly findText: TreeFindText;
  /** Excluded rows that left the window: the tree's own observer no longer sees their attributes. */
  private readonly watched = new WeakSet<Element>();
  private exclusions?: MutationObserver;
  private readonly profile = { maxRows: MAX_MOUNTED_ROWS, beforeRender: (demand: Readonly<VirtualListRenderDemand>) => this.onDemand(demand) };

  constructor(private readonly host: HTMLElement, private readonly deps: TreeWindowDeps) {
    this.findText = new TreeFindText(host, (id) => {
      const row = this.byId.get(id);
      if (!row || row.index < 0 || !this.list) return undefined;
      const offset = this.list.offsetForIndex(row.index);
      this.list.scrollToIndex(row.index, { align: 'auto', behavior: 'instant' });
      return offset;
    });
  }

  get(id: string | null): TreeWindowRow | undefined { return id === null ? undefined : this.byId.get(id); }
  rowOf(element: Element): TreeWindowRow | undefined { return this.byElement.get(element); }
  /** Whether `element` still represents a row of the data. */
  isCurrent(element: Element): boolean {
    const row = this.rowOf(element);
    return row !== undefined && this.byId.get(row.nodeId) === row;
  }
  get allRows(): Iterable<TreeWindowRow> { return this.byId.values(); }
  invalidate(): void { this.dirty = true; }
  /** The tree as the actor for a row without an item. */
  get owner(): Pick<TreeItemOwnerContextInput, 'rowHost' | 'syncOwner'> { return this.deps.context(); }

  private ensureRows(): void {
    if (!this.dirty) return;
    this.dirty = false;
    for (const row of this.disclosed) {
      row.index = -1;
      row.disclosed = false;
      row.navigable = false;
    }
    const displayed: TreeWindowRow[] = [];
    const disclosed: TreeWindowRow[] = [];
    const navigableRows: TreeWindowRow[] = [];
    const navigableIndexById = new Map<string, number>();
    const stack: Array<{ row: TreeWindowRow; reachable: boolean; hiddenAncestor: boolean }> = [];
    const push = (
      children: readonly TreeWindowRow[],
      reachable: boolean,
      inert: boolean,
      ariaHidden: boolean,
      hiddenAncestor: boolean,
    ): void => {
      for (let index = children.length - 1; index >= 0; index--) {
        const row = children[index]!;
        row.inheritedInert = inert;
        row.inheritedAriaHidden = ariaHidden;
        stack.push({ row, reachable, hiddenAncestor });
      }
    };
    push(this.roots, true, false, false, false);
    for (let entry = stack.pop(); entry; entry = stack.pop()) {
      const { row } = entry;
      row.disclosed = true;
      disclosed.push(row);
      const own = exclusionOf(row.element);
      const hidden = entry.hiddenAncestor || Boolean(own?.hidden);
      row.navigable = !hidden && entry.reachable && !row.isDisabled && !own;
      if (!hidden) {
        row.index = displayed.length;
        displayed.push(row);
        if (row.navigable) {
          navigableIndexById.set(row.nodeId, navigableRows.length);
          navigableRows.push(row);
        }
      } else {
        row.index = -1;
      }
      const children = row.childItems();
      if (children.length > 0) {
        push(
          children,
          row.navigable,
          row.inheritedInert || Boolean(own?.inert),
          row.inheritedAriaHidden || Boolean(own?.ariaHidden),
          hidden,
        );
      }
    }
    this.displayed = displayed;
    this.disclosed = disclosed;
    this.navigableRows = navigableRows;
    this.navigableIndexById = navigableIndexById;
  }

  /** The displayed non-hidden rows, top to bottom; a new array whenever disclosure changes. */
  get rows(): readonly TreeWindowRow[] {
    this.ensureRows();
    return this.displayed;
  }

  /** Every disclosed row in document order, including `hidden` rows for selection parity. */
  get disclosedRows(): readonly TreeWindowRow[] {
    this.ensureRows();
    return this.disclosed;
  }

  /** Disclosed rows first, then rows below collapsed branches, for single/leaf selection normalization. */
  *selectionOrderRows(): Iterable<TreeWindowRow> {
    this.ensureRows();
    yield* this.disclosed;
    for (const row of this.byId.values()) {
      if (!row.disclosed) yield row;
    }
  }

  get navigable(): readonly TreeWindowRow[] {
    this.ensureRows();
    return this.navigableRows;
  }

  navigableIndexOf(id: string | null): number {
    if (id === null) return -1;
    this.ensureRows();
    return this.navigableIndexById.get(id) ?? -1;
  }

  getNavigable(id: string | null): TreeWindowRow | undefined {
    if (id === null) return undefined;
    this.ensureRows();
    const row = this.byId.get(id);
    return row?.navigable ? row : undefined;
  }

  isDisclosed(row: TreeWindowRow): boolean {
    this.ensureRows();
    return row.disclosed;
  }

  /** Installs `data`, keeping the row and the element of every id that is still present. `carried`
   *  and `nested` hold the selection, and the top-level and loading items, of a tree that rendered
   *  nested rows until now; those items stay in use, so references to them, focus in them and
   *  pending requests survive. */
  sync(
    data: readonly LyraTreeNodeData[],
    rootCount: number,
    carried?: ReadonlyMap<string, { item?: LyraTreeNodeData; selected: boolean }>,
    nested: readonly LyraTreeItem[] = [],
  ): void {
    const { expansion } = this.deps;
    const previous = this.byId;
    const next = new Map<string, TreeWindowRow>();
    const refreshed: Array<[LyraTreeItem, LyraTreeNodeData]> = [];
    const place = (items: readonly LyraTreeNodeData[], parent: TreeWindowRow | null, setSize: number): TreeWindowRow[] =>
      items.map((item, position) => {
        let row = previous.get(item.id);
        // A row whose id left the data meanwhile belongs, with its item, to the events of the old branch.
        if (!row || row.stay !== expansion.stayOf(item.id)) {
          row = new TreeWindowRow(expansion, item);
          const old = carried?.get(item.id);
          if (old && expansion.stayOfData(old.item) === row.stay && (old.item === item || item.selected === undefined)) row.setSelection(old.selected, false);
        } else if (row.item !== item) {
          row.item = item;
          if (row.element) refreshed.push([row.element, item]);
          else if (item.selected !== undefined) row.setSelection(item.selected, false);
        }
        row.parent = parent;
        row.position = position;
        row.setSize = setSize;
        row.treeDepth = parent ? parent.treeDepth + 1 : 0;
        row.path = parent ? `${parent.path}/${position}` : String(position);
        next.set(item.id, row);
        // Depth is bounded by the normalized data, so this recursion is too.
        row.children = item.children?.length
          ? place(item.children, row, this.deps.declaredChildCount(row.path) ?? item.children.length)
          : [];
        return row;
      });
    const roots = place(data, null, rootCount);
    this.byId = next;
    this.roots = roots;
    this.dirty = true;
    for (const [id, row] of previous) if (next.get(id) !== row) this.drop(row);
    for (const element of nested) {
      const row = next.get(element.nodeId);
      if (!row || row.element || expansion.stayOfData(element.item) !== row.stay || (row.parent && !element.loading)) { element.remove(); continue; }
      if (element.item !== row.item) refreshed.push([element, row.item]);
      row.appliedSelected = element.selected;
      row.indeterminate = element.indeterminate;
      row.element = element;
      this.byElement.set(element, row);
      this.configure(row, element);
      if (element.parentNode === this.host) { this.mounted.add(row); continue; }
      // Its parent item rendered it; as a direct child it must not pass for an authored item.
      this.deps.created(element);
      // Out of its parent's shadow root, only now that it counts as a row and keeps its request.
      element.remove();
      element[TREE_ITEM_RELEASE]();
    }
    // Last: a refreshed element can finish a lazy load and report it to listeners.
    for (const [element, item] of refreshed) element.item = item;
    for (const [element] of refreshed) {
      const row = this.byElement.get(element);
      if (row) {
        row.appliedSelected = element.selected;
        element[TREE_ITEM_SYNC_EXPANDED](row.expanded);
      }
    }
  }

  private drop(row: TreeWindowRow): void {
    this.mounted.delete(row);
    row.index = -1;
    if (row.element) this.discard(row.element);
  }

  /** Takes out an item that no longer represents a row, together with its request. */
  private discard(element: LyraTreeItem): void {
    element.remove();
    if (element.loading) element[TREE_ITEM_CANCEL_REQUEST]();
  }

  /** Ends every pending request when the tree leaves the document. */
  cancelRequests(): void {
    for (const { element } of this.byId.values()) if (element?.loading) element[TREE_ITEM_CANCEL_REQUEST]();
  }

  siblings(row: TreeWindowRow): TreeSiblings<TreeWindowRow> {
    return { parent: row.parent, siblings: row.parent ? row.parent.children : this.roots, index: row.position };
  }

  /** Whether the row with `id` lies below `row`. */
  contains(row: TreeWindowRow, id: string | null): boolean {
    for (let current = this.get(id)?.parent; current; current = current.parent) if (current === row) return true;
    return false;
  }

  /** The row's `<lr-tree-item>`, created on first use and kept for as long as the id exists. */
  elementFor(row: TreeWindowRow): LyraTreeItem {
    if (row.element) return row.element;
    const { selected, indeterminate } = row;
    const element = createElementFor(this.host, tag('tree-item')) as LyraTreeItem;
    this.deps.created(element);
    this.byElement.set(element, row);
    element.item = row.item;
    row.element = element;
    // Before the context, so that restoring the state is not reported as a change of it.
    element[TREE_ITEM_SYNC_EXPANDED](row.reporting ?? (row.expanded || row.closing));
    this.configure(row, element);
    row.setSelection(selected, indeterminate);
    row.created = element[TREE_ITEM_HISTORY]();
    return element;
  }

  private configure(row: TreeWindowRow, element: LyraTreeItem): void {
    configureTreeItemOwner(element, {
      ...this.deps.context(),
      activeId: null,
      ancestry: [],
      depth: row.treeDepth,
      setSize: row.setSize,
      posInSet: row.position + 1,
      indeterminate: row.indeterminate,
      ownsSelection: true,
      dataPath: row.path,
      expansionVisible: true,
      childRows: this.childRows,
    });
  }

  private readonly childRows = (element: HTMLElement): LyraTreeItem[] =>
    this.rowOf(element)?.childItems().map((row) => this.elementFor(row)) ?? [];

  /** Pushes the shared context to every attached row. */
  configureMounted(): void {
    for (const row of this.mounted) if (row.element) this.configure(row, row.element);
  }

  /** Follows the exclusion attributes of a row that leaves the document with one of them set. */
  private watchExclusion(element: LyraTreeItem): void {
    const Observer = this.host.ownerDocument.defaultView?.MutationObserver;
    if (!Observer || !exclusionOf(element) || this.watched.has(element)) return;
    this.watched.add(element);
    this.exclusions ??= new Observer((records) => {
      if (records.filter((record) => this.relevant(record)).length > 0) this.deps.onExclusion?.();
    });
    this.exclusions.observe(element, { attributes: true, attributeFilter: ['inert', 'hidden', 'aria-hidden'] });
  }

  private slotName(row: TreeWindowRow): string { return `${tag('tree')}-row-${row.nodeId}`; }

  private onDemand(demand: Readonly<VirtualListRenderDemand>): void {
    // The list renders once before it has measured its viewport.
    if (demand.endExclusive <= demand.start && this.listed.length > 0) return;
    this.mount(this.listed, demand.start, demand.endExclusive, demand.pinnedIndex, true);
  }

  /** Shows the first rows without the list, until that has loaded. */
  mountFirstRows(): void {
    const { rows } = this;
    const active = this.get(this.deps.activeId());
    this.mount(rows, 0, Math.min(rows.length, FIRST_ROWS), active && active.index >= 0 ? active.index : null, false);
  }

  private mount(rows: readonly TreeWindowRow[], start: number, end: number, pinned: number | null, slotted: boolean): void {
    const wanted = new Set<TreeWindowRow>();
    for (let index = start; index < end; index++) if (rows[index]) wanted.add(rows[index]!);
    if (pinned !== null && rows[pinned]) wanted.add(rows[pinned]!);
    for (const row of this.mounted) {
      if (wanted.has(row)) continue;
      this.findText.setMounted(row.nodeId, false);
      const element = row.element!;
      this.mounted.delete(row);
      this.watchExclusion(element);
      element.remove();
      element[TREE_ITEM_RELEASE]();
    }
    // Backwards, so a new row goes before the next attached one and the children keep display order.
    let before: Element | null = null;
    const ordered = [...wanted].sort((left, right) => right.index - left.index);
    for (const row of ordered) {
      const element = this.elementFor(row);
      if (slotted) element.slot = this.slotName(row);
      else element.removeAttribute('slot');
      if (element.parentNode !== this.host) {
        this.configure(row, element);
        element[TREE_ITEM_SYNC_EXPANDED](row.expanded);
        this.host.insertBefore(element, before);
        element.requestUpdate();
        if (exclusionOf(element) && !this.watched.has(element)) {
          this.dirty = true;
          this.deps.onExclusion?.();
        }
      } else if (before && !element.matches(':focus-within') &&
        element.compareDocumentPosition(before) & 2 /* preceding: refreshed data moved the row */) {
        this.host.insertBefore(element, before);
      }
      this.mounted.add(row);
      this.findText.setMounted(row.nodeId, true);
      before = element;
    }
    this.syncTabStop();
  }

  /** The row's item with its current state, for an action on it. The row does not have to be mounted. */
  itemFor(row: TreeWindowRow): LyraTreeItem {
    const element = this.elementFor(row);
    if (element.parentNode !== this.host) {
      this.configure(row, element);
      element[TREE_ITEM_SYNC_EXPANDED](row.expanded);
    }
    return element;
  }

  /** While the active row is outside the window the tree itself is the tab stop. */
  syncTabStop(): void {
    const base = this.host.shadowRoot?.querySelector('[role="tree"]');
    if (!base) return;
    const active = this.get(this.deps.activeId());
    for (const row of this.mounted) {
      const tabIndex = row === active && row.navigable ? 0 : -1;
      if (row.element && row.element.tabIndex !== tabIndex) row.element.tabIndex = tabIndex;
    }
    if (!active || (active.element?.parentNode === this.host && active.index >= 0)) base.removeAttribute('tabindex');
    else base.setAttribute('tabindex', '0');
  }

  isMounted(row: TreeWindowRow): boolean { return Boolean(row.element?.isConnected && row.element.assignedSlot); }

  /** Focuses `row`, first scrolling it into the window when it is not mounted. */
  focus(row: TreeWindowRow): Promise<boolean> {
    const jump = ++this.jump;
    this.ensureRows();
    if (this.byId.get(row.nodeId) !== row || !row.navigable) return Promise.resolve(false);
    if (this.isMounted(row) && row.element!.hasUpdated && !row.element!.isUpdatePending) {
      row.element!.focus();
      return Promise.resolve(true);
    }
    const doc = this.host.ownerDocument;
    const origin = deepActiveElementIn(doc);
    const task = this.bringIntoWindow(row, jump, doc).then((ready) => {
      if (!ready || !this.host.isConnected || this.host.ownerDocument !== doc) return false;
      this.ensureRows();
      if (this.byId.get(row.nodeId) !== row || !this.isMounted(row) || !row.navigable) return false;
      const active = deepActiveElementIn(doc);
      if (active !== origin && active !== null && active !== doc.body) return false;
      row.element!.tabIndex = 0;
      row.element!.focus();
      return true;
    });
    this.pendingFocus = task;
    return task.finally(() => { if (this.pendingFocus === task) this.pendingFocus = undefined; });
  }

  private async bringIntoWindow(row: TreeWindowRow, jump: number, doc: Document): Promise<boolean> {
    for (let attempt = 0; attempt < FOCUS_ATTEMPTS; attempt++) {
      await this.list?.updateComplete;
      if (jump !== this.jump || !this.host.isConnected || this.host.ownerDocument !== doc || this.byId.get(row.nodeId) !== row) {
        return false;
      }
      if (this.isMounted(row)) {
        await row.element!.updateComplete;
        this.ensureRows();
        return jump === this.jump &&
          this.host.isConnected &&
          this.host.ownerDocument === doc &&
          this.byId.get(row.nodeId) === row &&
          this.isMounted(row) &&
          !row.element!.isUpdatePending &&
          row.navigable;
      }
      this.ensureRows();
      if (row.index < 0 || !row.navigable) return false;
      if (this.list && this.listed[row.index] === row) this.list.scrollToIndex(row.index, { align: 'auto', behavior: 'instant' });
      await this.nextFrame();
    }
    return false;
  }

  private nextFrame(): Promise<void> {
    const view = this.host.ownerDocument.defaultView;
    return new Promise((resolve) => {
      if (!view) resolve();
      else if (this.host.ownerDocument.hidden) view.setTimeout(resolve, 0);
      else view.requestAnimationFrame(() => resolve());
    });
  }

  /** Whether an application changed a row in a way the tree has to follow. The window's own
   *  mounting and the tree's own selection writes are not. */
  relevant(record: MutationRecord): boolean {
    if (record.type === 'childList') {
      if (record.target !== this.host) return false;
      const foreign = (nodes: NodeList): boolean => [...nodes].some((node) => !this.byElement.has(node as Element));
      return foreign(record.addedNodes) || foreign(record.removedNodes);
    }
    const row = this.rowOf(record.target as Element);
    if (!row?.element) return false;
    if (record.attributeName === 'selected') return row.element.selected !== row.appliedSelected;
    if (record.attributeName === 'lazy') return row.element.lazy !== Boolean(row.item.lazy);
    if (record.attributeName === 'disabled') return false;
    this.dirty = true;
    return true;
  }

  private readonly listRef = (element?: Element): void => {
    this.list = element as LyraVirtualList<TreeWindowRow> | undefined;
    if (!this.list) { this.disconnect(); return; }
    this.list.scrollElement ??= this.host.ownerDocument.defaultView ?? undefined;
    setVirtualListCompositionProfile(this.list, this.profile);
  };

  private readonly findRef = (element?: Element): void => { this.findText.container = element as HTMLElement | undefined; };
  private readonly renderRow = (row: TreeWindowRow): TemplateResult => html`<slot
    class="window-row" name=${this.slotName(row)} ?inert=${row.inheritedInert} aria-hidden=${row.inheritedAriaHidden ? 'true' : nothing}
  ></slot>`;
  private readonly keyOf = (row: TreeWindowRow): string => row.nodeId;

  render(): TemplateResult {
    this.listed = this.rows;
    this.findText.schedule(() => this.listed, (row) => this.isMounted(row as TreeWindowRow));
    return html`<lr-virtual-list row-projection="light" row-height="auto" .overscan=${6}
        .items=${this.listed} .keyFunction=${this.keyOf} .renderItem=${this.renderRow}
        @lr-visible-range-change=${this.stopEvent} @lr-virtual-scroll=${this.stopEvent} @lr-load-more=${this.stopEvent}
        ${ref(this.listRef)}></lr-virtual-list><div class="find-text" aria-hidden="true" ${ref(this.findRef)}></div>`;
  }
  private readonly stopEvent = (event: Event): void => { event.stopPropagation(); };

  /** Settles the list, then follows the ancestor that scrolls it. */
  async settle(): Promise<void> {
    const { list } = this;
    if (!list?.isConnected) return;
    await list.updateComplete;
    if (this.list !== list || !list.isConnected) return;
    this.followScroller();
    await list.updateComplete;
  }

  private readonly followScroller = (): void => {
    const { list } = this;
    const view = this.host.ownerDocument.defaultView;
    if (!list?.isConnected || !view) return;
    const doc = this.host.ownerDocument;
    let scroller: Element | Window = view;
    const observed = new Set<Element>([list]);
    for (let element = composedParentElement(list); element; element = composedParentElement(element)) {
      if (element === doc.body || element === doc.documentElement) break;
      const overflow = view.getComputedStyle(element).overflowY;
      if (overflow !== 'auto' && overflow !== 'scroll' && overflow !== 'overlay') continue;
      observed.add(element);
      // An overflow box that grows with its content never scrolls; an ancestor of it does.
      if (element.scrollHeight - element.clientHeight > 1) { scroller = element; break; }
    }
    list.scrollElement = scroller;
    if (this.scrollers) {
      for (const prev of this.observedScrollers) {
        if (!observed.has(prev)) {
          this.scrollers.unobserve(prev);
          this.observedScrollers.delete(prev);
        }
      }
    } else if (view.ResizeObserver) {
      this.scrollers = new view.ResizeObserver(() => this.followScroller());
    }
    if (this.scrollers) {
      for (const element of observed) {
        if (!this.observedScrollers.has(element)) {
          this.scrollers.observe(element);
          this.observedScrollers.add(element);
        }
      }
    }
  };

  get scrollElement(): Element | undefined {
    const scroller = this.list?.scrollElement;
    return scroller && 'nodeType' in scroller ? scroller : undefined;
  }

  disconnect(): void {
    this.jump++;
    this.scrollers?.disconnect();
    this.scrollers = undefined;
    this.observedScrollers.clear();
    this.findText.cancel();
  }

  /** Leaves the windowed form and hands back each row's selection. With `keepRoots`, existing
   *  top-level items that survive in `retainedRootIds` stay in the document for the nested form. */
  clear(
    keepRoots: boolean,
    retainedRootIds?: ReadonlySet<string>,
  ): Map<string, { item: LyraTreeNodeData; selected: boolean }> {
    const state = new Map<string, { item: LyraTreeNodeData; selected: boolean }>();
    const rows = this.byId;
    // First, so that a row leaving the document here also gives up its request.
    this.byId = new Map();
    for (const [id, row] of rows) {
      const stays = row.stay === this.deps.expansion.stayOf(id);
      if (stays) state.set(id, { item: row.item, selected: row.selected });
      const { element } = row;
      if (!element) continue;
      if (!keepRoots || !stays || row.parent || (retainedRootIds && !retainedRootIds.has(id))) {
        // The nested form renders its own item for this row, which has to ask again.
        if (keepRoots && stays && element.loading) this.deps.expansion.resume(id, row.item);
        this.discard(element);
        continue;
      }
      element[TREE_ITEM_SYNC_EXPANDED](row.expanded);
      element.removeAttribute('slot');
      if (element.parentNode !== this.host) {
        this.host.append(element);
        element.requestUpdate();
      }
    }
    this.disconnect();
    this.exclusions?.disconnect();
    this.findText.clear();
    this.mounted.clear();
    this.roots = [];
    this.displayed = this.disclosed = this.navigableRows = this.listed = [];
    this.navigableIndexById.clear();
    this.dirty = true;
    this.host.shadowRoot?.querySelector('[role="tree"]')?.removeAttribute('tabindex');
    return state;
  }
}
