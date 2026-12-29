import type { ReactiveControllerHost } from 'lit';
import { shouldIgnoreNavigationKey } from './key-guards.js';
import type { RovingItemStates } from './accessibility-exposure.js';
import { FirstStopCheck } from './first-stop-check.js';
import { isRovingTargetAvailable, isRovingTargetEnabled, isRovingTargetFocusable, resolveListMove } from './list-navigation.js';

const NAVIGATION_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End']);

export interface RovingTreeFocusOptions {
  /** The rendered tree element, or null while none is rendered. */
  tree: () => HTMLElement | null;
  /** Selector of one row; a control's closest match groups it with the row's other controls. */
  row: string;
  /** Selector of every interactive control inside the tree. */
  control: string;
  direction: () => 'ltr' | 'rtl';
}

/**
 * One Tab stop for a long tree of rows whose controls would otherwise each be a tab stop.
 * ArrowUp/ArrowDown move to the previous/next row that has a control, preferring a control with
 * the same `part` as the focused one; ArrowLeft/ArrowRight move between one row's controls
 * (mirrored under RTL); Home/End reach the first/last row. The stop is the last focused control,
 * else the first available one. Hidden, inert and disabled controls are skipped.
 */
export class RovingTreeFocus {
  private stop?: HTMLElement;

  /** `host` renders the tree; it tells when a tree that was removed early is connected again. */
  constructor(private readonly options: RovingTreeFocusOptions, host?: ReactiveControllerHost) {
    host?.addController({
      hostConnected: () => {
        const tree = this.options.tree();
        if (tree) this.firstStop.request(tree.ownerDocument);
      },
    });
  }

  private enabled(control: HTMLElement, tree: HTMLElement): boolean {
    return isRovingTargetEnabled(control, tree);
  }

  /** Reads rendered styles, so only a moving stop asks. */
  private available(control: HTMLElement, tree: HTMLElement, states?: RovingItemStates): boolean {
    return isRovingTargetAvailable(control, tree, states,
      () => [...tree.querySelectorAll<HTMLElement>(this.options.control)].filter((other) => this.enabled(other, tree)));
  }

  /** Re-applies the single tab stop; call after every render of the tree. */
  sync(): void {
    const tree = this.options.tree();
    if (!tree) { this.stop = undefined; return; }
    // Walk the query result in place: a long tree re-syncs after every render, and copying
    // the matches into an array each time is avoidable allocation.
    const controls = tree.querySelectorAll<HTMLElement>(this.options.control);
    const kept = this.stop && this.stop.isConnected && tree.contains(this.stop) && this.enabled(this.stop, tree);
    let stop = kept ? this.stop : undefined;
    if (!stop) {
      const states: RovingItemStates = new Map();
      for (const control of controls) {
        if (this.stop ? this.available(control, tree, states) : this.enabled(control, tree)) { stop = control; break; }
      }
    }
    // With every control unavailable (`aria-disabled`), the first one that can still take focus
    // keeps the tree reachable by Tab, as a disabled item in a composite widget stays focusable.
    // Hidden, inert and natively disabled controls are never chosen.
    if (!stop) {
      for (const control of controls) {
        if (isRovingTargetFocusable(control, tree)) { stop = control; break; }
      }
    }
    // A tree filled again after it was empty starts anew.
    if (stop) this.firstStop.request(tree.ownerDocument, !this.stop);
    this.stop = stop;
    for (const control of controls) {
      const value = control === stop ? 0 : -1;
      if (control.tabIndex !== value || !control.hasAttribute('tabindex')) control.tabIndex = value;
    }
  }

  private readonly firstStop = new FirstStopCheck(() => {
    const tree = this.options.tree();
    if (!tree?.isConnected || !this.stop?.isConnected) return false;
    const states: RovingItemStates = new Map();
    if (!this.available(this.stop, tree, states)) {
      const controls = [...tree.querySelectorAll<HTMLElement>(this.options.control)];
      this.stop = controls.find((control) => this.available(control, tree, states)) ?? this.stop;
      this.sync();
    }
    return true;
  });

  private rowControls(current: HTMLElement, tree: HTMLElement): HTMLElement[] {
    const row = current.closest(this.options.row);
    if (!row || !tree.contains(row)) return this.available(current, tree) ? [current] : [];
    const controls: HTMLElement[] = [];
    if (row.matches(this.options.control) && this.available(row as HTMLElement, tree)) {
      controls.push(row as HTMLElement);
    }
    for (const control of row.querySelectorAll<HTMLElement>(this.options.control)) {
      if (control.closest(this.options.row) === row && this.available(control, tree)) {
        controls.push(control);
      }
    }
    return controls;
  }

  private rows(tree: HTMLElement): HTMLElement[][] {
    const rows = new Map<Element, HTMLElement[]>();
    for (const control of tree.querySelectorAll<HTMLElement>(this.options.control)) {
      if (!this.enabled(control, tree)) continue;
      const row = control.closest(this.options.row) ?? control;
      const list = rows.get(row);
      if (list) list.push(control);
      else rows.set(row, [control]);
    }
    return [...rows.values()];
  }

  readonly onFocusIn = (event: FocusEvent): void => {
    const tree = this.options.tree();
    const control = (event.target as Element | null)?.closest<HTMLElement>(this.options.control);
    if (!tree || !control || !tree.contains(control) || control === this.stop) return;
    this.stop = control;
    this.sync();
  };

  readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || shouldIgnoreNavigationKey(event) || !NAVIGATION_KEYS.has(event.key)) return;
    const tree = this.options.tree();
    const current = (event.target as Element | null)?.closest<HTMLElement>(this.options.control);
    if (!tree || !current || !tree.contains(current) || !this.enabled(current, tree)) return;
    let next: HTMLElement | undefined;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      const controls = this.rowControls(current, tree);
      const column = controls.indexOf(current);
      if (column < 0) return;
      const index = resolveListMove(event, {
        count: controls.length,
        current: column,
        orientation: 'horizontal',
        direction: this.options.direction(),
        wrap: false,
      });
      next = index === null ? undefined : controls[index];
    } else {
      const rows = this.rows(tree);
      const row = rows.findIndex(controls => controls.includes(current));
      if (row < 0) return;
      const column = rows[row]!.indexOf(current);
      const states: RovingItemStates = new Map();
      const available = (control: HTMLElement): boolean => this.available(control, tree, states);
      const index = resolveListMove(event, {
        isAvailable: candidate => rows[candidate]!.some(available),
        count: rows.length,
        current: row,
        orientation: 'vertical',
        wrap: false,
        clamp: true,
      });
      const target = index === null ? undefined : rows[index]!.filter(available);
      if (target) {
        const part = current.getAttribute('part');
        next = event.key === 'Home' ? target[0] : event.key === 'End' ? target.at(-1)
          : (part !== null ? target.find(control => control.getAttribute('part') === part) : undefined) ??
            target[Math.min(column, target.length - 1)];
      }
    }
    if (!next) return;
    event.preventDefault();
    if (next !== current) next.focus();
  };
}
