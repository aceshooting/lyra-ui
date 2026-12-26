import type { ReactiveControllerHost } from 'lit';
import { OwnedTimeout } from '../../../internal/owned-timer.js';
import { activateOverlay, type OverlayHandle } from '../../../internal/overlay-manager.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { isElementNode } from '../../../internal/dom-guards.js';
import { finiteDuration } from '../../../internal/numbers.js';
import { isKeyboardFocusEvent } from '../../../internal/focus-modality.js';
import type { LyraAppRailMode } from './app-rail-mode.js';

export interface AppRailPeekHost extends HTMLElement, ReactiveControllerHost {
  readonly autoHide: boolean;
  readonly mode: LyraAppRailMode;
  readonly peekOpenDelay: number;
  readonly peekCloseDelay: number;
  toggleCollapse(): void;
}

export interface AppRailPeekDeps {
  readonly baseEl: () => HTMLElement | null;
  readonly requestPeekingUpdate: (oldValue: boolean) => void;
  readonly emitPeekChange: (peeking: boolean) => void;
}

/**
 * Owns the `auto-hide` peek timers, pointer/focus triggers, Escape stack registration,
 * and unpin-to-peek handoff for `<lr-app-rail>`.
 */
export class AppRailPeekController {
  private readonly host: AppRailPeekHost;
  private readonly deps: AppRailPeekDeps;
  private _peeking = false;
  private readonly openTimer: OwnedTimeout;
  private readonly closeTimer: OwnedTimeout;
  private pointerInside = false;
  private keyboardFocusInside = false;
  private pointerSeen?: { x: number; y: number };
  private dismissed = false;
  private afterUnpin = false;
  private handle?: OverlayHandle;

  constructor(host: AppRailPeekHost, deps: AppRailPeekDeps) {
    this.host = host;
    this.deps = deps;
    this.openTimer = new OwnedTimeout(host);
    this.closeTimer = new OwnedTimeout(host);
  }

  get peeking(): boolean {
    return this._peeking;
  }

  private get eligible(): boolean {
    return this.host.autoHide && this.host.mode === 'icon-only' && this.host.isConnected;
  }

  clearOpen(): void {
    this.openTimer.cancel();
  }

  clearClose(): void {
    this.closeTimer.cancel();
  }

  setPeeking(next: boolean, options?: { silent?: boolean }): void {
    if (this._peeking === next || (next && !this.eligible)) return;
    const old = this._peeking;
    this._peeking = next;
    this.deps.requestPeekingUpdate(old);
    this.host.toggleAttribute('peeking', next);
    if (next) {
      this.handle = activateOverlay({
        host: this.host,
        panel: () => this.deps.baseEl(),
        modal: false,
        trapFocus: false,
        onEscape: () => this.dismiss(),
      });
    } else {
      this.handle?.deactivate({ restoreFocus: false });
      this.handle = undefined;
    }
    if (!options?.silent) this.deps.emitPeekChange(next);
  }

  reset(options?: { silent?: boolean }): void {
    this.clearOpen();
    this.clearClose();
    this.pointerInside = false;
    this.keyboardFocusInside = false;
    this.pointerSeen = undefined;
    this.dismissed = false;
    this.afterUnpin = false;
    this.setPeeking(false, options);
  }

  dismiss(): void {
    this.dismissed = true;
    this.clearOpen();
    this.clearClose();
    this.setPeeking(false);
  }

  consumeAfterUnpin(): boolean {
    if (!this.afterUnpin) return false;
    this.afterUnpin = false;
    return true;
  }

  private startOpen(immediate = false): void {
    this.clearClose();
    if (this._peeking || this.openTimer.pending || this.dismissed || !this.eligible) return;
    const delay = immediate ? 0 : finiteDuration(this.host.peekOpenDelay, 150);
    const open = (): void => {
      if (this.pointerInside || this.keyboardFocusInside) this.setPeeking(true);
    };
    if (delay === 0) {
      open();
      return;
    }
    this.openTimer.schedule(delay, open);
  }

  private startClose(): void {
    this.clearOpen();
    if (!this._peeking || this.closeTimer.pending) return;
    if (this.pointerInside || this.keyboardFocusInside) return;
    this.closeTimer.schedule(finiteDuration(this.host.peekCloseDelay, 300), () => {
      if (!this.pointerInside && !this.keyboardFocusInside) this.setPeeking(false);
    });
  }

  readonly onPointerEnter = (event: PointerEvent): void => {
    if (event.pointerType === 'touch') return;
    this.pointerInside = true;
    this.pointerSeen = { x: event.clientX, y: event.clientY };
    this.clearClose();
  };

  readonly onPointerMove = (event: PointerEvent): void => {
    if (event.pointerType === 'touch') return;
    const seen = this.pointerSeen;
    const moved =
      (event.movementX || 0) !== 0 ||
      (event.movementY || 0) !== 0 ||
      (seen !== undefined && (seen.x !== event.clientX || seen.y !== event.clientY));
    this.pointerSeen = { x: event.clientX, y: event.clientY };
    this.pointerInside = true;
    this.clearClose();
    if (moved) this.startOpen();
  };

  readonly onPointerLeave = (event: PointerEvent): void => {
    if (event.pointerType === 'touch') return;
    this.pointerInside = false;
    this.pointerSeen = undefined;
    this.clearOpen();
    if (!this.keyboardFocusInside) this.dismissed = false;
    this.startClose();
  };

  readonly onFocusIn = (event: FocusEvent): void => {
    const keyboard = isKeyboardFocusEvent(event);
    this.keyboardFocusInside = keyboard;
    if (!keyboard) return;
    this.clearClose();
    this.startOpen(true);
  };

  readonly onFocusOut = (event: FocusEvent): void => {
    const next = event.relatedTarget;
    if (isElementNode(next) && composedContains(this.host, next)) return;
    this.keyboardFocusInside = false;
    if (!this.pointerInside) this.dismissed = false;
    this.startClose();
  };

  readonly onPinClick = (): void => {
    this.afterUnpin =
      this.host.mode === 'full' && (this.pointerInside || this.keyboardFocusInside);
    this.host.toggleCollapse();
  };
}
