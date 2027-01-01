import type { PropertyValues } from 'lit';
import {
  deferredPlaceReady as place,
  syncTopLayerRelease,
  topLayerPlacement,
  waitForDeferredPlacement,
  type DeferredOperationHandle,
} from '../../../internal/anchored-overlay-runtime.js';
import {
  activateNonmodalOverlay,
  type OverlayHandle,
} from '../../../internal/nonmodal-overlay-manager.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { activeFocusFromHost } from '../../../internal/active-element.js';
import { finiteNumber } from '../../../internal/numbers.js';
import { ModalOpenRequest } from '../../../internal/modal-open-request.js';
import { PopupController, emitPopupEvent, outsidePressHandler } from '../../../internal/popup-controller.js';
import { LazyPreloadGate, preloadLazyChildren } from '../../../internal/preload-lazy-children.js';
import { resolveEffectivePositioningStrategy } from '../../../internal/positioning-strategy.js';
import { rtlAwarePlacement } from '../../../internal/rtl.js';
import { normalizeDateInputPlacement, type LyraDateInputPlacement } from './date-input-format.js';

export interface DateInputPopupElement extends HTMLElement {
  readonly hasUpdated: boolean;
  readonly renderRoot: HTMLElement | DocumentFragment;
  readonly readonly: boolean;
  readonly placement: LyraDateInputPlacement;
  readonly distance: number;
  readonly topLayer: boolean;
  requestUpdate(name?: PropertyKey, oldValue?: unknown): void;
}

export interface DateInputPopupHooks {
  isDisabled(): boolean;
  getOpen(): boolean;
  getDirection(): 'ltr' | 'rtl';
  setOpen(next: boolean): void;
  setPopupHidden(hidden: boolean): void;
  setPopupPositioned(positioned: boolean): void;
  setCalendarReady(ready: boolean): void;
  getCalendarReady(): boolean;
  hide(): Promise<void>;
  emitShowHide(name: 'lr-show' | 'lr-hide', cancelable: boolean): CustomEvent<null>;
  awaitHostUpdate(): Promise<unknown>;
}

/**
 * Coordinates the calendar popup's open/close veto lifecycle, Floating UI placement, top-layer
 * promotion, nonmodal overlay registration, and cross-document disconnect/adopt teardown.
 */
export class DateInputPopupManager {
  cleanupFn?: DeferredOperationHandle;
  overlayHandle?: OverlayHandle;
  private placedTopLayer?: boolean;
  private placedDirection?: 'ltr' | 'rtl';
  private notifyPopupSettlement = false;
  private preflight = new ModalOpenRequest();
  /** Whether the current opening was announced with `lr-show`, so that its end is reported too. */
  private announcedOpen = false;
  private transitionCompletion?: { opening: boolean; promise: Promise<void> };
  private readonly calendarPreload: LazyPreloadGate;
  private forcingClose = false;
  private restorePopupFocusOnClose = false;
  readonly popupController: PopupController;

  constructor(
    private readonly host: DateInputPopupElement,
    private readonly hooks: DateInputPopupHooks,
  ) {
    this.calendarPreload = new LazyPreloadGate(host);
    this.popupController = new PopupController({
      host: host as never,
      popup: () => host.renderRoot.querySelector('[part="popup"]'),
      emit: (name, cancelable) =>
        this.notifyPopupSettlement && emitPopupEvent(host as never, name, cancelable),
      // A press in a higher overlay must leave this popup open.
      onPointer: outsidePressHandler(host, {
        overlay: () => this.overlayHandle,
        dismiss: () => { void this.changeOpen(false, true, false); },
      }),
    });
  }

  changeOpen(next: boolean, notify: boolean, restoreFocus = false): Promise<void> {
    const old = this.hooks.getOpen();
    const opening = next && !this.host.readonly && !this.hooks.isDisabled();
    const requesting = this.preflight.coalesce(opening);
    if (
      notify &&
      this.transitionCompletion?.opening === opening &&
      (opening === old || requesting)
    ) {
      return this.transitionCompletion.promise;
    }
    // An `open` write commits at once, also from a listener of the running request.
    if (opening === old || (notify && requesting)) {
      if (next !== old) this.host.toggleAttribute('open', old);
      // Restoring the attribute writes `open` again; this request came last.
      this.preflight.coalesce(opening);
      return Promise.resolve();
    }
    const live = this.host.hasUpdated && this.host.isConnected;
    const previous = this.transitionCompletion;
    let finish!: (transition?: Promise<void>) => void;
    const settled = new Promise<void>((resolve) => { finish = resolve; });
    this.transitionCompletion = { opening, promise: settled };
    if (live && notify) {
      const preflight = this.preflight;
      const announced = this.announcedOpen;
      preflight.begin(opening);
      const request = opening
        ? this.hooks.emitShowHide('lr-show', true)
        : this.hooks.emitShowHide('lr-hide', !this.forcingClose);
      const blocked = this.host.readonly || this.hooks.isDisabled();
      const superseded = preflight.superseded(opening);
      const commits = preflight.commits(opening, request.defaultPrevented, blocked);
      preflight.finish();
      const left = !this.host.isConnected || preflight !== this.preflight;
      if (left || !commits) {
        // A listener wrote `open` and then asked for the state it had before.
        if (!left && superseded && this.hooks.getOpen() !== old) void this.changeOpen(old, false);
        // Writes to `open` in the listener are silent; the opening they returned to is the announced one.
        if (!left && this.hooks.getOpen() === old) this.announcedOpen = announced;
        this.host.toggleAttribute('open', this.hooks.getOpen());
        if (this.transitionCompletion?.promise === settled) this.transitionCompletion = previous;
        finish();
        return settled;
      }
      this.transitionCompletion = { opening, promise: settled };
    }
    // Only an accepted reversal supersedes the earlier direction's waiters.
    finish(live ? this.popupController.wait(opening) : undefined);
    this.notifyPopupSettlement = notify;
    this.announcedOpen = opening && live && notify;
    this.restorePopupFocusOnClose ||= restoreFocus;
    this.hooks.setOpen(opening);
    if (opening && this.host.isConnected) {
      this.startCalendarPreload();
    } else if (!opening) {
      this.cancelPendingPreload();
    }
    this.host.requestUpdate('open', old);
    if (live) void this.settleTransition(opening ? 'lr-after-show' : 'lr-after-hide');
    return settled;
  }

  private startCalendarPreload(): void {
    const started = this.calendarPreload.run(
      preloadLazyChildren(this.host, 'date-input', ['date-picker']),
      async () => {
        this.hooks.setCalendarReady(true);
        if (this.host.isConnected && this.hooks.getOpen()) await this.hooks.awaitHostUpdate();
      },
    );
    this.hooks.setCalendarReady(!started);
  }

  private cancelPendingPreload(): void {
    this.calendarPreload.cancel();
    this.hooks.setCalendarReady(true);
  }

  /** Closes with a non-cancelable `lr-hide`: a disabled or readonly field cannot stay open. */
  forceClose(): void {
    this.cancelPendingPreload();
    this.forcingClose = true;
    try {
      void this.hooks.hide();
    } finally {
      this.forcingClose = false;
    }
  }

  willUpdate(changed: PropertyValues): void {
    if (changed.has('open')) {
      if (this.hooks.getOpen() && this.host.isConnected) {
        this.popupController.bindPointer();
      } else {
        this.popupController.unbindPointer();
      }
      this.hooks.setPopupPositioned(false);
    }
    if (this.hooks.getOpen()) this.hooks.setPopupHidden(false);
  }

  updated(changed: PropertyValues): void {
    const open = this.hooks.getOpen();
    const ready = this.hooks.getCalendarReady();
    const becameReady = changed.has('calendarReady') && ready;
    if (
      changed.has('open') ||
      becameReady ||
      (open && ready && (
        changed.has('placement') || changed.has('distance') || changed.has('topLayer') ||
        this.placedDirection !== this.hooks.getDirection()
      ))
    ) {
      this.cleanupFn?.();
      this.cleanupFn = undefined;
      if (open && ready && this.host.isConnected) {
        this.positionPopup();
      }
    }
    if (changed.has('open') || becameReady) {
      if (open && ready && this.host.isConnected) {
        const popup = this.host.renderRoot.querySelector('[part="popup"]') as HTMLElement | null;
        if (popup) this.activateOverlay();
      } else if (!open) {
        // Direct `open = false` bypasses hide(true). Check focus before deactivation and style
        // recalculation hide the calendar and strand focus on the body. For outside presses, this
        // microtask precedes the default focus action in Chromium, Firefox and WebKit, so the
        // pressed target still wins after a brief return to the trigger.
        const popup = this.host.renderRoot.querySelector('[part="popup"]') as HTMLElement | null;
        const focusWasInsidePopup =
          popup !== null &&
          composedContains(popup, activeFocusFromHost(this.host));
        this.overlayHandle?.deactivate({
          restoreFocus: this.restorePopupFocusOnClose || focusWasInsidePopup,
        });
        this.overlayHandle = undefined;
        this.restorePopupFocusOnClose = false;
      }
    }
  }

  reconnectOpenPopup(): void {
    if (!this.host.isConnected || !this.hooks.getOpen()) return;
    this.popupController.bindPointer();
    this.cleanupFn?.();
    this.startCalendarPreload();
    if (this.calendarPreload.active) return;
    if (!this.positionPopup()) return;
    this.activateOverlay();
  }

  /**
   * Cancels transitions and captures DOM leases so the caller can release them after
   * `super.disconnectedCallback()`, avoiding synchronous adoption reentrancy.
   */
  prepareDisconnect(): () => void {
    this.cancelPendingPreload();
    // Removal ends an opening that `lr-show` announced, unless its `lr-hide` is running already.
    if (this.announcedOpen && this.hooks.getOpen() && !this.preflight.requests(false)) {
      this.hooks.emitShowHide('lr-hide', false);
    }
    this.announcedOpen = false;
    // Removal ends the running request, so a later one starts a new transition.
    if (this.preflight.active) this.preflight = new ModalOpenRequest();
    this.hooks.setPopupHidden(true);
    this.popupController.cancel();
    const cleanup = this.cleanupFn;
    this.cleanupFn = undefined;
    const overlayHandle = this.overlayHandle;
    this.overlayHandle = undefined;
    this.popupController.unbindPointer();
    this.restorePopupFocusOnClose = false;
    return () => {
      cleanup?.();
      overlayHandle?.deactivate({ restoreFocus: false });
    };
  }

  releaseForAdoption(): void {
    this.cancelPendingPreload();
    this.popupController.cancel();
    const cleanup = this.cleanupFn;
    this.cleanupFn = undefined;
    const overlayHandle = this.overlayHandle;
    this.overlayHandle = undefined;
    this.popupController.unbindPointer();
    cleanup?.();
    overlayHandle?.deactivate({ restoreFocus: false });
  }

  private positionPopup(): boolean {
    const anchor = this.host.renderRoot.querySelector('[part="input-wrapper"]') as HTMLElement | null;
    const popup = this.host.renderRoot.querySelector('[part="popup"]') as HTMLElement | null;
    if (!anchor || !popup) return false;
    this.placedTopLayer = syncTopLayerRelease(popup, this.placedTopLayer, this.host.topLayer);
    const direction = this.placedDirection = this.hooks.getDirection();
    this.cleanupFn = place(anchor, popup, {
      placement: rtlAwarePlacement(normalizeDateInputPlacement(this.host.placement), this.host, direction),
      offset: finiteNumber(this.host.distance, 0),
      ...topLayerPlacement(
        this.host.topLayer,
        resolveEffectivePositioningStrategy(this.host, undefined, 'fixed'),
      ),
    });
    this.watchPopupPlacement(this.cleanupFn);
    return true;
  }

  private activateOverlay(): void {
    this.overlayHandle?.deactivate({ restoreFocus: false });
    this.overlayHandle = activateNonmodalOverlay({
      host: this.host,
      panel: () => this.host.renderRoot.querySelector('[part="popup"]') as HTMLElement | null,
      onEscape: () => { void this.changeOpen(false, true, true); },
      onBackdrop: () => { void this.changeOpen(false, true, false); },
    });
  }

  private watchPopupPlacement(operation: DeferredOperationHandle): void {
    void operation.ready.then((positioned) => {
      if (this.cleanupFn !== operation || !this.hooks.getOpen() || !this.host.isConnected) return;
      this.hooks.setPopupPositioned(positioned);
      if (!positioned) {
        this.popupController.release('lr-after-show');
        if (this.announcedOpen) this.forceClose();
        else void this.changeOpen(false, false);
        this.hooks.setPopupHidden(true);
      }
    });
  }

  private settleTransition(event: 'lr-after-show' | 'lr-after-hide'): Promise<void> {
    return this.popupController.settle(event, {
      waitForPosition: async (stale) => {
        if (this.calendarPreload.pending) await this.calendarPreload.pending;
        if (stale() || !this.hooks.getOpen()) return false;
        const positioned = await waitForDeferredPlacement(() => this.cleanupFn);
        if (stale() || !this.hooks.getOpen()) return false;
        return positioned;
      },
      conceal: () => { this.hooks.setPopupHidden(true); },
    });
  }
}
