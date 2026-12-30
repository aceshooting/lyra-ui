import type { TemplateResult, nothing } from 'lit';
import type { ReactiveControllerHost } from 'lit';
import { NativeModalCarrier } from '../../../internal/native-modal-carrier.js';
import { ModalSurfaceController } from '../../../internal/modal-surface-controller.js';
import {
  activateOverlay,
  type OverlayHandle,
} from '../../../internal/overlay-manager.js';
import { activeFocusFromHost } from '../../../internal/active-element.js';
import { composedContains } from '../../../internal/composed-tree.js';
import {
  cancelDeferredFocusReturn,
  type DeferredFocusReturnPass,
} from '../../../internal/deferred-focus-return.js';
import { focusFirstAvailable } from '../../../internal/focus-navigation.js';
import { collectFocusableElements } from '../../../internal/focus-traversal.js';
import { isHtmlElement } from '../../../internal/dom-guards.js';
import { resolveOverlayTriggerById } from '../../../internal/overlay-shared.js';
import {
  acquireAriaOwnership,
  type AriaOwnershipLease,
} from '../../../internal/aria-ownership.js';
import { prefersReducedMotion } from '../../../internal/motion.js';
import { waitForTransitionSettle } from '../../../internal/css-motion-time.js';
import type { LyraAppRailMode } from './app-rail-mode.js';

export interface AppRailMobileOverlayHost extends HTMLElement, ReactiveControllerHost {
  readonly hasUpdated: boolean;
  readonly mode: LyraAppRailMode;
  readonly open: boolean;
  readonly trigger: HTMLElement | null;
  readonly for: string;
  readonly focusFallback: HTMLElement | string | null;
  readonly triggerCollapses: boolean;
}

export interface AppRailMobileOverlayDeps {
  readonly baseEl: () => HTMLElement | null;
  readonly toggleEl: () => HTMLButtonElement | null;
  readonly resolvedHotkeyShortcuts: () => string | null;
  readonly requestCloseOverlay: () => void;
}

/**
 * Owns the mobile overlay lifecycle, native modal surface, focus return (sync + deferred),
 * toggle reparenting, and external trigger ARIA ownership for `<lr-app-rail>`.
 */
export class AppRailMobileOverlayController {
  private readonly host: AppRailMobileOverlayHost;
  private readonly deps: AppRailMobileOverlayDeps;
  private _overlayActive = false;
  private _panelHidden = true;
  private panelHideToken = 0;
  private panelHideSettle?: { cancel(): void };
  private justOpened = false;
  private overlayHandle?: OverlayHandle;
  private readonly nativeModal: NativeModalCarrier;
  private readonly modalSurface: ModalSurfaceController;
  private explicitTrigger?: HTMLElement;
  private overlayReturnTarget: HTMLElement | null = null;
  private overlayOpener: HTMLElement | null = null;
  private overlayReturnIsExplicit = false;
  private restoreFallbackTabIndex?: () => void;
  private triggerAria?: AriaOwnershipLease;
  private connectionSerial = 0;

  constructor(host: AppRailMobileOverlayHost, deps: AppRailMobileOverlayDeps) {
    this.host = host;
    this.deps = deps;
    this.nativeModal = new NativeModalCarrier(host, {
      onCancel: () => {
        if (this.overlayHandle?.isTopmost()) this.deps.requestCloseOverlay();
      },
      onUnexpectedClose: () => {
        if (this.overlayHandle?.isTopmost()) this.deps.requestCloseOverlay();
        if (this._overlayActive) this.modalSurface.show();
      },
    });
    this.modalSurface = new ModalSurfaceController(host, this.nativeModal);
  }

  get active(): boolean {
    return this._overlayActive;
  }

  get panelHidden(): boolean {
    return this._panelHidden;
  }

  get nativeModalRequested(): boolean {
    return this.nativeModal.requested;
  }

  setExplicitTrigger(trigger: HTMLElement | undefined): void {
    this.explicitTrigger = trigger;
  }

  private cancelPanelHideSettle(): void {
    const settle = this.panelHideSettle;
    this.panelHideSettle = undefined;
    settle?.cancel();
  }

  private hideClosedPanel(): void {
    this.panelHideToken++;
    this.cancelPanelHideSettle();
    const baseEl = this.deps.baseEl();
    baseEl?.removeAttribute('data-sliding');
    if (this.host.mode === 'mobile' && !this.host.open) {
      this._panelHidden = true;
      if (baseEl) baseEl.hidden = true;
    }
  }

  private async settlePanelHidden(): Promise<void> {
    const token = ++this.panelHideToken;
    this.cancelPanelHideSettle();
    await this.host.updateComplete;
    if (token !== this.panelHideToken || this._overlayActive || this.host.mode !== 'mobile') return;
    const baseEl = this.deps.baseEl();
    if (!baseEl || !baseEl.hasAttribute('data-sliding')) {
      this.hideClosedPanel();
      return;
    }
    const settle = waitForTransitionSettle(baseEl, this.host, {
      reducedMotion: prefersReducedMotion(this.host),
    });
    this.panelHideSettle = settle;
    await settle.finished;
    if (this.panelHideSettle === settle) this.panelHideSettle = undefined;
    if (token !== this.panelHideToken || this._overlayActive || this.host.mode !== 'mobile') return;
    this.hideClosedPanel();
  }

  syncTransition(): void {
    const next = this.host.mode === 'mobile' && this.host.open;
    if (next === this._overlayActive) {
      if (this.host.mode !== 'mobile') {
        this.panelHideToken++;
        this.cancelPanelHideSettle();
        this._panelHidden = false;
      } else if (!this.host.open && !this.deps.baseEl()?.hasAttribute('data-sliding')) {
        this._panelHidden = true;
      }
      return;
    }
    const baseEl = this.deps.baseEl();
    const animate = this.host.hasUpdated && this.host.mode === 'mobile' && !prefersReducedMotion(this.host);
    if (next) {
      this.panelHideToken++;
      this.cancelPanelHideSettle();
      if (animate && baseEl) {
        if (baseEl.hidden) {
          baseEl.hidden = false;
          // Flush the parked off-edge transform before `:host([open])` reflects so the slide-in animates.
          void baseEl.offsetWidth;
        }
        baseEl.toggleAttribute('data-sliding', true);
      }
      this._panelHidden = false;
    } else if (animate && baseEl) {
      baseEl.toggleAttribute('data-sliding', true);
      this._panelHidden = false;
    } else {
      this.panelHideToken++;
      this.cancelPanelHideSettle();
      this._panelHidden = this.host.mode === 'mobile';
      if (baseEl) baseEl.hidden = this._panelHidden;
    }
    this._overlayActive = next;
    this.placeToggle(next);
    if (next) {
      this.justOpened = true;
      this.activate();
    } else {
      this.deactivate(this.host.mode === 'mobile');
    }
  }

  syncAfterRender(): void {
    if (this._overlayActive) {
      this.overlayHandle?.resume();
      this.modalSurface.show();
    }
    this.placeToggle(this._overlayActive);
    this.syncExternalTriggerA11y();
    const baseEl = this.deps.baseEl();
    if (
      baseEl?.hasAttribute('data-sliding') &&
      (this.host.mode !== 'mobile' ||
        !baseEl
          .getAnimations()
          .some(
            (animation) =>
              'transitionProperty' in animation && animation.transitionProperty === 'transform',
          ))
    ) {
      baseEl.removeAttribute('data-sliding');
    }
    if (!this._overlayActive && this.host.mode === 'mobile' && !this._panelHidden) {
      if (baseEl?.hasAttribute('data-sliding') && this.host.isConnected) {
        void this.settlePanelHidden();
      } else {
        this.hideClosedPanel();
      }
    }
    if (this.justOpened) {
      this.justOpened = false;
      this.overlayHandle?.focusInitial();
    }
  }

  onConnected(): void {
    this.connectionSerial += 1;
    this.modalSurface.reconnect({
      isOpen: () => this.host.mode === 'mobile' && this.host.open,
      overlay: () => this.overlayHandle,
      activate: () => this.activate(),
    });
  }

  beginDisconnect(): number {
    const serial = this.connectionSerial;
    this.explicitTrigger = undefined;
    this.overlayReturnTarget = null;
    this.overlayOpener = null;
    this.panelHideToken++;
    this.cancelPanelHideSettle();
    this._panelHidden = true;
    this.deps.baseEl()?.removeAttribute('data-sliding');
    cancelDeferredFocusReturn(this.host);
    // Suspend before modalSurface.disconnect() so a synchronous reconnect flushed during hide()
    // cannot have its newly resumed overlay handle suspended right afterward.
    this.overlayHandle?.suspend();
    this.modalSurface.disconnect();
    this.restoreFallbackTabIndex?.();
    this.releaseExternalTriggerA11y();
    return serial;
  }

  shouldReplayConnect(serial: number): boolean {
    return this.host.isConnected && this.connectionSerial !== serial;
  }

  onAdopted(): void {
    this.explicitTrigger = undefined;
    this.overlayReturnTarget = null;
    this.overlayOpener = null;
    this.panelHideToken++;
    this.cancelPanelHideSettle();
    this._panelHidden = true;
    this.deps.baseEl()?.removeAttribute('data-sliding');
    cancelDeferredFocusReturn(this.host);
    this.overlayHandle?.deactivate({ restoreFocus: false });
    this.overlayHandle = undefined;
    this.modalSurface.disconnect();
    this.restoreFallbackTabIndex?.();
    this.releaseExternalTriggerA11y();
  }

  dismissBackdrop(): void {
    this.overlayHandle?.dismissBackdrop();
  }

  readonly onPanelTransition = (event: TransitionEvent): void => {
    if (event.target === event.currentTarget && event.propertyName === 'transform') {
      this.deps.baseEl()?.removeAttribute('data-sliding');
      if (!this._overlayActive && this.host.mode === 'mobile') {
        this.hideClosedPanel();
      }
    }
  };

  renderModal(content: TemplateResult, options: { label: string }): TemplateResult {
    return this.nativeModal.render(content, options);
  }

  renderHelperSlot(): TemplateResult | typeof nothing {
    return this.nativeModal.renderHelperSlot();
  }

  private resolveExternalTrigger(): HTMLElement | null {
    return this.host.trigger ?? resolveOverlayTriggerById(this.host, this.host.for ?? '') ?? null;
  }

  private resolveFocusFallback(): HTMLElement | null {
    const value = this.host.focusFallback;
    if (!value) return null;
    const target =
      typeof value === 'string'
        ? ((this.host.getRootNode() as Document | ShadowRoot).getElementById?.(value) ?? null)
        : value;
    return isHtmlElement(target) && target.ownerDocument === this.host.ownerDocument ? target : null;
  }

  private activate(): void {
    this.modalSurface.prepare();
    const explicitTrigger = this.explicitTrigger;
    this.explicitTrigger = undefined;
    const restoreFocusTo = explicitTrigger ?? this.resolveExternalTrigger() ?? undefined;
    this.overlayReturnIsExplicit = explicitTrigger !== undefined;
    const active = activeFocusFromHost(this.host);
    this.overlayOpener =
      active &&
      typeof (active as HTMLElement).focus === 'function' &&
      !composedContains(this.host, active)
        ? (active as HTMLElement)
        : null;
    this.overlayReturnTarget = restoreFocusTo ?? this.overlayOpener;
    this.overlayHandle = activateOverlay({
      host: this.host,
      panel: () => this.host.shadowRoot?.querySelector<HTMLElement>('[part="panel"]') ?? null,
      onEscape: () => this.deps.requestCloseOverlay(),
      onBackdrop: () => this.deps.requestCloseOverlay(),
      restoreFocusTo,
      preferredInitialFocus: () => {
        const panel = this.host.shadowRoot?.querySelector<HTMLElement>('[part="panel"]') ?? null;
        if (!panel) return null;
        const toggle = this.deps.toggleEl();
        const stops = collectFocusableElements(panel).filter((stop) => stop !== toggle);
        return stops[0] ?? panel;
      },
      lockScroll: true,
      suspendWhenUnrendered: true,
      deferredReturn: this.deferredReturnPass,
    });
  }

  private deactivate(restoreFocus = true): void {
    this.modalSurface.hide();
    this.nativeModal.prepare(false);
    const handle = this.overlayHandle;
    this.overlayHandle = undefined;
    if (handle && restoreFocus && !this.overlayReturnIsExplicit) {
      const external = this.resolveExternalTrigger();
      if (external && external !== this.overlayReturnTarget) {
        this.overlayReturnTarget = external;
        handle.updateRestoreFocusTo(external);
      }
    }
    handle?.deactivate({ restoreFocus });
  }

  private readonly deferredReturnPass = (): DeferredFocusReturnPass => {
    const candidates = [this.overlayReturnTarget, this.overlayOpener];
    return {
      candidates: () => [...candidates, this.deps.toggleEl()],
      isCurrent: () => !this._overlayActive,
      fallback: () => {
        if (!this.focusHostFallback()) focusFirstAvailable([this.resolveFocusFallback()]);
      },
    };
  };

  private focusHostFallback(): boolean {
    if (!this.host.hasAttribute('tabindex')) {
      this.host.setAttribute('tabindex', '-1');
      const view = this.host.ownerDocument.defaultView;
      const onFocusChange = (): void => {
        if (activeFocusFromHost(this.host) === this.host) return;
        restore();
      };
      const restore = (): void => {
        this.host.removeEventListener('blur', onFocusChange);
        view?.removeEventListener('focus', onFocusChange);
        if (this.host.getAttribute('tabindex') === '-1') this.host.removeAttribute('tabindex');
        this.restoreFallbackTabIndex = undefined;
      };
      this.restoreFallbackTabIndex = restore;
      this.host.addEventListener('blur', onFocusChange);
      view?.addEventListener('focus', onFocusChange);
    }
    if (focusFirstAvailable(this.host)) return true;
    this.restoreFallbackTabIndex?.();
    return false;
  }

  placeToggle(insidePanel: boolean): void {
    const toggle = this.deps.toggleEl();
    const panel = this.deps.baseEl();
    if (!toggle || !panel) return;
    if (insidePanel) {
      if (panel.firstChild !== toggle) panel.insertBefore(toggle, panel.firstChild);
      return;
    }
    if (toggle.parentNode !== panel.parentNode) panel.parentNode?.insertBefore(toggle, panel);
  }

  syncExternalTriggerA11y(): void {
    if (!this.host.isConnected) {
      this.releaseExternalTriggerA11y();
      return;
    }
    const mobile = this.host.mode === 'mobile';
    const trigger = mobile || this.host.triggerCollapses ? this.resolveExternalTrigger() : null;
    if (!trigger) {
      this.releaseExternalTriggerA11y();
      return;
    }
    const panel = this.deps.baseEl();
    const contribution = {
      attributes: {
        'aria-expanded': (mobile ? this.host.open : this.host.mode === 'full') ? 'true' : 'false',
        'aria-keyshortcuts': this.deps.resolvedHotkeyShortcuts(),
      },
      controls: panel ? [panel] : [],
    };
    if (this.triggerAria) this.triggerAria.update(trigger, contribution);
    else this.triggerAria = acquireAriaOwnership(trigger, contribution);
  }

  releaseExternalTriggerA11y(): void {
    this.triggerAria?.release();
    this.triggerAria = undefined;
  }
}
