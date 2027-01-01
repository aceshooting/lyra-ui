import type { ReactiveController, ReactiveElement } from 'lit';
import { activeFocusFromHost, isFocusLost, shadowFocusTarget } from '../../../internal/active-element.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { holdFocus } from '../../../internal/control-focus-repair.js';
import { isElementNode, isHtmlElement } from '../../../internal/dom-guards.js';
import {
  focusFirstAvailable, isBrowserFocusElement, isComposedFocusAvailable, type BrowserFocusElement,
} from '../../../internal/focus-navigation.js';
import type { LyraTransfer } from './transfer-manager-metrics.js';

interface HeldRowFocus {
  readonly id: string;
  readonly row: HTMLElement;
  readonly target: Element;
  /** Selector of the same action in another row, when focus was on one that is safe to repeat. */
  readonly action?: string;
}

export interface TransferRowFocusOptions {
  /** Whether the transfer is still in the queue, shown or not. */
  readonly has: (id: string) => boolean;
  /** Application-chosen target for a removed transfer. */
  readonly named: (id: string) => HTMLElement | null | undefined;
  /** Where focus rests when no row is left to take it. */
  readonly resting: () => HTMLElement | null;
}

/** Actions that may receive moved focus: pressing Enter once more loses nothing. Cancel, remove and an
 *  application's own actions, whose effect is unknown, never do. */
const SAFE_ACTION = ':is([data-action="pause"], [data-action="resume"], [data-action="retry"])';
const ENABLED = ':not(:disabled, [aria-disabled="true"])';

/** Only this group belongs to the manager. Row content can have its own action names. */
function rowActions(row: HTMLElement): Element {
  return row.querySelector(':scope > [part="item-actions"]')!;
}

/** The first enabled action in `container` that may receive moved focus. */
export function safeAction(container: ParentNode, selector = SAFE_ACTION): HTMLElement | null {
  return container.querySelector<HTMLElement>(`:scope > button${selector}${ENABLED}`);
}

/** Where moved focus goes in a row that stays: a safe action, else the row itself. */
export function rowFocusTarget(row: HTMLElement): HTMLElement {
  return safeAction(rowActions(row)) ?? holdFocus(row);
}

/**
 * Moves keyboard focus on when the row holding it leaves the list. Focus may sit on a row action,
 * in rendered row content or in slotted light DOM, and the application may remove its content
 * before or after the row itself, so the holder is recorded while it has focus. Register it after
 * the repair for controls that disappear from a row that stays, which offers nearer targets.
 */
export class TransferRowFocusController implements ReactiveController {
  private held?: HeldRowFocus;
  private order: readonly string[] = [];
  private moving?: BrowserFocusElement;

  constructor(
    private readonly host: ReactiveElement,
    private readonly options: TransferRowFocusOptions,
  ) {
    host.addController(this);
  }

  readonly onFocusin = (event: FocusEvent): void => {
    const path = event.composedPath();
    const row = path.find((node): node is HTMLElement => isHtmlElement(node) && node.parentNode === event.currentTarget);
    if (row && isElementNode(path[0])) this.hold(row, path[0]);
  };

  readonly onFocusout = (event: FocusEvent): void => {
    const held = this.held;
    // Focus entering another row is recorded by its own focusin.
    if (!held) return;
    if (event.relatedTarget !== null) {
      this.held = undefined;
      return;
    }
    // A parent can hide an empty queue or move its slots before the manager renders.
    // Let the pending update distinguish those cases from an intentional blur.
    queueMicrotask(() => {
      if (this.host.isUpdatePending || this.held !== held || !held.target.isConnected || held.target.matches(':disabled')) return;
      if (!composedContains(held.target, activeFocusFromHost(this.host))) this.held = undefined;
    });
  };

  /** Moving a slotted field can blur it before the manager sees the new queue. */
  noteSlotMoves(records: readonly MutationRecord[]): void {
    const target = this.held?.target;
    if (records.length && target?.isConnected && isBrowserFocusElement(target) && records.some(record =>
      record.target === this.host && [...record.removedNodes].some(node => isElementNode(node) && composedContains(node, target)))) {
      this.moving = target;
    }
  }

  hostDisconnected(): void {
    this.held = undefined;
    this.moving = undefined;
    this.order = [];
  }

  /** Content inside a row can repeat the manager's entire list structure, including IDs. */
  get renderedRows(): readonly HTMLElement[] {
    const list = this.host.renderRoot.querySelector('[part="list"]');
    return list ? [...list.querySelectorAll<HTMLElement>(':scope > [part="item"]')] : [];
  }

  /** Capture the previous order before render. With a page size, follow a surviving transfer
   *  before the keyed list drops it simply because its position changed. */
  capture(order: readonly string[], rows: readonly LyraTransfer[], size?: number): number | undefined {
    this.order = order;
    // A window without system focus moves activeElement without firing focus events.
    const control = shadowFocusTarget(this.host);
    if (!this.held && !control?.closest('[part="item"]')) return;
    const active = activeFocusFromHost(this.host);
    if (control && active && this.held?.target !== active) {
      const row = this.renderedRows.find(item => item.contains(control));
      if (row) this.hold(row, active);
    }
    if (!size || !this.held) return;
    const { row, id, target } = this.held;
    // The application may already have removed the focused slot content. An intentional blur
    // or a newer focus elsewhere must not follow the old row.
    if (active && composedContains(row, active) && isBrowserFocusElement(active)) this.moving = active;
    else if ((target.isConnected && this.moving !== target) || !isFocusLost(active, this.host.ownerDocument)) return;
    // Progress ticks normally leave the transfer at its previous position.
    const previous = Number(row.getAttribute('aria-posinset')) - 1;
    const index = rows[previous]?.id === id ? previous : rows.findIndex(transfer => transfer.id === id);
    return index < 0 ? undefined : Math.floor(index / size) + 1;
  }

  hostUpdated(): void {
    const moving = this.moving;
    this.moving = undefined;
    const held = this.held;
    if (!held) return;
    const doc = this.host.ownerDocument;
    // Slotted controls belong to the application, which may disable one only for a moment.
    const disabled = held.target.getRootNode() === this.host.renderRoot && held.target.matches(':disabled');
    // Fast path: when the held row and control are still mounted and enabled, skip scanning rows.
    if (held.row.isConnected && held.row.dataset['id'] === held.id && held.target.isConnected && !disabled) {
      // Reordering can blur a retained editor or a pending action. Only the exact same control
      // may keep focus while aria-disabled. A row's temporary tabindex may have gone on blur.
      if (!isFocusLost(activeFocusFromHost(this.host), doc)) return;
      if (!moving) {
        this.held = undefined;
        return;
      }
      if (moving !== held.row && composedContains(held.row, moving)) {
        const pending = moving.matches('button[data-action][aria-disabled="true"]') && moving.parentNode === rowActions(held.row);
        if (isComposedFocusAvailable(pending ? moving.parentElement! : moving) && typeof moving.focus === 'function') moving.focus();
      }
      if (isFocusLost(activeFocusFromHost(this.host), doc)) focusFirstAvailable(holdFocus(held.row));
      return;
    }
    const rows = new Map(this.renderedRows.map(row => [row.dataset['id']!, row]));
    const kept = rows.get(held.id);
    if (kept && held.target.isConnected && !disabled) {
      this.held = { ...held, row: kept };
      return;
    }
    this.held = undefined;
    const active = activeFocusFromHost(this.host);
    const lost = isFocusLost(active, doc) || composedContains(held.target, active);
    if (!lost) return;
    if (kept) {
      focusFirstAvailable(holdFocus(kept));
      return;
    }
    // A collapsed list hides its rows without removing any transfer.
    const removed = !this.options.has(held.id);
    if (removed && focusFirstAvailable(this.options.named(held.id))) return;
    const index = this.order.indexOf(held.id);
    const neighbor = [...this.order.slice(index + 1), ...this.order.slice(0, Math.max(index, 0)).reverse()]
      .find(id => rows.has(id));
    const next = neighbor === undefined ? rows.values().next().value : rows.get(neighbor);
    if (next) {
      if (held.action && focusFirstAvailable(safeAction(rowActions(next), held.action))) return;
      focusFirstAvailable(holdFocus(next));
      return;
    }
    focusFirstAvailable(this.options.resting());
  }

  private hold(row: HTMLElement, target: Element): void {
    this.moving = undefined;
    const action = target.matches(SAFE_ACTION) && target.parentNode === rowActions(row)
      ? `[data-action="${target.getAttribute('data-action')!}"]` : undefined;
    this.held = { id: row.dataset['id']!, row, target, action };
  }
}
