import type { ReactiveController, ReactiveControllerHost } from 'lit';
import { deepActiveElementIn, shadowFocusTarget } from '../../../internal/active-element.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { isHtmlElement } from '../../../internal/dom-guards.js';
import { focusFirstAvailable } from '../../../internal/focus-navigation.js';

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
  /** Rendered row IDs from the previous render, avoiding a DOM query on every progress tick. */
  readonly previousIds?: () => readonly string[];
  /** Application-chosen target for a removed transfer. */
  readonly named: (id: string) => HTMLElement | null | undefined;
  /** Where focus rests when no row is left to take it. */
  readonly resting: () => HTMLElement | null;
}

const isRow = (node: EventTarget): node is HTMLElement => isHtmlElement(node) && node.getAttribute('part') === 'item';

/** Actions that may receive moved focus: pressing Enter once more loses nothing. Cancel, remove and an
 *  application's own actions, whose effect is unknown, never do. */
const SAFE_ACTION = ':is([data-action="pause"], [data-action="resume"], [data-action="retry"])';
const ENABLED = ':not(:disabled, [aria-disabled="true"])';

/** The first enabled action in `container` that may receive moved focus. */
export function safeAction(container: ParentNode): HTMLElement | null {
  return container.querySelector<HTMLElement>(`button${SAFE_ACTION}${ENABLED}`);
}

/** Where moved focus goes in a row that stays: a safe action, else the row itself. */
export function rowFocusTarget(row: HTMLElement): HTMLElement {
  return safeAction(row) ?? staticFocusTarget(row);
}

function actionSelector(target: Element): string | undefined {
  return target.matches(SAFE_ACTION) ? `[data-action="${target.getAttribute('data-action')!}"]${ENABLED}` : undefined;
}

/** Makes a non-interactive element focusable from script until it loses the focus it is about to get. */
export function staticFocusTarget(element: HTMLElement): HTMLElement {
  if (!element.hasAttribute('tabindex')) {
    element.tabIndex = -1;
    element.addEventListener('blur', () => element.removeAttribute('tabindex'), { once: true });
  }
  return element;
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

  constructor(
    private readonly host: ReactiveControllerHost & HTMLElement & { readonly renderRoot: ParentNode },
    private readonly options: TransferRowFocusOptions,
  ) {
    host.addController(this);
  }

  readonly onFocusin = (event: FocusEvent): void => {
    const row = event.composedPath().find(isRow);
    if (row && isHtmlElement(event.target)) this.hold(row, event.target);
  };

  readonly onFocusout = (event: FocusEvent): void => {
    const held = this.held;
    // Focus entering another row is recorded by its own focusin.
    if (!held) return;
    if (event.relatedTarget !== null) {
      this.held = undefined;
      return;
    }
    // Without a destination, the user left the row unless the control was removed or disabled.
    queueMicrotask(() => {
      if (this.held !== held || !held.target.isConnected || held.target.matches(':disabled')) return;
      if (!composedContains(held.target, deepActiveElementIn(this.host.ownerDocument))) this.held = undefined;
    });
  };

  hostDisconnected(): void {
    this.held = undefined;
  }

  hostUpdate(): void {
    // A window without system focus moves activeElement without firing focus events.
    const active = shadowFocusTarget(this.host);
    const row = active?.closest<HTMLElement>('[part="item"]');
    if (active && row && this.held?.target !== active) this.hold(row, active);
    if (this.held) {
      this.order = this.options.previousIds
        ? this.options.previousIds()
        : this.rows().map(item => item.dataset['id']!);
    }
  }

  hostUpdated(): void {
    const held = this.held;
    if (!held) return;
    // Slotted controls belong to the application, which may disable one only for a moment.
    const disabled = held.target.getRootNode() === this.host.renderRoot && held.target.matches(':disabled');
    // Fast path: when the held row and control are still mounted and enabled, skip scanning rows.
    if (held.row.isConnected && held.row.dataset['id'] === held.id && held.target.isConnected && !disabled) {
      return;
    }
    const rows = new Map(this.rows().map(row => [row.dataset['id']!, row]));
    const kept = rows.get(held.id);
    if (kept && held.target.isConnected && !disabled) {
      this.held = { ...held, row: kept };
      return;
    }
    this.held = undefined;
    const doc = this.host.ownerDocument;
    const active = deepActiveElementIn(doc);
    const lost = active === null || active === doc.body || active === doc.documentElement ||
      composedContains(held.target, active);
    if (!lost) return;
    if (kept) {
      focusFirstAvailable(staticFocusTarget(kept));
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
      if (held.action && focusFirstAvailable(next.querySelector<HTMLElement>(held.action))) return;
      focusFirstAvailable(staticFocusTarget(next));
      return;
    }
    const resting = this.options.resting();
    if (resting) focusFirstAvailable(staticFocusTarget(resting));
  }

  private hold(row: HTMLElement, target: Element): void {
    this.held = { id: row.dataset['id']!, row, target, action: actionSelector(target) };
  }

  private rows(): HTMLElement[] {
    return [...this.host.renderRoot.querySelectorAll<HTMLElement>('[part="item"]')];
  }
}
