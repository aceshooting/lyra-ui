import type { ReactiveControllerHost, TemplateResult, nothing } from 'lit';
import { composedAccessibilityText } from '../../../internal/accessibility-visibility.js';
import { resolveIdReferencesIn } from '../../../internal/aria-reflection.js';
import { NativeModalCarrier } from '../../../internal/native-modal-carrier.js';
import { ModalSurfaceController } from '../../../internal/modal-surface-controller.js';
import {
  leaseInlineStyleProperty,
  type InlineStylePropertyLease,
} from '../../../internal/style-property-lease.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { activateOverlay, type OverlayHandle } from '../../../internal/overlay-manager.js';
import { activeFocusFromHost } from '../../../internal/active-element.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { repairComposedFocus } from '../../../internal/focus-navigation.js';
import { collectComposedFocusTargets } from '../../../internal/focus-traversal.js';
import { cancelDeferredFocusReturn } from '../../../internal/deferred-focus-return.js';
import {
  acquireAriaOwnership,
  type AriaOwnershipLease,
} from '../../../internal/aria-ownership.js';
import { nextId } from '../../../internal/a11y.js';
import { isHtmlElement } from '../../../internal/dom-guards.js';
import { resolveOverlayTriggerById } from '../../../internal/overlay-shared.js';

/** Focus-restoration options accepted by `collapsePane()`. */
export interface LyraMultiSplitCollapsePaneOptions {
  /** Whether closing an open floating drawer restores focus (default `true`). */
  readonly restoreFocus?: boolean | undefined;
  /** Explicit focus target when closing an open floating drawer; `null` skips restoration. */
  readonly returnFocusTo?: HTMLElement | null | undefined;
}

export interface MultiSplitFloatingDrawerHost extends HTMLElement, ReactiveControllerHost {
  readonly hasUpdated: boolean;
  readonly renderRoot: HTMLElement | DocumentFragment;
  readonly open: boolean;
  readonly trigger: HTMLElement | null;
  readonly for: string;
}

export interface MultiSplitFloatingDrawerDeps {
  readonly panelCount: () => number;
  readonly baseEl: () => HTMLElement | undefined;
  readonly collapsingIndex: () => number;
  readonly collapseState: () => 'wide' | 'rail' | 'floating';
  readonly paneExpanded: () => boolean;
  readonly ownedPanels: () => readonly HTMLElement[];
  readonly isDividerDisabled: (index: number) => boolean;
  readonly requestClose: () => void;
}

/**
 * Owns the responsive `'floating'` drawer's modal surface, top-layer geometry lease, dialog ARIA
 * semantics, external trigger ARIA lease, and focus relocation / restoration for `<lr-multi-split>`.
 */
export class MultiSplitFloatingDrawerController {
  private readonly host: MultiSplitFloatingDrawerHost;
  private readonly deps: MultiSplitFloatingDrawerDeps;
  private overlayActive = false;
  private justOpened = false;
  private overlayHandle?: OverlayHandle;
  private readonly nativeModal: NativeModalCarrier;
  private readonly modalSurface: ModalSurfaceController;
  private nativeModalView?: Window & typeof globalThis;
  private nativeModalResizeObserver?: ResizeObserver;
  private floatingFrame?: HTMLElement;
  private readonly floatingGeometry = new Map<string, InlineStylePropertyLease>();
  private openingBlockSize = 0;
  private triggerAria?: AriaOwnershipLease;
  private triggerPanel?: HTMLElement;
  private generatedTriggerPanelId?: string;
  private overlayReturnTarget: HTMLElement | null = null;
  private overlayOpener: HTMLElement | null = null;
  private floatingDialogPanel: HTMLElement | null = null;
  private floatingDialogPreviousRole: string | null = null;
  private floatingDialogPreviousAriaModal: string | null = null;
  private pendingCloseOptions?: LyraMultiSplitCollapsePaneOptions;
  private explicitReturnTarget?: HTMLElement | null;

  constructor(host: MultiSplitFloatingDrawerHost, deps: MultiSplitFloatingDrawerDeps) {
    this.host = host;
    this.deps = deps;
    this.nativeModal = new NativeModalCarrier(host, {
      onCancel: () => {
        if (this.overlayHandle?.isTopmost()) this.deps.requestClose();
      },
      onUnexpectedClose: () => {
        if (this.overlayHandle?.isTopmost()) this.deps.requestClose();
        if (this.overlayActive) this.modalSurface.show();
      },
    });
    this.modalSurface = new ModalSurfaceController(
      host,
      this.nativeModal,
      () => this.deps.baseEl() ?? null,
    );
  }

  get helperMount(): HTMLElement | null {
    return this.nativeModal.helperMount;
  }

  get currentOverlayOpener(): HTMLElement | null {
    return this.overlayOpener;
  }

  get currentOverlayReturnTarget(): HTMLElement | null {
    return this.overlayReturnTarget;
  }

  get floatingPanelEl(): HTMLElement | null {
    const index = this.deps.collapsingIndex();
    return index === -1 ? null : (this.deps.ownedPanels()[index] ?? null);
  }

  setPendingCloseOptions(options: LyraMultiSplitCollapsePaneOptions | undefined): void {
    // Copied, because the close reads them a microtask later and the caller may reuse the object.
    this.pendingCloseOptions = options && { restoreFocus: options.restoreFocus, returnFocusTo: options.returnFocusTo };
  }

  clearPendingCloseOptions(): void {
    this.pendingCloseOptions = undefined;
  }

  syncOpenTransition(): void {
    const next = this.deps.collapseState() === 'floating' && this.host.open;
    if (next !== this.overlayActive) {
      this.overlayActive = next;
      if (next) {
        this.pendingCloseOptions = undefined;
        this.justOpened = true;
        this.activate();
      } else {
        const closeOptions = this.pendingCloseOptions;
        this.pendingCloseOptions = undefined;
        this.deactivate(closeOptions);
      }
    } else if (next) {
      this.pendingCloseOptions = undefined;
    }
    const floatingPanel = this.floatingPanelEl;
    if (
      this.overlayActive &&
      this.host.isConnected &&
      floatingPanel &&
      floatingPanel !== this.floatingDialogPanel
    ) {
      this.retarget();
    }
  }

  syncAfterRender(): void {
    if (this.overlayActive) {
      this.syncNativeModalGeometry();
      this.modalSurface.show();
    }
    this.syncExternalTriggerA11y();
    if (this.justOpened) {
      this.justOpened = false;
      this.overlayHandle?.focusInitial();
    }
  }

  onConnected(): void {
    if (this.host.hasUpdated && this.overlayActive) {
      this.modalSurface.prepare();
      if (this.overlayHandle?.isActive()) this.applyFloatingDialogSemantics();
    }
    this.modalSurface.reconnect({
      isOpen: () => this.overlayActive,
      overlay: () => this.overlayHandle,
      activate: () => this.activate(),
    });
    if (this.host.hasUpdated) this.syncExternalTriggerA11y();
  }

  onDisconnected(): void {
    this.pendingCloseOptions = undefined;
    // Suspend before modalSurface.disconnect() so a synchronous reconnect flushed during hide()
    // cannot have its freshly resumed handle suspended right afterward.
    this.overlayHandle?.suspend();
    this.modalSurface.disconnect();
    this.stopNativeModalGeometry();
    this.releaseFloatingDialogSemantics();
    cancelDeferredFocusReturn(this.host);
    this.releaseExternalTriggerA11y();
  }

  onAdopted(): void {
    this.pendingCloseOptions = undefined;
    this.explicitReturnTarget = undefined;
    cancelDeferredFocusReturn(this.host);
    this.overlayOpener = null;
    this.overlayReturnTarget = null;
    this.releaseExternalTriggerA11y();
  }

  readonly onBackdropClick = (): void => {
    this.overlayHandle?.dismissBackdrop();
  };

  readonly onModalLayerClick = (event: MouseEvent): void => {
    if (event.target === this.deps.baseEl()) this.overlayHandle?.dismissBackdrop();
  };

  renderModal(content: TemplateResult): TemplateResult {
    return this.nativeModal.render(content, { label: this.nativeModalLabel() });
  }

  renderHelperSlot(): TemplateResult | typeof nothing {
    return this.nativeModal.renderHelperSlot();
  }

  resolveExternalTrigger(): HTMLElement | null {
    return this.host.trigger ?? resolveOverlayTriggerById(this.host, this.host.for ?? '') ?? null;
  }

  syncExternalTriggerA11y(): void {
    const panel = this.deps.ownedPanels()[this.deps.collapsingIndex()];
    const trigger = panel && this.deps.panelCount() > 1 ? this.resolveExternalTrigger() : null;
    if (!this.host.isConnected || !panel || !trigger) {
      this.releaseExternalTriggerA11y();
      return;
    }
    if (this.triggerPanel !== panel) {
      this.releaseExternalTriggerA11y();
      this.triggerPanel = panel;
    }
    if (!panel.id) {
      this.generatedTriggerPanelId = nextId('multi-split-panel');
      panel.id = this.generatedTriggerPanelId;
    }
    const contribution = {
      attributes: { 'aria-expanded': this.deps.paneExpanded() ? 'true' : 'false' },
      controls: [panel],
    };
    if (this.triggerAria) this.triggerAria.update(trigger, contribution);
    else this.triggerAria = acquireAriaOwnership(trigger, contribution);
  }

  releaseExternalTriggerA11y(): void {
    this.triggerAria?.release();
    this.triggerAria = undefined;
    if (
      this.triggerPanel &&
      this.generatedTriggerPanelId &&
      this.triggerPanel.id === this.generatedTriggerPanelId
    ) {
      this.triggerPanel.removeAttribute('id');
    }
    this.triggerPanel = undefined;
    this.generatedTriggerPanelId = undefined;
  }

  relocateFocusOutOfCollapsingPanel(
    next: 'wide' | 'rail' | 'floating',
    preferredTarget?: HTMLElement | null,
  ): void {
    if (next === 'wide' || (next === 'floating' && this.host.open)) return;
    const index = this.deps.collapsingIndex();
    if (index === -1) return;
    const panel = this.deps.ownedPanels()[index];
    if (!panel) return;
    if (repairComposedFocus(panel, () => this.collapseFocusFallbacks(panel, preferredTarget))) return;
    const active = activeFocusFromHost(this.host);
    if (!active || !composedContains(panel, active)) return;
    for (const divider of this.host.renderRoot.querySelectorAll<HTMLElement>('[part="divider"]')) {
      divider.focus({ preventScroll: true });
      if (this.host.shadowRoot?.activeElement === divider) return;
    }
  }

  private collapseFocusFallbacks(
    collapsing: HTMLElement,
    preferredTarget?: HTMLElement | null,
  ): HTMLElement[] {
    const dividers = [...this.host.renderRoot.querySelectorAll<HTMLElement>('[part="divider"]')];
    const survivors = this.deps
      .ownedPanels()
      .filter((panel) => panel !== collapsing)
      .flatMap((panel) => [panel, collectComposedFocusTargets(panel).elements[0]]);
    const trigger = this.resolveExternalTrigger();
    return [
      ...new Set([
        ...(preferredTarget ? [preferredTarget] : []),
        ...survivors.filter((target): target is HTMLElement => target !== undefined),
        ...dividers.filter((_, index) => !this.deps.isDividerDisabled(index)),
        ...(trigger ? [trigger] : []),
        ...dividers,
      ]),
    ];
  }

  private stopNativeModalGeometry(): void {
    this.nativeModalView?.removeEventListener('scroll', this.syncNativeModalGeometry, true);
    this.nativeModalView?.removeEventListener('resize', this.syncNativeModalGeometry);
    this.nativeModalView = undefined;
    this.nativeModalResizeObserver?.disconnect();
    this.nativeModalResizeObserver = undefined;
    for (const lease of this.floatingGeometry.values()) lease.release();
    this.floatingGeometry.clear();
    this.floatingFrame = undefined;
    this.openingBlockSize = 0;
    const reservation = this.host.shadowRoot?.querySelector<HTMLElement>('.allocation-reservation');
    if (reservation) {
      reservation.hidden = true;
      reservation.style.removeProperty('block-size');
    }
  }

  private nativeModalLabel(): string | null {
    const host = normalizeLabel(this.host.getAttribute('aria-label')) ?? null;
    const panel = this.floatingPanelEl;
    if (!panel) return host;
    const own = normalizeLabel(panel.getAttribute('aria-label'));
    if (own !== undefined) return own;
    const referenced = resolveIdReferencesIn(
      panel.getRootNode(),
      panel.getAttribute('aria-labelledby'),
    );
    return composedAccessibilityText(referenced, { referencedRoots: true }) || host;
  }

  private readonly syncNativeModalGeometry = (): void => {
    if (!this.overlayActive || !this.host.isConnected) return;
    const allocation = this.host.shadowRoot?.querySelector<HTMLElement>('.allocation');
    const reservation = this.host.shadowRoot?.querySelector<HTMLElement>('.allocation-reservation');
    const baseEl = this.deps.baseEl();
    const frame = this.nativeModal.requested
      ? this.host.shadowRoot?.querySelector<HTMLElement>('[data-native-modal-carrier]')
      : baseEl;
    if (!allocation || !reservation || !frame) return;
    if (!this.nativeModalView) {
      this.nativeModalView = this.host.ownerDocument.defaultView ?? undefined;
      this.nativeModalView?.addEventListener('scroll', this.syncNativeModalGeometry, {
        capture: true,
        passive: true,
      });
      this.nativeModalView?.addEventListener('resize', this.syncNativeModalGeometry);
      const Observer = this.nativeModalView?.ResizeObserver;
      if (Observer) {
        const observer = new Observer(this.syncNativeModalGeometry);
        this.nativeModalResizeObserver = observer;
        observer.observe(allocation);
      }
    }
    if (this.floatingFrame !== frame) {
      for (const lease of this.floatingGeometry.values()) lease.release();
      this.floatingGeometry.clear();
      this.floatingFrame = frame;
    }
    const set = (property: string, value: string): void => {
      const lease = this.floatingGeometry.get(property);
      if (lease) {
        if (
          frame.style.getPropertyValue(property) !== value ||
          frame.style.getPropertyPriority(property)
        ) {
          lease.set(value);
        }
      } else {
        this.floatingGeometry.set(property, leaseInlineStyleProperty(frame, property, value));
      }
    };
    if (reservation.hidden) {
      const height = baseEl?.getBoundingClientRect().height ?? 0;
      this.openingBlockSize =
        height || this.openingBlockSize || allocation.getBoundingClientRect().height;
      set('position', 'fixed');
      reservation.style.blockSize = `${this.openingBlockSize}px`;
      reservation.hidden = false;
    }
    const rect = allocation.getBoundingClientRect();
    set('position', 'fixed');
    set('top', `${rect.top}px`);
    set('left', `${rect.left}px`);
    set('right', 'auto');
    set('bottom', 'auto');
    set('width', `${rect.width}px`);
    set('height', `${rect.height}px`);
    set('padding', '0');
    set('box-sizing', 'border-box');
    set('max-inline-size', 'none');
  };

  private activate(): void {
    this.explicitReturnTarget = undefined;
    this.openingBlockSize = this.deps.baseEl()?.getBoundingClientRect().height ?? 0;
    this.modalSurface.prepare();
    const opener = activeFocusFromHost(this.host);
    this.overlayOpener = isHtmlElement(opener) ? opener : null;
    const trigger = this.resolveExternalTrigger();
    this.overlayReturnTarget = trigger ?? this.overlayOpener;
    this.applyFloatingDialogSemantics();
    this.overlayHandle = this.createOverlayHandle(trigger ?? undefined);
  }

  private applyFloatingDialogSemantics(): void {
    const panel = this.floatingPanelEl;
    if (panel === this.floatingDialogPanel) return;
    this.releaseFloatingDialogSemantics();
    if (!panel) return;
    this.floatingDialogPanel = panel;
    this.floatingDialogPreviousRole = panel.getAttribute('role');
    this.floatingDialogPreviousAriaModal = panel.getAttribute('aria-modal');
    if (!this.nativeModal.requested) {
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-modal', 'true');
    }
  }

  private releaseFloatingDialogSemantics(): void {
    const panel = this.floatingDialogPanel;
    this.floatingDialogPanel = null;
    if (!panel) return;
    if (this.floatingDialogPreviousRole === null) panel.removeAttribute('role');
    else panel.setAttribute('role', this.floatingDialogPreviousRole);
    if (this.floatingDialogPreviousAriaModal === null) panel.removeAttribute('aria-modal');
    else panel.setAttribute('aria-modal', this.floatingDialogPreviousAriaModal);
  }

  private createOverlayHandle(restoreFocusTo: HTMLElement | undefined): OverlayHandle {
    return activateOverlay({
      host: this.host,
      panel: () => this.floatingPanelEl,
      modalRoot: () => this.floatingPanelEl,
      auxiliaryRoots: () => {
        const root = this.nativeModal.helperMount;
        return root ? [root] : [];
      },
      restoreFocusTo,
      onEscape: () => this.deps.requestClose(),
      onBackdrop: () => this.deps.requestClose(),
      lockScroll: true,
      suspendWhenUnrendered: true,
      deferredReturn: () => {
        if (this.explicitReturnTarget === null) return undefined;
        if (this.explicitReturnTarget !== undefined) {
          const explicitTarget = this.explicitReturnTarget;
          const panel = this.floatingDialogPanel;
          return {
            candidates: () => [explicitTarget],
            stranded: (active) => panel !== null && composedContains(panel, active),
            isCurrent: () => !this.overlayActive,
          };
        }
        if (!(this.resolveExternalTrigger() || this.host.trigger || this.host.for)) return undefined;
        const panel = this.floatingDialogPanel;
        return {
          candidates: () => [
            this.resolveExternalTrigger(),
            this.overlayReturnTarget,
            this.overlayOpener,
          ],
          stranded: (active) => panel !== null && composedContains(panel, active),
          isCurrent: () => !this.overlayActive,
        };
      },
    });
  }

  private retarget(): void {
    this.overlayHandle?.deactivate({ restoreFocus: false });
    this.applyFloatingDialogSemantics();
    this.overlayHandle = this.createOverlayHandle(this.overlayReturnTarget ?? undefined);
    this.justOpened = true;
  }

  private deactivate(options?: LyraMultiSplitCollapsePaneOptions): void {
    this.modalSurface.hide();
    this.stopNativeModalGeometry();
    this.nativeModal.prepare(false);
    const handle = this.overlayHandle;
    this.overlayHandle = undefined;
    const skipRestore = options?.restoreFocus === false || options?.returnFocusTo === null;
    if (skipRestore) {
      this.explicitReturnTarget = null;
      cancelDeferredFocusReturn(this.host);
      handle?.deactivate({ restoreFocus: false });
    } else if (options?.returnFocusTo !== undefined) {
      this.explicitReturnTarget = options.returnFocusTo;
      handle?.updateRestoreFocusTo(options.returnFocusTo);
      handle?.deactivate({ restoreFocus: true });
    } else {
      this.explicitReturnTarget = undefined;
      const trigger = this.resolveExternalTrigger();
      if (trigger) handle?.updateRestoreFocusTo(trigger);
      handle?.deactivate();
    }
    this.explicitReturnTarget = undefined;
    this.releaseFloatingDialogSemantics();
  }
}
