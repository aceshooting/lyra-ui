import type { ReactiveController, ReactiveControllerHost } from 'lit';
import { hasAuthoredExclusion, type RovingItemStates } from './accessibility-exposure.js';
import { FirstStopCheck } from './first-stop-check.js';
import { isRovingTargetAvailable, isRovingTargetEnabled, isRovingTargetFocusable, resolveListMove } from './list-navigation.js';
import { OwnedMutationObserver } from './owned-observer.js';

/** What a host hands {@linkcode RovingListController}. */
export interface RovingListOptions {
  /** The stops in DOM order; read again after every host update. */
  items(): readonly HTMLElement[];
  /** Widget-specific exclusion on top of disabled, hidden, inert and `aria-hidden` stops. */
  isAvailable?(item: HTMLElement): boolean;
  /** Wrap past the ends instead of stopping at the nearest available edge (default `false`). */
  wrap?: boolean;
}

/**
 * One tab stop for a vertical list of focusable rows: ArrowUp/ArrowDown/Home/End move between
 * available stops, focus entering a stop makes it current, and after every update the current
 * stop is rehomed to its nearest available neighbour when it left the list or became unavailable.
 * When no stop is available, the first one that can still take focus keeps the list reachable.
 */
export class RovingListController implements ReactiveController {
  private current?: HTMLElement;
  private currentIndex = 0;
  private reveal?: OwnedMutationObserver;

  constructor(
    private readonly host: ReactiveControllerHost & HTMLElement,
    private readonly options: RovingListOptions,
  ) {
    host.addController(this);
  }

  /** The stop holding `tabindex="0"` after the last sync. */
  get active(): HTMLElement | undefined {
    return this.current;
  }

  hostConnected(): void {
    this.host.addEventListener('focusin', this.onFocusIn);
    if (this.reveal) this.sync();
    else if (this.current) this.firstStop.request(this.host.ownerDocument);
  }

  hostDisconnected(): void {
    this.host.removeEventListener('focusin', this.onFocusIn);
    this.reveal?.disconnect();
  }

  hostUpdated(): void {
    this.sync();
  }

  /** Re-reads the stops and writes `tabindex` so exactly the current stop is in the tab order. */
  sync(): void {
    const items = this.options.items();
    const empty = !this.current;
    const index = this.current ? items.indexOf(this.current) : -1;
    if (index >= 0 && this.isEnabled(items[index]!)) this.currentIndex = index;
    else if (this.current) this.current = this.rehome(items);
    else this.current = this.rehome(items, (item) => this.isEnabled(item));
    // A modal can make the host itself inert. Lifting that exclusion need not render the list.
    if (!this.current && items.length && hasAuthoredExclusion(this.host)) {
      this.reveal ??= new OwnedMutationObserver(this.host, () => this.sync());
      if (!this.reveal.active) this.reveal.observe(this.host, { attributeFilter: ['hidden', 'inert', 'aria-hidden'] });
    } else if (this.reveal) {
      this.reveal.clear();
      this.reveal = undefined;
    }
    // A list filled again after it was empty starts anew.
    if (this.current) this.firstStop.request(this.host.ownerDocument, empty);
    for (const item of items) {
      const value = item === this.current ? 0 : -1;
      if (item.tabIndex !== value || !item.hasAttribute('tabindex')) item.tabIndex = value;
    }
  }

  private readonly firstStop = new FirstStopCheck(() => {
    if (!this.current?.isConnected) return false;
    if (!this.isAvailable(this.current)) {
      this.current = this.rehome(this.options.items());
      this.sync();
    }
    return true;
  });

  /** Bind on the list (`@keydown=${roving.onKeyDown}`); keys from controls nested in a stop pass through. */
  readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented) return;
    const items = this.options.items();
    const index = items.indexOf(event.composedPath()[0] as HTMLElement);
    if (index < 0) return;
    const wrap = this.options.wrap === true;
    const next = resolveListMove(event, {
      count: items.length,
      current: index,
      orientation: 'vertical',
      wrap,
      clamp: !wrap,
      isAvailable: candidate => this.isAvailable(items[candidate]!),
    });
    if (next === null) return;
    event.preventDefault();
    this.current = items[next];
    this.currentIndex = next;
    this.sync();
    items[next]!.focus();
  };

  private readonly onFocusIn = (event: FocusEvent): void => {
    const items = this.options.items();
    const target = event.composedPath()[0];
    const index = items.indexOf(target as HTMLElement);
    if (index < 0 || this.current === items[index]) return;
    this.current = items[index];
    this.currentIndex = index;
    this.sync();
  };

  private isEnabled(item: HTMLElement): boolean {
    // Stop at the host: a hidden tab panel or a modal's temporary inert lease above it must not
    // strip every stop, since nothing re-syncs when that ancestor is revealed again.
    return isRovingTargetEnabled(item, this.host) && (this.options.isAvailable?.(item) ?? true);
  }

  /** Reads rendered styles, so only a moving stop asks. */
  private isAvailable(item: HTMLElement, states?: RovingItemStates): boolean {
    return this.isEnabled(item) && isRovingTargetAvailable(item, this.host, states,
      () => this.options.items().filter((other) => this.isEnabled(other)));
  }

  /** Nearest available stop at or after the former position, then before it, then any focusable one. */
  private rehome(items: readonly HTMLElement[], accepts?: (item: HTMLElement) => boolean): HTMLElement | undefined {
    const states: RovingItemStates = new Map();
    accepts ??= (item) => this.isAvailable(item, states);
    const start = Math.min(this.currentIndex, items.length - 1);
    for (let index = Math.max(start, 0); index < items.length; index += 1) {
      if (accepts(items[index]!)) return this.remember(items, index);
    }
    for (let index = start - 1; index >= 0; index -= 1) {
      if (accepts(items[index]!)) return this.remember(items, index);
    }
    const fallback = items.findIndex(item => isRovingTargetFocusable(item, this.host));
    return fallback < 0 ? undefined : this.remember(items, fallback);
  }

  private remember(items: readonly HTMLElement[], index: number): HTMLElement {
    this.currentIndex = index;
    return items[index]!;
  }
}
