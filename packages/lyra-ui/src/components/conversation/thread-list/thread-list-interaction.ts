import type { ReactiveController, ReactiveControllerHost } from 'lit';
import { attributeOf } from '../../../internal/safe-dom-read.js';
import { devWarnOnce } from '../../../internal/dev-mode-attribute-warning.js';
import { isElementNode } from '../../../internal/dom-guards.js';
import { keyEventOwnedByInnerControl } from '../../../internal/hotkey.js';
import type { RovingItemStates } from '../../../internal/accessibility-exposure.js';
import { isRovingTargetAvailable } from '../../../internal/list-navigation.js';
import { shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { OwnedMutationObserver } from '../../../internal/owned-observer.js';
import { tag } from '../../../internal/prefix.js';
import { isSlotElement } from '../../../internal/slot-content.js';
import type { LyraVirtualList } from '../../layout/virtual-list/virtual-list.class.js';
import type { LyraConversationItem } from '../conversation-item/conversation-item.class.js';
import type { ThreadListItem } from './thread-list-source.js';
import { ROW_ITEM_EXPORTPARTS_BASE, ROW_ITEM_EXPORTPARTS_CLAMPED } from './thread-list-templates.js';
import type { LyraChatThread } from './thread-list-types.js';

const EXCERPT_SELECTOR = '[part="row-excerpt"]';
const THREADS_AND_SLOTTED_CONTENT_WARNING_KEY = 'lyra-thread-list:threads-and-slotted-content';
const THREADS_AND_SLOTTED_CONTENT_WARNING =
  '<lr-thread-list>: both `threads` and slotted content were supplied; `threads` data mode wins and the default slot is ignored.';

export interface ThreadRowDragDetail {
  readonly conversationId: string;
  readonly dataTransfer: DataTransfer;
}

export interface ThreadListInteractionHost {
  readonly element: HTMLElement & ReactiveControllerHost & { readonly hasUpdated: boolean };
  getVirtualList: () => LyraVirtualList | undefined;
  isDataMode: () => boolean;
  isSourceMode: () => boolean;
  getNormalizedThreads: () => readonly LyraChatThread[];
  getModelItems: () => ThreadListItem[];
  hasRenderExcerpt: () => boolean;
  areRowsDraggable: () => boolean;
  canUseThread: (thread: LyraChatThread) => boolean;
  setHasDefaultSlotContent: (value: boolean) => void;
  emitDragStart: (detail: ThreadRowDragDetail, init: { cancelable: true }) => CustomEvent<ThreadRowDragDetail>;
  emitDragEnd: (detail: ThreadRowDragDetail) => void;
}

/**
 * Coordinates `<lr-thread-list>` DOM interactions that span the light DOM and the virtualized
 * viewport: keyboard row navigation across virtual windows, managed row drag sessions, excerpt
 * slot-presence observation, and slotted-mode `role="listitem"` injection/restoration.
 */
export class ThreadListInteractionController implements ReactiveController {
  focusTaskGeneration = 0;
  private stopPendingFocus?: () => void;
  private dragGeneration = 0;
  private activeRowDrag?: { row: EventTarget; conversationId: string };
  private readonly excerptObserver: OwnedMutationObserver;
  /** Data mode renders no default slot, so no `slotchange` can report a light-DOM child appended
   *  (or un-slotted) there; this observer re-derives slotted-mode eligibility instead. */
  private readonly lightChildObserver: OwnedMutationObserver;
  private excerptRoot?: Node & ParentNode;
  private excerptObservationGeneration = 0;
  private readonly injectedListItemRoles = new Set<Element>();

  constructor(private readonly host: ThreadListInteractionHost) {
    host.element.addController(this);
    this.excerptObserver = new OwnedMutationObserver(host.element, (records) =>
      this.updateMutatedExcerpts(records),
    );
    this.lightChildObserver = new OwnedMutationObserver(host.element, this.syncDefaultSlotContent);
  }

  private readonly syncDefaultSlotContent = (): void => {
    if (this.host.element.hasUpdated) {
      this.host.setHasDefaultSlotContent(this.defaultSlottedElements().length > 0);
    }
  };

  hostConnected(): void {
    const el = this.host.element;
    if (el.hasUpdated) {
      const defaultSlotted = this.defaultSlottedElements();
      this.host.setHasDefaultSlotContent(defaultSlotted.length > 0);
      if (!this.host.isSourceMode() && this.host.getNormalizedThreads().length === 0) {
        this.markAsListItems(defaultSlotted);
      }
      void this.observeRenderedExcerpts();
    }
    // A slot that a wrapper forwards reports its own changes, which no mutation shows.
    el.addEventListener('slotchange', this.syncDefaultSlotContent);
    this.lightChildObserver.observe(el, {
      childList: true,
      subtree: true,
      attributeFilter: ['slot'],
    });
  }

  hostDisconnected(): void {
    this.dragGeneration++;
    this.activeRowDrag = undefined;
    this.excerptObservationGeneration++;
    this.excerptObserver.clear();
    this.lightChildObserver.disconnect();
    this.host.element.removeEventListener('slotchange', this.syncDefaultSlotContent);
    this.excerptRoot = undefined;
    this.focusTaskGeneration++;
    this.stopPendingFocus?.();
    this.restoreInjectedListItemRoles();
  }

  adopted(): void {
    this.dragGeneration++;
    this.activeRowDrag = undefined;
    this.focusTaskGeneration++;
    this.stopPendingFocus?.();
  }

  invalidateFocusTask(): void {
    this.focusTaskGeneration++;
  }

  syncSlottedContent(): void {
    const defaultSlotted = this.defaultSlottedElements();
    this.host.setHasDefaultSlotContent(defaultSlotted.length > 0);
    const hasDataThreads =
      this.host.isSourceMode() || this.host.getNormalizedThreads().length > 0;
    if (hasDataThreads && defaultSlotted.length > 0) {
      this.restoreInjectedListItemRoles();
      if (!this.host.isSourceMode()) {
        devWarnOnce(
          THREADS_AND_SLOTTED_CONTENT_WARNING_KEY,
          THREADS_AND_SLOTTED_CONTENT_WARNING,
        );
      }
    } else if (!hasDataThreads) {
      this.markAsListItems(defaultSlotted);
    }
  }

  handleDefaultSlotChange(event: Event): void {
    const assigned = (event.currentTarget as HTMLSlotElement).assignedElements({
      flatten: true,
    });
    const keep = new Set(assigned);
    this.restoreInjectedListItemRoles(keep);
    this.markAsListItems(assigned);
    this.host.setHasDefaultSlotContent(assigned.length > 0);
  }

  async observeRenderedExcerpts(): Promise<void> {
    const el = this.host.element;
    const generation = ++this.excerptObservationGeneration;
    const list = this.host.getVirtualList();
    if (list) await list.updateComplete;
    if (
      !el.isConnected ||
      generation !== this.excerptObservationGeneration ||
      list !== this.host.getVirtualList()
    ) {
      return;
    }
    const root = this.host.hasRenderExcerpt() ? list?.renderRoot : undefined;
    if (root === this.excerptRoot && this.excerptObserver.active) {
      if (root) this.syncRenderedItems(root.querySelectorAll<LyraConversationItem>(tag('conversation-item')));
      return;
    }
    this.excerptObserver.clear();
    this.excerptRoot = root;
    if (!root) {
      if (list?.renderRoot) {
        this.syncRenderedItems(list.renderRoot.querySelectorAll<LyraConversationItem>(tag('conversation-item')));
      }
      return;
    }
    this.syncRenderedItems(root.querySelectorAll<LyraConversationItem>(tag('conversation-item')));
    this.excerptObserver.observe(root, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  }

  private updateMutatedExcerpts(records: MutationRecord[]): void {
    const itemTag = tag('conversation-item');
    const items = new Set<LyraConversationItem>();
    for (const record of records) {
      const parent = isElementNode(record.target)
        ? record.target
        : record.target.parentElement;
      const item = parent?.closest<LyraConversationItem>(itemTag);
      if (item) items.add(item);
      for (const node of record.addedNodes) {
        if (!isElementNode(node)) continue;
        if (node.localName === itemTag) items.add(node as LyraConversationItem);
        for (const nested of node.querySelectorAll<LyraConversationItem>(itemTag)) {
          items.add(nested);
        }
      }
    }
    this.syncRenderedItems(items);
  }

  private syncRenderedItems(items: Iterable<LyraConversationItem>): void {
    // The renderer's span is plumbing, not excerpt content. Keep all element children meaningful
    // (including icons and images), while an empty Lit template contributes no slot or row gap.
    for (const item of items) {
      let wrapper: HTMLElement | undefined;
      for (const child of item.children) {
        if (child.matches(EXCERPT_SELECTOR)) {
          wrapper = child as HTMLElement;
          break;
        }
      }
      let present = false;
      if (wrapper) {
        present = Array.from(wrapper.childNodes).some(
          (node) =>
            node.nodeType === 1 ||
            (node.nodeType === 3 && node.textContent!.trim().length > 0),
        );
        const slot = present ? 'excerpt' : '';
        if (wrapper.slot !== slot) wrapper.slot = slot;
      }
      const exportparts =
        present || Boolean(item.excerpt)
          ? ROW_ITEM_EXPORTPARTS_CLAMPED
          : ROW_ITEM_EXPORTPARTS_BASE;
      if (item.getAttribute('exportparts') !== exportparts) {
        item.setAttribute('exportparts', exportparts);
      }
    }
  }

  private defaultSlottedElements(): Element[] {
    return Array.from(this.host.element.children)
      .filter((el) => !attributeOf(el, 'slot'))
      .flatMap((el) => isSlotElement(el) ? el.assignedElements({ flatten: true }) : [el]);
  }

  // Slotted rows need listitem semantics here. Preserve any role the caller supplied.
  private markAsListItems(elements: Element[]): void {
    for (const el of elements) {
      if (!el.hasAttribute('role')) {
        el.setAttribute('role', 'listitem');
        this.injectedListItemRoles.add(el);
      }
    }
  }

  private restoreInjectedListItemRoles(keep = new Set<Element>()): void {
    for (const element of this.injectedListItemRoles) {
      if (keep.has(element)) continue;
      if (attributeOf(element, 'role') === 'listitem') {
        element.removeAttribute('role');
      }
      this.injectedListItemRoles.delete(element);
    }
  }

  itemElement(conversationId: string): LyraConversationItem | null {
    return (
      this.rowElements().find((row) => row.conversationId === conversationId) ?? null
    );
  }

  private rowElements(): LyraConversationItem[] {
    if (!this.host.isDataMode()) {
      return this.defaultSlottedElements().flatMap((element) =>
        element.localName === tag('conversation-item')
          ? [element as LyraConversationItem]
          : [...element.querySelectorAll<LyraConversationItem>(tag('conversation-item'))],
      );
    }
    return (this.host.getVirtualList()?.renderedRows ?? []).flatMap((row) => [
      ...row.querySelectorAll<LyraConversationItem>(tag('conversation-item')),
    ]);
  }

  private selectButtonEl(row: LyraConversationItem): HTMLElement | null {
    return row.shadowRoot?.querySelector<HTMLElement>('[part="select-button"]') ?? null;
  }

  private isNavigableRow(row: LyraConversationItem, states?: RovingItemStates): boolean {
    const option = this.selectButtonEl(row);
    return (
      option !== null &&
      option.getAttribute('role') === 'button' &&
      isRovingTargetAvailable(row, undefined, states) &&
      isRovingTargetAvailable(option, row, states)
    );
  }

  private navigableRows(): LyraConversationItem[] {
    const states: RovingItemStates = new Map();
    return this.rowElements().filter((row) => this.isNavigableRow(row, states));
  }

  private focusedRowIndex(rows: LyraConversationItem[]): number {
    return rows.findIndex((row) => row.matches(':focus-within'));
  }

  handleSearchKeyDown(e: KeyboardEvent): void {
    if (e.key !== 'ArrowDown' || shouldIgnoreNavigationKey(e)) return;
    const focusGeneration = ++this.focusTaskGeneration;
    this.stopPendingFocus?.();
    const rows = this.navigableRows();
    const list = this.host.getVirtualList();
    const dataMode = this.host.isDataMode();
    // The complete item model: a large list hands the virtual list an indexed source, not items.
    const items = dataMode ? this.host.getModelItems() : [];
    const first = items[items.findIndex((item) => item.kind === 'thread')];
    const firstId = first?.kind === 'thread' ? first.thread.id : undefined;
    // The first rendered row can be an overscan row above the viewport; target the first match.
    if (rows[0] && (!dataMode || rows[0].conversationId === firstId)) {
      e.preventDefault();
      this.selectButtonEl(rows[0])?.focus();
    } else if (dataMode && list?.scrollContainer && firstId !== undefined) {
      e.preventDefault();
      this.focusVirtualThreadFromItemIndex(list, items, 0, 1, focusGeneration);
    }
  }

  handleListKeyDown(e: KeyboardEvent): void {
    if (
      e.key !== 'ArrowDown' &&
      e.key !== 'ArrowUp' &&
      e.key !== 'Home' &&
      e.key !== 'End'
    ) {
      return;
    }
    // A control inside a row already consumed this key -- an open `renderActions` `lr-menu` moving
    // between its own items, or a dropdown trigger opening its menu. Row navigation on top of that
    // would pull focus out of the menu it just moved within.
    if (e.defaultPrevented || shouldIgnoreNavigationKey(e)) return;
    if (keyEventOwnedByInnerControl(e, { container: e.currentTarget as Element })) return;
    const origin = e.composedPath()[0];
    if (
      (origin as Partial<Node> | undefined)?.nodeType === 1 &&
      (origin as Element).closest('[part="group-toggle"]')
    ) {
      return;
    }
    const focusGeneration = ++this.focusTaskGeneration;
    this.stopPendingFocus?.();
    const list = this.host.getVirtualList();
    const dataMode = this.host.isDataMode();
    if (dataMode && (e.key === 'Home' || e.key === 'End') && list?.scrollContainer) {
      const items = this.host.getModelItems();
      e.preventDefault();
      this.focusVirtualThreadFromItemIndex(
        list,
        items,
        e.key === 'Home' ? 0 : items.length - 1,
        e.key === 'Home' ? 1 : -1,
        focusGeneration,
      );
      return;
    }
    const rows = this.navigableRows();
    if (rows.length === 0) return;
    const currentIndex = this.focusedRowIndex(rows);
    let targetIndex: number;
    if (e.key === 'Home') targetIndex = 0;
    else if (e.key === 'End') targetIndex = rows.length - 1;
    else if (e.key === 'ArrowDown') targetIndex = currentIndex < 0 ? 0 : currentIndex + 1;
    else targetIndex = currentIndex < 0 ? rows.length - 1 : currentIndex - 1;

    e.preventDefault();
    if (targetIndex >= 0 && targetIndex < rows.length) {
      this.selectButtonEl(rows[targetIndex]!)?.focus();
      return;
    }
    // Past the currently-rendered edge: resolve the exact adjacent thread in the child's complete
    // item model, scroll that item into view, then focus it by stable id after the scroll has been
    // folded into a render.
    if (!list?.scrollContainer) return;
    const currentRow = rows[currentIndex];
    if (!currentRow || !dataMode) return;
    const items = this.host.getModelItems();
    const currentItemIndex = items.findIndex(
      (item) => item.kind === 'thread' && item.thread.id === currentRow.conversationId,
    );
    if (currentItemIndex < 0) return;
    const direction = e.key === 'ArrowDown' ? 1 : -1;
    this.focusVirtualThreadFromItemIndex(
      list,
      items,
      currentItemIndex + direction,
      direction,
      focusGeneration,
    );
  }

  /**
   * Mounts and focuses the first navigable thread at or beyond a complete-model item index. Group
   * records and unavailable rendered rows are skipped in `direction`; a newer navigation, search,
   * disconnect, adoption, list replacement, or outside focus invalidates the pending focus task.
   */
  private focusVirtualThreadFromItemIndex(
    list: LyraVirtualList,
    items: ThreadListItem[],
    initialItemIndex: number,
    direction: 1 | -1,
    focusGeneration: number,
  ): void {
    this.stopPendingFocus?.();
    const el = this.host.element;
    const ownerDocument = el.ownerDocument;
    const stop = (): void => {
      ownerDocument.removeEventListener('focusin', onFocusIn, true);
      if (this.stopPendingFocus === stop) this.stopPendingFocus = undefined;
    };
    const onFocusIn = (event: FocusEvent): void => {
      // Observe actual transfers; removing a focused virtual row can leave body active without one.
      if (!event.isTrusted || el.matches(':focus-within')) return;
      if (focusGeneration === this.focusTaskGeneration) this.focusTaskGeneration++;
      stop();
    };
    this.stopPendingFocus = stop;
    ownerDocument.addEventListener('focusin', onFocusIn, true);
    void (async () => {
      let targetItemIndex = initialItemIndex;
      while (targetItemIndex >= 0 && targetItemIndex < items.length) {
        while (items[targetItemIndex]?.kind === 'group') targetItemIndex += direction;
        const targetItem = items[targetItemIndex];
        if (!targetItem || targetItem.kind !== 'thread') return;
        const targetId = targetItem.thread.id;
        list.scrollToIndex(targetItemIndex, {
          align: 'auto',
          behavior: 'instant',
        });

        // A focus-induced scroll for the old row and the virtual list's coalesced render may both
        // still be queued. The second pass covers a measurement update that mounts the exact target
        // one frame later.
        let targetRow: LyraConversationItem | undefined;
        for (let attempt = 0; attempt < 2; attempt += 1) {
          await new Promise<void>((resolve) => {
            const view = ownerDocument.defaultView;
            if (view && !ownerDocument.hidden && typeof view.requestAnimationFrame === 'function') {
              view.requestAnimationFrame(() => resolve());
            } else if (view) {
              view.setTimeout(() => resolve(), 0);
            } else {
              setTimeout(() => resolve(), 0);
            }
          });
          if (
            focusGeneration !== this.focusTaskGeneration ||
            !el.isConnected ||
            el.ownerDocument !== ownerDocument ||
            this.host.getVirtualList() !== list
          ) {
            return;
          }
          await list.updateComplete;
          if (
            focusGeneration !== this.focusTaskGeneration ||
            !el.isConnected ||
            el.ownerDocument !== ownerDocument ||
            this.host.getVirtualList() !== list
          ) {
            return;
          }
          targetRow = this.rowElements().find((row) => row.conversationId === targetId);
          if (targetRow) break;
        }
        if (targetRow && this.isNavigableRow(targetRow)) {
          this.selectButtonEl(targetRow)?.focus();
          return;
        }
        targetItemIndex += direction;
      }
    })().finally(stop);
  }

  startRowDrag(event: DragEvent, thread: LyraChatThread): void {
    const el = this.host.element;
    const row = event.currentTarget;
    const transfer = event.dataTransfer;
    if (
      !row ||
      event.composedPath()[0] !== row ||
      event.defaultPrevented ||
      !transfer ||
      !this.host.areRowsDraggable() ||
      !this.host.canUseThread(thread)
    ) {
      return;
    }
    this.activeRowDrag = undefined;
    const owner = el.ownerDocument;
    const generation = ++this.dragGeneration;
    const conversationId = thread.id;
    transfer.setData('application/x-lyra-thread-id', conversationId);
    transfer.setData('text/plain', conversationId);
    transfer.effectAllowed = 'copyMove';
    const detail: ThreadRowDragDetail = Object.freeze({ conversationId, dataTransfer: transfer });
    if (this.host.emitDragStart(detail, { cancelable: true }).defaultPrevented) {
      event.preventDefault();
      return;
    }
    if (!el.isConnected || el.ownerDocument !== owner || this.dragGeneration !== generation) {
      return;
    }
    const active = (this.activeRowDrag = { row, conversationId });
    queueMicrotask(() => {
      if (event.defaultPrevented && this.activeRowDrag === active) {
        this.activeRowDrag = undefined;
      }
    });
  }

  finishRowDrag(event: DragEvent): void {
    const active = this.activeRowDrag;
    if (!active || active.row !== event.currentTarget || event.composedPath()[0] !== active.row) {
      return;
    }
    this.activeRowDrag = undefined;
    if (!event.dataTransfer) return;
    this.host.emitDragEnd(
      Object.freeze({
        conversationId: active.conversationId,
        dataTransfer: event.dataTransfer,
      }),
    );
  }
}
