/**
 * Shared leaf module for menu, menubar, and dropdown coordination.
 *
 * A submenu makes `<lr-menu>` and `<lr-menu-item>` mutually dependent — the menu drives its items'
 * submenus, and an item drives the `<lr-menu>` assigned to its `submenu` slot. Keeping the shared
 * contracts here avoids import cycles and cross-component private imports across menu, menubar,
 * and dropdown modules.
 */

/**
 * Where roving focus lands when a menu opens. `'none'` opens without moving DOM focus at all —
 * what pointer-driven opening needs, so a submenu that appears under the cursor never yanks focus
 * away from the keyboard's current position (and never strands it on a hidden element when the
 * pointer moves on again).
 */
export type MenuFocusTarget = 'first' | 'last' | 'none';

/** @internal Private activation bridge between a menu item and the menu that currently owns it.
 * Keeping this behind a symbol avoids publishing a second selection event solely for
 * child-to-parent plumbing. */
export const menuItemOwner = Symbol('lyra-menu-item-owner');

/** @internal */
export interface MenuItemOwner {
  ownsItem(item: HTMLElement): boolean;
  activate(item: HTMLElement): void;
  /** Enforces `type="radio"` exclusive choice: unchecks every other radio item this owner owns
   *  directly whose `group` matches `group` (including the shared `undefined` scope), so a newly
   *  checked radio row unchecks its siblings. A nested submenu's radio items belong to that
   *  submenu's own owning menu instead, so they are never reached from an outer call. */
  uncheckRadioGroup(item: HTMLElement, group: string | undefined): void;
}

/** @internal */
export interface MenuItemOwned {
  [menuItemOwner](
    owner: MenuItemOwner | null,
    expectedOwner?: MenuItemOwner
  ): void;
}

/** @internal Private submenu presentation bridge. Root menus stay the exact inline semantic
 * controller mapped from Shoelace; only a menu item can attach this internal floating
 * presentation. */
export const submenuPanelController = Symbol('lyra-submenu-panel-controller');

/** @internal */
export interface SubmenuPanelController {
  readonly open: boolean;
  attach(anchor: HTMLElement, onStateChange: (open: boolean) => void, options?: SubmenuAttachOptions): void;
  detach(anchor: HTMLElement): void;
  show(focus?: MenuFocusTarget): Promise<void>;
  hide(options?: { focusTrigger?: boolean }): Promise<void>;
  /** Takes on the items in the rendered slot now, ahead of its `slotchange`. */
  collectItems(): void;
}

/** @internal
 * The slice of `<lr-menu>`'s API an `<lr-menu-item>` drives when a menu is assigned to its
 * `submenu` slot. Declared structurally rather than imported to avoid an import cycle; the
 * assigned element is matched by tag name, and one that has not upgraded yet is attached once the
 * menu element is defined.
 */
export interface SubmenuPanel extends HTMLElement {
  readonly [submenuPanelController]: SubmenuPanelController;
  requestUpdate?(): void;
  updateComplete?: Promise<unknown>;
}

/** @internal The small owner surface used when `<lr-menu>` supplies its interaction engine to
 * another trigger/popup component. Kept structural so the menu layer does not import an overlay
 * class. */
export interface ContainedMenuOwner {
  open: boolean;
  /** `null` while the owning popup is still hidden/inert awaiting initial placement. */
  readonly resolvedPlacement?: unknown;
  show(): void | Promise<void>;
  hide(options?: { focusTrigger?: boolean }): void | Promise<void>;
  /** The element that opens the menu, wherever it is in the page. */
  interactionTrigger(): HTMLElement | null | undefined;
}

/** @internal The anchor is a menubar item: drop below it and leave the inline exit key
 * unhandled so the menubar can move along. */
interface SubmenuAttachOptions {
  readonly menubar?: boolean;
  /** Runs once a closed panel has left layout, after any exit transition. */
  readonly onHidden?: () => void;
}

/** @internal Tracks an accessible name owned by a component without replacing authored names. */
export interface OwnedAriaLabel {
  owns: boolean;
  value: string | null;
}

/** @internal Keeps a computed name live while preserving author aria-label and override names. */
export function syncOwnedAriaLabel(
  target: Element,
  computed: string,
  state: OwnedAriaLabel,
  authoredOverride: boolean,
): void {
  if (state.owns && target.getAttribute('aria-label') !== state.value) {
    state.owns = false;
    state.value = null;
  }
  if (authoredOverride) {
    if (state.owns) target.removeAttribute('aria-label');
    state.owns = false;
    state.value = null;
    return;
  }
  if (target.hasAttribute('aria-label') && !state.owns) return;
  state.owns = true;
  // An empty computed attribute would suppress the element's fallback accessible name.
  state.value = computed === '' ? null : computed;
  if (computed === '') {
    if (target.hasAttribute('aria-label')) target.removeAttribute('aria-label');
  } else if (target.getAttribute('aria-label') !== computed) {
    target.setAttribute('aria-label', computed);
  }
}

/** On a menu whose level is covered by a submenu that opened in place, and on the row of that submenu. */
export const DRILLED = 'data-drilled';
