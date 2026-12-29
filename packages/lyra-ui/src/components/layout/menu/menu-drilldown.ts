import { html as staticHtml, unsafeStatic } from 'lit/static-html.js';
import { html, type TemplateResult } from 'lit';
import { activeFocusFromHost, composedParentElement, safeDeepActiveElement } from '../../../internal/active-element.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { chevronIcon } from '../../../internal/icons.js';
import { DRILLED, type MenuFocusTarget } from '../../../internal/menu-shared.js';
import { tag } from '../../../internal/prefix.js';
import type { LyraMenuItem } from './menu-item.class.js';

/** Where the submenus of a menu open: beside their row, or in place of the rows. */
export type LyraMenuSubmenuLayout = 'flyout' | 'drilldown';

/** What a level needs of its `<lr-menu>`, named here because that class imports this module. */
interface DrillMenu extends HTMLElement {
  readonly drilldown: MenuDrilldown;
  readonly renderRoot: ParentNode;
  readonly submenuLayout: LyraMenuSubmenuLayout;
  requestUpdate(): void;
  readonly interactionOpen: boolean;
  coverLevel(row: LyraMenuItem): void;
  uncoverLevel(): void;
  returnFocusNear(row: LyraMenuItem): void;
}

/** Plays the way back on the level that is shown again. */
export const RETURNED = 'data-returned';

/** Whether the submenus below `element` open in place. The root menu decides for its whole tree. */
export function drillsDown(element: Element): boolean {
  let root: DrillMenu | undefined;
  for (let node: Element | null = element; node; node = composedParentElement(node)) {
    if (node.localName !== tag('menu')) continue;
    root = node as DrillMenu;
    if (!node.hasAttribute('data-submenu')) break;
  }
  return root?.submenuLayout === 'drilldown';
}

function enclosingMenu(element: Element): DrillMenu | undefined {
  let node = composedParentElement(element);
  while (node && node.localName !== tag('menu')) node = composedParentElement(node);
  return (node as DrillMenu | null) ?? undefined;
}

/** One menu's place in a drilldown: the level it covers, and the level that covers it. */
export class MenuDrilldown {
  /** Whether this menu, as an open submenu, covers the level of its row. */
  active = false;
  private parent: DrillMenu | undefined;
  private row: LyraMenuItem | undefined;
  private child: MenuDrilldown | undefined;

  constructor(private readonly menu: DrillMenu) {}

  /** Whether an open submenu covers this menu's own level, which then has neither a role nor a tab stop. */
  get covered(): boolean {
    return this.child !== undefined;
  }

  /** Whether closing this level shows the one that it covers, so that focus goes back to its row. */
  get returnsToParent(): boolean {
    return this.active && this.parent?.interactionOpen === true;
  }

  /** The first row of a covering level, which leads one level up. */
  get backRow(): LyraMenuItem | null {
    return this.active ? this.menu.renderRoot.querySelector<LyraMenuItem>('[part~="back"]') : null;
  }

  /** Decides the layout as the submenu of `row` opens, and returns where focus goes. */
  enter(row: LyraMenuItem, focus: MenuFocusTarget): MenuFocusTarget {
    this.active = drillsDown(row);
    const parent = this.active ? enclosingMenu(row) : undefined;
    if (!parent) return focus;
    const level = parent.drilldown;
    this.parent = parent;
    this.row = row;
    parent.coverLevel(row);
    // Focus must not stay on a row that is about to be covered.
    const focused = activeFocusFromHost(parent, safeDeepActiveElement);
    if (focused && composedContains(parent, focused) && !composedContains(this.menu, focused)) {
      if (focused !== row) row.focus();
      if (focus === 'none') focus = 'first';
    }
    level.child = this;
    parent.removeAttribute(RETURNED);
    this.mark(true);
    return focus;
  }

  /** Focus has left the covered row, which can take none until its level is shown again. */
  settle(): void {
    if (this.parent?.drilldown.child === this) this.row!.removeAttribute('tabindex');
  }

  /** Shows the covered level again. */
  leave(): void {
    const { parent } = this;
    if (parent?.drilldown.child !== this) return;
    parent.drilldown.child = undefined;
    parent.setAttribute(RETURNED, '');
    this.mark(false);
    parent.uncoverLevel();
  }

  private mark(covered: boolean): void {
    for (const element of [this.parent!, this.row!]) {
      element.toggleAttribute(DRILLED, covered);
      // Later, because a menu that closes also closes the level that covers it, during its own update.
      queueMicrotask(() => element.requestUpdate());
    }
  }

  /** After a level with focus was removed, focus goes to its row in the nearest level that is left. */
  recoverFocus(): void {
    let level: MenuDrilldown = this;
    while (level.parent && !level.parent.isConnected) level = level.parent.drilldown;
    level.parent?.returnFocusNear(level.row!);
  }

  /** `name` localizes the accessible name; `fallback` stands for a row without any name. */
  renderBack(name: (label: string) => string, fallback: string): TemplateResult | undefined {
    if (!this.active || !this.row) return undefined;
    const { row } = this;
    const rowName = row.rowName || fallback;
    const label = row.getTextLabel() || rowName;
    // The tag of the row it stands for is registered.
    const item = unsafeStatic(row.localName === tag('dropdown-item') ? tag('dropdown-item') : tag('menu-item'));
    return staticHtml`<${item} part="back" aria-label=${name(rowName)} .size=${row.size}
      >${html`<span slot="start">${chevronIcon()}</span>`}${label}</${item}>`;
  }
}
