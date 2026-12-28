import { activeFocusFromHost } from '../../../internal/active-element.js';
import { literalSetConverter } from '../../../internal/converters.js';
import { findDeclarativeAction, isDeclarativeActionInert } from '../../../internal/declarative-overlay-action.js';
import { DocumentPointerListener } from '../../../internal/document-pointer.js';
import { isElementNode } from '../../../internal/dom-guards.js';
import { isKeyboardFocusedElement, isKeyboardFocusEvent } from '../../../internal/focus-modality.js';
import { isActionableElement, isComposedFocusAvailable } from '../../../internal/focus-navigation.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { finiteDuration } from '../../../internal/numbers.js';
import { hasAttributeOf, localNameOf, safeNodeType } from '../../../internal/safe-dom-read.js';
import { isHovered, OverlayDelayTimer } from '../../../internal/overlay-shared.js';

/**
 * Semantic role a popover's positioned surface takes on.
 *
 * `'none'` is the escape hatch for the WAI-ARIA **disclosure navigation** pattern: a list of links
 * is not an application action menu (`'menu'` announces "menu, menu item" and expects `menuitem`
 * children) and is not an interruptive surface (`'dialog'`). Under `'none'` the popover contributes
 * positioning, light dismiss, and the `aria-expanded`/`aria-controls` wiring the disclosure pattern
 * requires, while the author's own `<nav>`/`<ul>` inside owns the semantics and the accessible
 * name. No `role` and no generated `aria-label` are emitted, and the trigger carries no
 * `aria-haspopup` -- a disclosure button does not own a popup, and `aria-haspopup="none"` is an
 * invalid attribute value that axe flags as a critical violation.
 */
export type LyraPopupRole = 'dialog' | 'menu' | 'none';

export const POPUP_ROLE = literalSetConverter<LyraPopupRole>(
  ['dialog', 'menu', 'none'],
  'dialog',
);

/**
 * One keyword of the space-separated `trigger` list -- the same vocabulary, spelled the same way,
 * that `<lr-tooltip>`'s `trigger` accepts, so `trigger="hover focus"` means one thing everywhere in
 * this library.
 */
export type LyraPopoverTrigger = 'click' | 'hover' | 'focus' | 'manual' | 'hover-card';

const POPOVER_TRIGGER_KEYWORDS: readonly LyraPopoverTrigger[] = [
  'click',
  'hover',
  'focus',
  'manual',
  'hover-card',
];

/** Both interaction delays default to zero, so adopting a transient trigger never also changes
 *  how promptly a click-driven popover has always responded. */
const DEFAULT_TRIGGER_DELAY = 0;

/**
 * Canonicalizes an authored `trigger` list: keywords are lowercased, unrecognized tokens are
 * dropped, duplicates collapse, and author order is preserved.
 *
 * A list that keeps no recognized keyword resolves to `'click'` rather than to nothing, so a typo
 * cannot strand real popover content behind `show()`.
 */
export function normalizeTriggerList(next: unknown): string {
  const keywords: LyraPopoverTrigger[] = [];
  for (const token of String(next ?? '').toLowerCase().split(/\s+/)) {
    const keyword = token as LyraPopoverTrigger;
    if (POPOVER_TRIGGER_KEYWORDS.includes(keyword) && !keywords.includes(keyword)) {
      keywords.push(keyword);
    }
  }
  return keywords.length > 0 ? keywords.join(' ') : 'click';
}

export interface PopoverInteractionHooks {
  readonly open: () => boolean;
  readonly canOpen: () => boolean;
  /** Whether `lr-show` or `lr-hide` is being dispatched. */
  readonly requesting: () => boolean;
  readonly showDelay: () => number;
  readonly hideDelay: () => number;
  readonly hasVirtualAnchor: () => boolean;
  readonly isManualTrigger: () => boolean;
  readonly isHoverCard: () => boolean;
  readonly isTopmostOverlay: () => boolean;
  readonly popupElement: () => HTMLElement | null;
  readonly triggerElement: () => HTMLElement | undefined;
  readonly opensOn: (keyword: LyraPopoverTrigger) => boolean;
  readonly isInsideLightDismissBoundary: (path: EventTarget[]) => boolean;
  readonly syncTriggerA11y: () => void;
  readonly onExternalTriggerKeyDown: (event: KeyboardEvent) => void;
  readonly show: () => Promise<void>;
  readonly hide: (options?: { focusTrigger?: boolean | undefined }) => Promise<void>;
}

/**
 * Encapsulates `<lr-popover>`'s transient hover/focus/click/pinning state machine, delayed
 * show/hide timers, document light-dismiss pointer listener, and declarative `data-popover="close"`
 * handling.
 */
export class PopoverInteractionController {
  openedByInteraction = false;
  pinned = false;
  private suppressTriggerFocusOpen = false;
  /** The focus or pointer left while `lr-show` was dispatched. */
  private leftWhileRequesting = false;
  private readonly delayTimer = new OverlayDelayTimer();
  private readonly outsidePress: DocumentPointerListener;

  constructor(
    private readonly host: HTMLElement,
    private readonly hooks: PopoverInteractionHooks,
  ) {
    this.outsidePress = new DocumentPointerListener(host, (event) => this.onDocumentPointer(event));
  }

  get pendingDirection(): 'show' | 'hide' | undefined {
    return this.delayTimer.pendingDirection;
  }

  bindHostFocus(): void {
    // Listen on the host because focusout from slotted popup content never reaches the trigger.
    this.host.addEventListener('focusin', this.onSurfaceFocusIn);
    this.host.addEventListener('focusout', this.onSurfaceFocusOut);
  }

  unbindHostFocus(): void {
    this.host.removeEventListener('focusin', this.onSurfaceFocusIn);
    this.host.removeEventListener('focusout', this.onSurfaceFocusOut);
  }

  bindTrigger(trigger: HTMLElement, isExternal: boolean): void {
    if (isExternal) {
      trigger.addEventListener('click', this.onTriggerClick);
      trigger.addEventListener('keydown', this.onExternalTriggerKeyDown);
    }
    trigger.addEventListener('mouseenter', this.onTriggerPointerEnter);
    trigger.addEventListener('mouseleave', this.onTriggerPointerLeave);
    if (!this.triggerNeedsOwnFocusListeners(trigger)) return;
    trigger.addEventListener('focusin', this.onSurfaceFocusIn);
    trigger.addEventListener('focusout', this.onSurfaceFocusOut);
  }

  unbindTrigger(trigger: HTMLElement): void {
    trigger.removeEventListener('click', this.onTriggerClick);
    trigger.removeEventListener('keydown', this.onExternalTriggerKeyDown);
    trigger.removeEventListener('mouseenter', this.onTriggerPointerEnter);
    trigger.removeEventListener('mouseleave', this.onTriggerPointerLeave);
    // Remove listeners unconditionally because the trigger may have moved into or out of the host.
    trigger.removeEventListener('focusin', this.onSurfaceFocusIn);
    trigger.removeEventListener('focusout', this.onSurfaceFocusOut);
  }

  startLightDismiss(): void {
    this.outsidePress.bind();
  }

  stopLightDismiss(): void {
    this.outsidePress.unbind();
  }

  cancelPendingTransition(): void {
    this.delayTimer.cancel();
  }

  resetTransientOnClose(): void {
    this.pinned = false;
    this.openedByInteraction = false;
    this.cancelPendingTransition();
  }

  runWithSuppressedFocusOpen(fn: () => void): void {
    this.suppressTriggerFocusOpen = true;
    try {
      fn();
    } finally {
      this.suppressTriggerFocusOpen = false;
    }
  }

  isWithinPopoverSurface(target: EventTarget | null): boolean {
    if (safeNodeType(target) !== 1) return false;
    const element = target as Element;
    if (composedContains(this.host, element)) return true;
    const popup = this.hooks.popupElement();
    if (popup && composedContains(popup, element)) return true;
    const trigger = this.hooks.triggerElement();
    return trigger != null && composedContains(trigger, element);
  }

  /**
   * Runs `show()`/`hide()` after the matching delay, replacing whatever was already pending.
   *
   * `deferImmediate` keeps a zero (or negative) delay off the *current* task instead of committing
   * inline, avoiding a Lit change-in-update warning when invoked from `updated()`.
   */
  requestDelayedTransition(next: boolean, deferImmediate = false): void {
    // Decided here and not when the delay ends: the event that moved the focus is over by then.
    if (this.hooks.requesting()) {
      this.leftWhileRequesting = !next;
      return;
    }
    this.cancelPendingTransition();
    if (next && (this.hooks.open() || !this.hooks.canOpen())) return;
    const commit = (): void => {
      if (next) {
        if (this.hooks.open() || !this.hooks.canOpen()) return;
        this.openedByInteraction = true;
        this.leftWhileRequesting = false;
        void this.hooks.show();
        if (!this.hooks.open()) this.openedByInteraction = false;
        // A listener of `lr-show` took the focus away, so nothing else would close it again.
        else if (this.leftWhileRequesting) this.requestDelayedTransition(false);
      } else {
        // The user has already moved the pointer or focus away. Do not send focus back.
        void this.hooks.hide({ focusTrigger: false });
      }
    };
    const delay = Math.max(
      0,
      finiteDuration(next ? this.hooks.showDelay() : this.hooks.hideDelay(), DEFAULT_TRIGGER_DELAY),
    );
    const view = this.host.ownerDocument.defaultView;
    if (!view || (delay <= 0 && !deferImmediate)) {
      commit();
      return;
    }
    this.delayTimer.schedule(view, delay, next ? 'show' : 'hide', commit);
  }

  onTriggerClick = (): void => {
    if (this.hooks.hasVirtualAnchor()) return;
    this.hooks.syncTriggerA11y();
    if (this.hooks.isManualTrigger() || this.hooks.requesting()) return;
    this.cancelPendingTransition();
    if (this.hooks.isHoverCard()) {
      // Preview clicks dismiss the popup without pinning
      // or interfering with the owner's action and focus.
      if (this.hooks.open()) void this.hooks.hide({ focusTrigger: false });
      return;
    }
    if (this.hooks.opensOn('click') && !this.hooks.opensOn('hover') && !this.hooks.opensOn('focus')) {
      if (this.hooks.open()) void this.hooks.hide();
      else void this.hooks.show();
      return;
    }
    // Transient-mode clicks pin the popup so it survives pointer exit. The next click releases it.
    if (this.hooks.open() && this.pinned) {
      void this.hooks.hide();
      return;
    }
    if (!this.hooks.open()) {
      this.openedByInteraction = false;
      void this.hooks.show();
    }
    // Opening commits synchronously after its preflight. A veto or disabled surface must not
    // leave a pin behind for a later hover/focus reveal.
    this.pinned = this.hooks.open();
  };

  onPopupPointerEnter = (): void => {
    if (!this.hooks.opensOn('hover') || !this.hooks.open()) return;
    this.cancelPendingTransition();
  };

  onPopupPointerLeave = (event: MouseEvent): void => {
    if (!this.hooks.opensOn('hover')) return;
    this.requestInteractionClose(event.relatedTarget);
  };

  onPopupClick = (event: MouseEvent): void => {
    if (event.defaultPrevented) return;
    const path = event.composedPath();
    const hostIndex = path.indexOf(this.host);
    if (hostIndex < 0) return;
    const closeAction = findDeclarativeAction(path, 'data-popover', hostIndex, (value) => value === 'close');
    if (!closeAction) return;
    // The closest owner consumes the action even if its
    // hide is vetoed, preventing ancestor dismissal.
    event.stopPropagation();
    if (isDeclarativeActionInert(closeAction)) return;
    void this.hooks.hide({ focusTrigger: true });
  };

  private onExternalTriggerKeyDown = (event: KeyboardEvent): void => {
    this.hooks.onExternalTriggerKeyDown(event);
  };

  private onTriggerPointerEnter = (): void => {
    if (!this.hooks.opensOn('hover')) return;
    this.requestDelayedTransition(true);
  };

  private onTriggerPointerLeave = (event: MouseEvent): void => {
    if (!this.hooks.opensOn('hover')) return;
    this.requestInteractionClose(event.relatedTarget);
  };

  private onSurfaceFocusIn = (event: FocusEvent): void => {
    if (!this.hooks.opensOn('focus') || this.suppressTriggerFocusOpen) return;
    // Only keyboard focus opens or holds the popup from the
    // trigger. Once open, focus within the popup retains it.
    const trigger = this.hooks.triggerElement();
    const onTrigger = !this.hooks.open() || (trigger != null && event.composedPath().includes(trigger));
    if (onTrigger && !isKeyboardFocusEvent(event)) return;
    this.requestDelayedTransition(true);
  };

  private onSurfaceFocusOut = (event: FocusEvent): void => {
    const hover = this.hooks.opensOn('hover');
    const popup = hover ? this.hooks.popupElement() : null;
    // After pointer exit, hover-only popups stay open while focused.
    // Reconsider closing when focus leaves, respecting any pointer hold.
    const leavingHoverContent = this.openedByInteraction && popup && event.composedPath().includes(popup);
    if (!this.hooks.opensOn('focus') && !leavingHoverContent) return;
    if (hover && (isHovered(popup) || isHovered(this.hooks.triggerElement()))) return;
    this.requestInteractionClose(event.relatedTarget);
  };

  private onDocumentPointer = (event: PointerEvent): void => {
    if (!this.hooks.isTopmostOverlay()) return;
    const path = event.composedPath();
    if (this.hooks.isInsideLightDismissBoundary(path)) return;
    // Pressing an outside focusable control must let that control keep focus. Pressing empty
    // background follows `hide()`: it rescues focus from the closing popup and honours an explicit
    // return target.
    void this.hooks.hide(this.pressedFocusableOutsideTarget(path) ? { focusTrigger: false } : undefined);
  };

  private requestInteractionClose(next: EventTarget | null): void {
    if (this.pinned) return;
    if (this.isWithinPopoverSurface(next)) return;
    if (this.hasFocusWithinPopup()) return;
    this.requestDelayedTransition(false);
  }

  /** Whether focus currently resides inside the popup surface (excluding its trigger). */
  hasFocusWithinPopup(): boolean {
    // The document reports only the outermost shadow host when focus sits inside a shadow root.
    const active = activeFocusFromHost(this.host);
    if (active === null) return false;
    const trigger = this.hooks.triggerElement();
    if (trigger && composedContains(trigger, active)) return false;
    return this.isWithinPopoverSurface(active);
  }

  /** Whether keyboard focus is already on `trigger`, whose `focusin` was before it became the trigger.
   *  Focus that a closing popover returns there does not count. */
  hasKeyboardFocus(trigger: Element): boolean {
    if (this.suppressTriggerFocusOpen) return false;
    const active = activeFocusFromHost(this.host);
    return active !== null && composedContains(trigger, active) && isKeyboardFocusedElement(active);
  }

  private pressedFocusableOutsideTarget(path: readonly EventTarget[]): boolean {
    const doc = this.host.ownerDocument;
    for (const node of path) {
      if (node === doc || node === doc.body || node === doc.documentElement) break;
      if (!isElementNode(node)) continue;
      if (localNameOf(node) === 'label') return true;
      if (
        (hasAttributeOf(node, 'tabindex') || isActionableElement(node)) &&
        isComposedFocusAvailable(node)
      ) {
        return true;
      }
    }
    return false;
  }

  private triggerNeedsOwnFocusListeners(trigger: HTMLElement): boolean {
    return !composedContains(this.host, trigger);
  }
}
