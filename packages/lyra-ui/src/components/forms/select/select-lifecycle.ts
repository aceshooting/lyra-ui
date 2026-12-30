import type { Placement } from '@floating-ui/dom';
import type { PropertyValues } from 'lit';
import { activeFocusFromHost } from '../../../internal/active-element.js';
import { observeAdornments, scheduleAdornmentInsetPass } from '../../../internal/adornment-insets.js';
import {
  deferredPlaceReady as place,
  syncTopLayerRelease,
  topLayerPlacement,
  waitForDeferredPlacement,
  type DeferredOperationHandle,
} from '../../../internal/anchored-overlay-runtime.js';
import { isBarredFromValidation, isLiveDisabled } from '../../../internal/form-associated.js';
import { futureSlotElements } from '../../../internal/initial-slot-collection.js';
import { acquireNativeControlDescription, type NativeControlDescriptionLease } from '../../../internal/native-control-description.js';
import {
  activateNonmodalOverlay,
  type OverlayHandle,
} from '../../../internal/nonmodal-overlay-manager.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { isOptionElement as isLyraOptionElement } from '../../../internal/option-selection.js';
import { OwnedResizeObserver } from '../../../internal/owned-observer.js';
import { emitPopupEvent, outsidePressHandler, PopupController } from '../../../internal/popup-controller.js';
import type { PlaceStrategy, PlaceSync } from '../../../internal/positioner.js';
import { resolveEffectivePositioningStrategy, type PositioningStrategyState } from '../../../internal/positioning-strategy.js';
import { rtlAwarePlacement } from '../../../internal/rtl.js';
import { markVetoGuardWrite } from '../../../internal/veto-write-guard.js';
import {
  computeVirtualSelectWindow,
  VIRTUAL_DEFAULT_ROW_HEIGHT,
  VIRTUAL_DEFAULT_VIEWPORT_HEIGHT,
} from './select-catalog.js';
import {
  SELECT_ADORNMENT_INSET_CONFIG,
  measureVirtualListboxGeometry,
  revealSelectActiveOption,
} from './select-overlay.js';
import type { SelectSelectionController } from './select-selection.js';

export interface SelectLifecycleHost extends HTMLElement {
  readonly renderRoot: ParentNode;
  readonly disabled: boolean;
  readonly effectiveDisabled: boolean;
  readonly placement: Placement;
  readonly topLayer: boolean;
  readonly sync: PlaceSync | undefined;
  readonly multiple: boolean;
  readonly virtualize: boolean;
  readonly hasUpdated: boolean;
  readonly updateComplete: Promise<boolean>;
  open: boolean;
  requestUpdate(name?: PropertyKey, oldValue?: unknown): void;
}

export interface SelectLifecycleBindings {
  readonly internals: ElementInternals;
  readonly strategy: PositioningStrategyState;
  effectiveDirection(): 'ltr' | 'rtl';
  triggerElement(): HTMLButtonElement | undefined;
  touched(): boolean;
  optionsObserved(): boolean;
  rawOpen(): boolean;
  setRawOpen(next: boolean): void;
  setListboxHidden(next: boolean): void;
  setListboxRendered(next: boolean): void;
  listboxPositioned(): boolean;
  setListboxPositioned(next: boolean): void;
  virtualScrollTop(): number;
  setVirtualScrollTop(next: number): void;
  cleanup(): DeferredOperationHandle | undefined;
  setCleanup(next: DeferredOperationHandle | undefined): void;
  settleTransition(event: 'lr-after-show' | 'lr-after-hide'): Promise<void>;
  seedFirstRenderState(fn: () => void): void;
}

/** Stateful popup, positioning, virtual-scroll, adornment, and external-description controller for `<lr-select>`. */
export class SelectLifecycleController {
  readonly popupController: PopupController;
  readonly adornmentObserver: OwnedResizeObserver;

  overlayHandle?: OverlayHandle;
  restoreFocusOnClose = true;
  /** What the current placement was computed for; `undefined` while an open list still needs one. */
  positionedDirection?: 'ltr' | 'rtl' | 'any';
  placedTopLayer?: boolean;
  isFirstUpdate = true;
  openVetoed = false;
  /** The open or close transition whose after-event is still due. */
  private settling?: Promise<void>;
  openStateGeneration = 0;
  pendingOpenTransitionStart?: boolean;
  suppressedOpenLifecycleGeneration?: number;
  virtualViewportHeight = VIRTUAL_DEFAULT_VIEWPORT_HEIGHT;
  virtualRowHeight = VIRTUAL_DEFAULT_ROW_HEIGHT;
  lastVirtualSliceKey = '';
  localDescriptionIds = '';
  private externalDescriptionLease?: NativeControlDescriptionLease;
  private pendingPositioningStrategy?: PlaceStrategy;
  private overlayActivatedInUpdate = false;

  private readonly dismissWithoutFocus = (): void => {
    this.restoreFocusOnClose = false;
    void this.hide();
  };

  constructor(
    private readonly host: SelectLifecycleHost,
    private readonly bind: SelectLifecycleBindings,
    private readonly sel: SelectSelectionController,
  ) {
    this.popupController = new PopupController({
      host,
      popup: () => host.renderRoot.querySelector('[part="listbox"]'),
      emit: (name, cancelable) => emitPopupEvent(host, name, cancelable),
      onPointer: outsidePressHandler(host, {
        overlay: () => this.overlayHandle,
        dismiss: this.dismissWithoutFocus,
      }),
    });
    this.adornmentObserver = new OwnedResizeObserver(host, (entries) =>
      scheduleAdornmentInsetPass(host, this.adornmentObserver, SELECT_ADORNMENT_INSET_CONFIG, entries),
    );
  }

  show(): Promise<void> {
    if (this.host.open || isLiveDisabled(this.host)) return Promise.resolve();
    const settled = this.popupController.wait(true);
    this.host.open = true;
    return settled;
  }

  hide(): Promise<void> {
    if (!this.host.open) return Promise.resolve();
    const settled = this.popupController.wait(false);
    this.host.open = false;
    return settled;
  }

  applyOpenState(next: boolean): void {
    const old = this.bind.rawOpen();
    if (this.pendingOpenTransitionStart === undefined) this.pendingOpenTransitionStart = old;
    this.openStateGeneration++;
    this.bind.setRawOpen(next);
    this.host.requestUpdate('open', old);
  }

  /** Stops a running transition and releases every show() and hide() caller. */
  private cancelTransition(): void {
    this.settling = undefined;
    this.popupController.cancel();
  }

  forceCloseOpenState(): void {
    this.restoreFocusOnClose = false;
    this.pendingPositioningStrategy = undefined;
    this.overlayActivatedInUpdate = false;
    this.bind.setListboxHidden(true);
    this.bind.setListboxRendered(false);
    const isClosing = this.bind.rawOpen() || this.pendingOpenTransitionStart === true;
    this.cancelTransition();
    if (!this.bind.rawOpen()) {
      if (isClosing) this.suppressedOpenLifecycleGeneration = this.openStateGeneration;
      if (this.host.hasAttribute('open')) this.host.removeAttribute('open');
      return;
    }
    this.applyOpenState(false);
    this.suppressedOpenLifecycleGeneration = this.openStateGeneration;
  }

  syncExternalDescription(): void {
    if (!this.host.isConnected) return;
    const target = this.host.renderRoot.querySelector<HTMLElement>('[part="trigger"]');
    if (!target) return;
    if (this.externalDescriptionLease) this.externalDescriptionLease.update(target);
    else {
      this.externalDescriptionLease = acquireNativeControlDescription(
        this.host,
        target,
        () => this.localDescriptionIds,
      );
    }
  }

  releaseExternalDescription(): void {
    this.externalDescriptionLease?.release();
    this.externalDescriptionLease = undefined;
  }

  connected(): void {
    if (this.host.hasUpdated) this.syncExternalDescription();
    if (this.host.hasUpdated && this.host.multiple) {
      this.adornmentObserver.resume();
      scheduleAdornmentInsetPass(this.host, this.adornmentObserver, SELECT_ADORNMENT_INSET_CONFIG);
    }
    if (this.sel.optionRefreshDeferred) {
      this.sel.optionRefreshDeferred = false;
      this.sel.flushOptionRefresh();
    }
    this.sel.updateValidity();
    if (this.host.hasUpdated) {
      const { open } = this.host;
      queueMicrotask(() => {
        // Nothing reported a change of the options while they were out of the document.
        if (this.host.isConnected) {
          this.sel.adornments.clear();
          this.sel.flushOptionRefresh();
        }
        if (open) this.reconnectOpenPopup();
      });
    }
  }

  willUpdate(changed: PropertyValues): void {
    this.isFirstUpdate = !this.host.hasUpdated;
    if (
      this.isFirstUpdate &&
      (this.sel.pendingInitialDefaultValue !== undefined || this.sel.pendingInitialValue !== undefined)
    ) {
      this.sel.resolvingPendingInitialSelection = true;
      try {
        if (this.sel.pendingInitialDefaultValue !== undefined) {
          const pending = this.sel.pendingInitialDefaultValue;
          this.sel.pendingInitialDefaultValue = undefined;
          this.sel.assignDefaultValue(pending);
        }
        if (this.sel.pendingInitialValue !== undefined) {
          const pending = this.sel.pendingInitialValue;
          this.sel.pendingInitialValue = undefined;
          this.sel.assignValue(pending);
        }
      } finally {
        this.sel.resolvingPendingInitialSelection = false;
      }
    }
    this.bind.seedFirstRenderState(() => {
      const options = futureSlotElements(this.host).filter(isLyraOptionElement);
      if (options.length && !this.bind.optionsObserved()) this.sel.applyOptions(options);
    });
    this.announceOpenTransition(changed);
    if (changed.has('open') && !this.openVetoed) this.bind.setListboxPositioned(false);
    if (this.host.open && this.host.isConnected) {
      this.bind.setListboxHidden(false);
      this.bind.setListboxRendered(true);
    }
    if (changed.has('open') && !this.openVetoed) {
      // Only a selected option starts active, so the catalog is read only when there is one.
      const navigable = this.host.open && this.sel.selectedOptions.length > 0 ? this.sel.navigableOptions() : [];
      this.sel.setActiveIndex(
        navigable.findIndex((option) => this.sel.selectedIndex.members.has(option)),
        navigable,
      );
    }
    if (changed.has('open') && !this.host.open) {
      this.pendingPositioningStrategy = undefined;
      this.overlayActivatedInUpdate = false;
    } else if (
      this.host.open &&
      this.host.isConnected &&
      (changed.has('open') ||
        changed.has('placement') ||
        changed.has('positioningStrategy') ||
        changed.has('topLayer') ||
        changed.has('sync'))
    ) {
      // Read cascading positioning strategy while `[part="listbox"]` is still hidden and empty,
      // and activate the overlay before `render()` unhides and populates option rows so stack-base
      // reads and `--lr-overlay-stack-index` writes do not trigger redundant subtree recalcs.
      this.pendingPositioningStrategy = resolveEffectivePositioningStrategy(
        this.host,
        this.bind.strategy.authored,
        'absolute',
      );
      if (changed.has('open') && !this.openVetoed && this.host.hasUpdated) {
        this.activateOverlayEntry();
        this.overlayActivatedInUpdate = true;
      }
    }
  }

  private announceOpenTransition(changed: PropertyValues): void {
    this.openVetoed = false;
    if (
      !changed.has('open') ||
      this.isFirstUpdate ||
      this.suppressedOpenLifecycleGeneration === this.openStateGeneration
    ) {
      return;
    }
    if (changed.get('open') === this.host.open) {
      // show() and hide() in one task: nothing is announced, so nothing settles. A transition still
      // running in this direction releases the callers itself.
      this.openVetoed = true;
      if (!this.settling) this.cancelTransition();
      return;
    }
    const opening = this.host.open;
    if (!this.host.isConnected) {
      if (!opening) emitPopupEvent(this.host, 'lr-hide', false);
      else this.openVetoed = true;
      return;
    }
    const generation = this.openStateGeneration;
    this.openVetoed = this.popupController.announce(opening, () => {
      // Newer writes, disablement, and removal own the result even if the request is vetoed.
      if (
        this.host.isConnected &&
        this.openStateGeneration === generation &&
        (opening || !isLiveDisabled(this.host))
      ) {
        this.bind.setRawOpen(!opening);
        this.host.toggleAttribute('open', !opening);
      }
    });
    if (this.host.open && (!this.host.isConnected || isLiveDisabled(this.host))) {
      this.forceCloseOpenState();
    }
    if (!this.host.isConnected || this.openStateGeneration !== generation || opening !== this.host.open) {
      this.openVetoed = this.host.open === changed.get('open');
      if (!this.openVetoed) return;
      // A listener reversed the request. A transition still running the other way is the result, so
      // it finishes and releases its callers itself.
      if (this.settling) this.popupController.release(opening ? 'lr-after-show' : 'lr-after-hide');
      else this.cancelTransition();
      return;
    }
    // A listener can disable the control while cancelling a close; the platform close still wins.
    if (this.openVetoed && isLiveDisabled(this.host) && !this.host.open) {
      this.openVetoed = false;
    }
  }

  revealActiveOption(): void {
    if (!this.host.isConnected || !this.host.open || !this.bind.listboxPositioned() || !this.bind.cleanup()) return;
    const listbox = this.host.renderRoot.querySelector<HTMLElement>('[part="listbox"]');
    if (this.host.virtualize) {
      this.measureVirtualRows(listbox);
    }
    const nextScroll = revealSelectActiveOption({
      listbox,
      activeId: this.bind.triggerElement()?.getAttribute('aria-activedescendant') ?? null,
      virtualize: this.host.virtualize,
      activeOption: this.sel.activeOption,
      projection: this.host.virtualize ? this.sel.virtualProjection : undefined,
      viewportHeight: this.virtualViewportHeight,
      rowHeight: this.virtualRowHeight,
    });
    if (nextScroll !== null && nextScroll !== this.bind.virtualScrollTop()) {
      queueMicrotask(() => {
        if (this.host.isConnected && this.host.open && this.bind.virtualScrollTop() !== nextScroll) {
          this.bind.setVirtualScrollTop(nextScroll);
        }
      });
    }
  }

  private measureVirtualRows(listbox: HTMLElement | null): void {
    const measured = measureVirtualListboxGeometry(listbox, this.virtualViewportHeight, this.virtualRowHeight);
    this.virtualViewportHeight = measured.viewportHeight;
    this.virtualRowHeight = measured.rowHeight;
  }

  private releasePlacement(): void {
    this.bind.cleanup()?.();
    this.bind.setCleanup(undefined);
    this.positionedDirection = undefined;
  }

  private releaseOverlay(restoreFocus: boolean): void {
    this.overlayHandle?.deactivate({ restoreFocus });
    this.overlayHandle = undefined;
    this.popupController.unbindPointer();
  }

  private isDirectionSensitivePlacement(): boolean {
    return this.host.placement !== 'top' && this.host.placement !== 'bottom';
  }

  positionListbox(): void {
    this.releasePlacement();
    this.positionedDirection = this.isDirectionSensitivePlacement() ? this.bind.effectiveDirection() : 'any';
    const anchor = this.host.renderRoot.querySelector('[part="trigger"]') as HTMLElement | null;
    const listbox = this.host.renderRoot.querySelector('[part="listbox"]') as HTMLElement | null;
    if (!anchor || !listbox) return;
    this.placedTopLayer = syncTopLayerRelease(listbox, this.placedTopLayer, this.host.topLayer);
    const strategy =
      this.pendingPositioningStrategy ??
      resolveEffectivePositioningStrategy(this.host, this.bind.strategy.authored, 'absolute');
    this.pendingPositioningStrategy = undefined;
    const operation = place(anchor, listbox, {
      placement: rtlAwarePlacement(this.host.placement, this.host),
      ...topLayerPlacement(this.host.topLayer, strategy),
      sync: this.host.sync,
    });
    this.bind.setCleanup(operation);
    void operation.ready.then((positioned) => {
      if (this.bind.cleanup() !== operation || !this.host.isConnected) return;
      // A list that is closed right now may be open again before its update, which decides. Without a
      // direction, that update positions an open list anew.
      if (!positioned) {
        this.positionedDirection = undefined;
        this.settling = undefined;
        if (!this.host.open) return;
        this.restoreFocusOnClose = false;
        const generation = this.openStateGeneration + 1;
        this.forceCloseOpenState();
        emitPopupEvent(this.host, 'lr-hide', false);
        void this.host.updateComplete.then(() => {
          if (!this.host.open && this.openStateGeneration === generation) {
            emitPopupEvent(this.host, 'lr-after-hide', false);
          }
        });
        return;
      }
      this.bind.setListboxPositioned(true);
      this.revealActiveOption();
    });
  }

  readonly onListboxScroll = (event: Event): void => {
    if (!this.host.virtualize) return;
    const listbox = event.currentTarget as HTMLElement | null;
    if (!listbox) return;
    this.measureVirtualRows(listbox);
    const projection = this.sel.virtualProjection;
    const nextWindow = computeVirtualSelectWindow(
      projection.entries.length,
      listbox.scrollTop,
      this.virtualViewportHeight,
      this.virtualRowHeight,
    );
    const key = `${nextWindow.start}:${nextWindow.end}`;
    if (key !== this.lastVirtualSliceKey) {
      this.lastVirtualSliceKey = key;
      this.bind.setVirtualScrollTop(listbox.scrollTop);
    }
  };

  private activateOverlayEntry(): void {
    this.releasePlacement();
    this.overlayHandle?.deactivate({ restoreFocus: false });
    this.restoreFocusOnClose = true;
    this.overlayHandle = activateNonmodalOverlay({
      host: this.host,
      panel: () => this.host.renderRoot.querySelector('[part="listbox"]') as HTMLElement | null,
      onEscape: () => void this.hide(),
      onBackdrop: this.dismissWithoutFocus,
      restoreFocusTo: () => this.bind.triggerElement() ?? null,
    });
  }

  activateListboxOverlay(): void {
    if (this.overlayActivatedInUpdate) {
      this.overlayActivatedInUpdate = false;
    } else {
      this.activateOverlayEntry();
    }
    this.popupController.bindPointer();
    this.positionListbox();
  }

  teardownListboxOverlay(restoreFocus = this.restoreFocusOnClose): void {
    this.releasePlacement();
    const active = activeFocusFromHost(this.host);
    const shouldRestore =
      restoreFocus &&
      this.host.isConnected &&
      !isLiveDisabled(this.host) &&
      active !== null &&
      composedContains(this.host, active);
    this.releaseOverlay(shouldRestore);
    this.restoreFocusOnClose = true;
  }

  reconnectOpenPopup(): void {
    if (!this.host.isConnected || !this.host.open) return;
    this.activateListboxOverlay();
  }

  settleTransition(event: 'lr-after-show' | 'lr-after-hide', silent = false): Promise<void> {
    const settling = this.popupController.settle(event, {
      silent,
      settled: () => { this.settling = undefined; },
      waitForPosition: () => waitForDeferredPlacement(() => this.bind.cleanup()),
      conceal: () => {
        this.bind.setListboxHidden(true);
        this.bind.setListboxRendered(false);
        this.bind.setVirtualScrollTop(0);
        this.lastVirtualSliceKey = '';
      },
    });
    this.settling = settling;
    const done = (): void => {
      if (this.settling === settling) this.settling = undefined;
    };
    void settling.then(done, done);
    return settling;
  }

  updated(changed: PropertyValues): void {
    this.syncExternalDescription();
    if (changed.has('multiple')) {
      if (!this.host.multiple) this.adornmentObserver.clear();
      else {
        observeAdornments(this.host.renderRoot, this.adornmentObserver);
        scheduleAdornmentInsetPass(this.host, this.adornmentObserver, SELECT_ADORNMENT_INSET_CONFIG);
      }
    }
    const suppressOpenLifecycle =
      changed.has('open') && this.suppressedOpenLifecycleGeneration === this.openStateGeneration;
    const shouldRefreshPosition =
      this.host.open &&
      this.host.isConnected &&
      (changed.has('placement') ||
        changed.has('positioningStrategy') ||
        changed.has('topLayer') ||
        changed.has('sync') ||
        this.positionedDirection === undefined ||
        (this.isDirectionSensitivePlacement() && this.positionedDirection !== this.bind.effectiveDirection()));
    if (changed.has('open') && !this.openVetoed) {
      if (this.host.open && this.host.isConnected) {
        this.activateListboxOverlay();
        if (this.isFirstUpdate) void this.settleTransition('lr-after-show', true);
        else if (!suppressOpenLifecycle) void this.bind.settleTransition('lr-after-show');
      } else if (!this.host.open) {
        this.teardownListboxOverlay(this.host.isConnected && this.restoreFocusOnClose);
        if (this.isFirstUpdate) this.cancelTransition();
        else if (!suppressOpenLifecycle && this.host.isConnected) {
          void this.bind.settleTransition('lr-after-hide');
        }
      } else {
        this.teardownListboxOverlay(false);
      }
    } else if (changed.has('open') && this.openVetoed) {
      this.restoreFocusOnClose = true;
      if (shouldRefreshPosition) this.positionListbox();
    } else if (shouldRefreshPosition) {
      this.positionListbox();
    }
    if (changed.has('activeIndex') || changed.has('options')) this.revealActiveOption();
    this.host.toggleAttribute(
      'data-invalid',
      !isBarredFromValidation(this.host, this.bind.internals) &&
        this.bind.touched() &&
        !this.bind.internals.validity.valid,
    );
    if (changed.has('open')) {
      this.pendingOpenTransitionStart = undefined;
      this.suppressedOpenLifecycleGeneration = undefined;
    }
    this.pendingPositioningStrategy = undefined;
    this.overlayActivatedInUpdate = false;
  }

  disconnected(): void {
    this.pendingPositioningStrategy = undefined;
    this.overlayActivatedInUpdate = false;
    this.adornmentObserver.disconnect();
    this.sel.selectedWrites.clear();
    markVetoGuardWrite(this.sel.selectionWriteGuard);
    this.bind.setListboxHidden(true);
    this.bind.setListboxRendered(false);
    this.bind.setListboxPositioned(false);
    this.bind.setVirtualScrollTop(0);
    this.lastVirtualSliceKey = '';
    this.releaseExternalDescription();
    this.cancelTransition();
    this.releasePlacement();
    this.sel.typeBuffer.clear();
    this.releaseOverlay(false);
    this.host.open = false;
  }

  adopted(reconnect: () => void): void {
    this.pendingPositioningStrategy = undefined;
    this.overlayActivatedInUpdate = false;
    markVetoGuardWrite(this.sel.selectionWriteGuard);
    this.cancelTransition();
    this.releaseExternalDescription();
    if (this.host.hasUpdated) this.syncExternalDescription();
    this.releasePlacement();
    this.bind.setListboxPositioned(false);
    this.releaseOverlay(false);
    this.sel.typeBuffer.clear();
    this.sel.unknownOptionCache.clear();
    this.host.requestUpdate();
    queueMicrotask(reconnect);
  }
}
