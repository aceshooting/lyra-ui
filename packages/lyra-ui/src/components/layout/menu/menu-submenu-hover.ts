import { OwnedTimeout } from '../../../internal/owned-timer.js';
import { drillsDown } from './menu-drilldown.js';
import type { LyraMenuItem } from './menu-item.class.js';

/** How long the pointer must rest on a submenu parent before its submenu opens, in ms. Short
 *  enough not to feel sticky, long enough that sweeping the cursor down a list opens nothing. */
const SUBMENU_OPEN_DELAY = 150;

/** How long an open submenu survives the pointer leaving its parent row, in ms. This is the
 *  tolerance that lets the cursor cut diagonally across the rows below on its way to the
 *  submenu -- deliberately longer than the open delay, so crossing a *sibling* submenu parent
 *  in transit neither dismisses the open one nor opens the sibling. */
const SUBMENU_CLOSE_DELAY = 300;

/** What the hover needs of the menu whose rows it opens. */
interface HoverMenu {
  isOpen(): boolean;
  openRow(): LyraMenuItem | undefined;
  /** Whether `row` belongs to the menu and is available. */
  canOpen(row: LyraMenuItem): boolean;
  /** Opens the submenu of `row` in place of any other one, without moving the focus. */
  open(row: LyraMenuItem): void;
  holdsFocus(row: LyraMenuItem): boolean;
}

/**
 * Pointer intent for the submenus of one menu, told from its surface rather than from each row: an
 * open submenu is DOM-nested inside the row that opened it, so a pointer anywhere within that
 * submenu still counts as over the parent row, "still inside this branch". That, plus the close
 * delay being longer than the open delay, is what lets the cursor cut diagonally across the rows
 * in between without the submenu vanishing.
 *
 * Focus is deliberately never moved: the pointer opens a submenu, it does not claim the keyboard.
 */
export class SubmenuHover {
  private readonly openTimer: OwnedTimeout;
  private readonly closeTimer: OwnedTimeout;
  /** The row the pending close belongs to. */
  private closing: LyraMenuItem | undefined;

  constructor(private readonly host: Element, private readonly menu: HoverMenu) {
    this.openTimer = new OwnedTimeout(host);
    this.closeTimer = new OwnedTimeout(host);
  }

  /** The pointer is over `row` of the menu, or over none of its rows. */
  over(row: LyraMenuItem | undefined): void {
    if (!this.menu.isOpen() || drillsDown(this.host)) return;
    this.openTimer.cancel();
    const opened = this.menu.openRow();
    if (opened && opened === row) this.cancelClose();
    else if (opened) this.scheduleClose(opened);
    if (!row || row === opened || !row.hasSubmenu || !this.menu.canOpen(row)) return;
    this.openTimer.schedule(SUBMENU_OPEN_DELAY, () => {
      // The row may have been removed, hidden or inerted while the pointer rested on it.
      if (this.menu.isOpen() && this.menu.canOpen(row)) this.menu.open(row);
    });
  }

  /** Leaving the popup entirely is the same intent as hovering a different row -- with one
   *  exception: crossing the gap between a popup and its own submenu fires this too, which is
   *  why it schedules rather than closes. */
  leave(): void {
    this.openTimer.cancel();
    const opened = drillsDown(this.host) ? undefined : this.menu.openRow();
    if (opened) this.scheduleClose(opened);
  }

  /** A click or a key press decides what is open. A hover still waiting to open would undo it: it
   *  brings a submenu back that Escape closed a moment earlier. */
  cancelOpen(): void {
    this.openTimer.cancel();
  }

  /** Every submenu but the one of `keep` closes now. A pending close for one of the others is stale;
   *  leaving it armed would make the next row's close request look already scheduled. */
  closedExcept(keep?: LyraMenuItem): void {
    if (this.closing !== keep) this.cancelClose();
  }

  /** Forgets every pending open and close. */
  clear(): void {
    this.openTimer.cancel();
    this.cancelClose();
  }

  private cancelClose(): void {
    this.closeTimer.cancel();
    this.closing = undefined;
  }

  private scheduleClose(row: LyraMenuItem): void {
    // A pending close for this same row keeps its original deadline; one armed for a row that has
    // since closed is replaced, so the submenu open now always gets a close of its own.
    if (this.closeTimer.pending && this.closing === row) return;
    this.closing = row;
    this.closeTimer.schedule(SUBMENU_CLOSE_DELAY, () => {
      this.closing = undefined;
      // A submenu the keyboard is inside was opened deliberately; dismissing it because the
      // pointer wandered off would strand focus on an element about to become invisible.
      if (row.submenuOpen && !this.menu.holdsFocus(row)) void row.closeSubmenu();
    });
  }
}
