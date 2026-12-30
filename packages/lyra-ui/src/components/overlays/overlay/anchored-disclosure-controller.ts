import type { ReactiveController, ReactiveControllerHost } from 'lit';
import { settlePopupTransition } from '../../../internal/anchored-overlay-runtime.js';
import { ModalOpenRequest } from '../../../internal/modal-open-request.js';
import { OverlayTransitionGate } from '../../../internal/overlay-shared.js';

type DisclosureLifecycleEvent = 'lr-show' | 'lr-hide' | 'lr-after-show' | 'lr-after-hide';

/** What a host supplies to {@link AnchoredDisclosureController}. */
export interface AnchoredDisclosureOptions {
  host: HTMLElement & ReactiveControllerHost;
  /** The host's committed open state. */
  isOpen: () => boolean;
  /** Whether the host may not be open, for example while disabled. No listener can keep it open. */
  mustClose: () => boolean;
  /** Writes the host's open state (and whatever else rides on it). */
  setOpen: (next: boolean) => void;
  /** Dispatches a lifecycle event; returns whether a listener cancelled it. */
  emit: (name: DisclosureLifecycleEvent, cancelable: boolean) => boolean;
  /** The element the host animates, or null when none is rendered. */
  popup: () => HTMLElement | null;
  /** Starts the host's registered exit/enter animation; undefined when motion is disabled. */
  animate: (showing: boolean, popup: HTMLElement) => Animation | undefined;
  /**
   * Resolves true when the popup is placed and the open may reveal. `isCurrent` is false once a
   * newer transition superseded this one; a host with a placement-failure policy applies it here.
   */
  readyToShow: (isCurrent: () => boolean) => Promise<boolean>;
  /** Settled-closed bookkeeping (for example hiding the popup part), after `data-closing` clears. */
  afterHide: () => void;
}

/**
 * Show, hide and settle for an anchored disclosure (popover, tooltip): the veto-then-commit
 * lifecycle events, a gate that coalesces re-entrant requests, a settle token that supersedes an
 * in-flight transition, the exit animation, and the `data-closing` marker. Hosts keep their own
 * preconditions, open-state write, placement policy and motion; the settle ordering is the
 * library's one, `settlePopupTransition`.
 */
export class AnchoredDisclosureController implements ReactiveController {
  private token = 0;
  private animation?: Animation;
  private readonly gate = new OverlayTransitionGate();
  private readonly preflight = new ModalOpenRequest();

  constructor(private readonly options: AnchoredDisclosureOptions) {
    options.host.addController(this);
  }

  /** A pending after-event must not announce a transition the detached host left behind. */
  hostDisconnected(): void {
    this.reset();
  }

  get open(): boolean {
    return this.options.isOpen();
  }

  /** Whether `lr-show` or `lr-hide` is being dispatched. A pointer or focus interaction that a
   *  listener causes meanwhile, such as focus moving to or from the trigger, asks for nothing. */
  get requesting(): boolean {
    return this.preflight.active;
  }

  /** Handle a repeated or initial value. Once a transition starts, even before first render,
   *  return false for a reversal so the host supersedes the pending transition. */
  handleOpenWrite(open: boolean, hasUpdated: boolean): boolean {
    if (open === this.open) this.keep(open);
    else if (!hasUpdated && !this.requesting && this.token === 0) this.options.setOpen(open);
    else return false;
    return true;
  }

  /** Records an `open` write that equals the committed state: made by a listener of the running
   *  `lr-show` or `lr-hide`, it asks to keep that state. */
  keep(open: boolean): void {
    this.preflight.coalesce(open);
  }

  /**
   * Opens unless a listener cancels `lr-show`, asks to close again, `refuse()` returns true (checked after the
   * event, for example a peer that will not close), or a connected host is detached or adopted
   * during preflight. A vetoed or aborted open re-syncs the `open` attribute.
   */
  show(refuse?: () => boolean): Promise<void> {
    const { host } = this.options;
    this.preflight.coalesce(true);
    if (this.open) return Promise.resolve();
    return this.gate.request(true, () => {
      const wasConnected = host.isConnected;
      const ownerDocument = host.ownerDocument;
      this.preflight.begin(true);
      const allowed = (prevented: boolean): boolean =>
        this.preflight.commits(true, prevented, this.options.mustClose()) &&
        !this.leftOriginDocument(wasConnected, ownerDocument);
      const refused = !allowed(this.options.emit('lr-show', true)) || refuse?.() === true || !allowed(false);
      this.preflight.finish();
      if (refused) {
        this.syncOpenAttribute();
        return;
      }
      this.cancelAnimation();
      host.removeAttribute('data-closing');
      this.options.setOpen(true);
      return this.settle('lr-after-show');
    });
  }

  /** Closes unless a listener cancels `lr-hide` or asks to open again; `beforeClose` runs once the
   *  close is committed. */
  hide(beforeClose?: () => void): Promise<void> {
    const { host } = this.options;
    this.preflight.coalesce(false);
    if (!this.open) return Promise.resolve();
    return this.gate.request(false, () => {
      const wasConnected = host.isConnected;
      const ownerDocument = host.ownerDocument;
      this.preflight.begin(false);
      const prevented = this.options.emit('lr-hide', !this.options.mustClose());
      const refused = !this.preflight.commits(false, prevented, this.options.mustClose());
      this.preflight.finish();
      if (refused) {
        this.syncOpenAttribute();
        return;
      }
      if (this.leftOriginDocument(wasConnected, ownerDocument)) {
        if (!this.open) return;
        beforeClose?.();
        this.reset();
        this.options.setOpen(false);
        this.options.afterHide();
        return;
      }
      return this.forceClose(beforeClose);
    });
  }

  /** The close half of `hide()` without the veto point, for structural teardown. */
  forceClose(beforeClose?: () => void): Promise<void> {
    if (!this.open) return Promise.resolve();
    beforeClose?.();
    this.cancelAnimation();
    this.options.setOpen(false);
    if (this.open) return Promise.resolve();
    if (this.options.host.isConnected) this.options.host.setAttribute('data-closing', '');
    return this.settle('lr-after-hide');
  }

  /** Supersedes any in-flight settle and clears the exit state, without a lifecycle event. */
  reset(): void {
    if (this.token !== 0) this.token++;
    this.cancelAnimation();
    this.options.host.removeAttribute('data-closing');
  }

  /**
   * Waits for render, placement (on show), the host's motion and settled-closed layout (on hide),
   * then emits the matching `lr-after-*` event. A newer transition silently supersedes this one.
   */
  settle(event: 'lr-after-show' | 'lr-after-hide'): Promise<void> {
    const { options } = this;
    const token = ++this.token;
    const showing = event === 'lr-after-show';
    const isCurrent = (): boolean => this.token === token;
    return settlePopupTransition({
      host: options.host,
      isCurrent,
      waitForPosition: showing ? () => options.readyToShow(isCurrent) : undefined,
      animate: async () => {
        if (!options.host.isConnected) return;
        const popup = options.popup();
        const animation = popup ? options.animate(showing, popup) : undefined;
        this.animation = animation;
        await animation?.finished.catch(() => undefined);
        if (isCurrent()) this.cancelAnimation();
      },
      conceal: showing ? undefined : () => {
        options.host.removeAttribute('data-closing');
        options.afterHide();
      },
      onSettled: () => { options.emit(event, false); },
    });
  }

  private leftOriginDocument(wasConnected: boolean, ownerDocument: Document): boolean {
    const { host } = this.options;
    return wasConnected && (!host.isConnected || host.ownerDocument !== ownerDocument);
  }

  /** A vetoed transition must leave the reflected attribute agreeing with the property. */
  private syncOpenAttribute(): void {
    this.options.host.toggleAttribute('open', this.open);
  }

  private cancelAnimation(): void {
    this.animation?.cancel();
    this.animation = undefined;
  }
}
