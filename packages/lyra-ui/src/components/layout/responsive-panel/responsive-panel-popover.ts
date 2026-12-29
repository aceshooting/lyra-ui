import type { Placement } from '@floating-ui/dom';
import { captureOpeningFocus } from '../../../internal/active-element.js';
import {
  clearPlacementStyles,
  deferredPlaceReady,
  syncTopLayerRelease,
  topLayerPlacement,
  type DeferredOperationHandle,
} from '../../../internal/anchored-overlay-runtime.js';
import { acquireAriaOwnership, type AriaOwnershipLease } from '../../../internal/aria-ownership.js';
import { DocumentPointerListener } from '../../../internal/document-pointer.js';
import { activateOverlay, type OverlayActivationOptions, type OverlayHandle } from '../../../internal/overlay-manager.js';
import {
  OverlayAnchorIdentity,
  resolveOverlayAccessibleTrigger,
  resolveOverlayAnchor,
  resolveOverlayTriggerById,
} from '../../../internal/overlay-shared.js';
import { OverlayTriggerObserver, supportsTriggerExpansion } from '../../../internal/overlay-trigger-a11y.js';
import { outsidePressHandler } from '../../../internal/popup-controller.js';

export interface ResponsivePanelPopoverHost extends HTMLElement {
  readonly for: string;
  readonly anchor: Element | null;
  readonly open: boolean;
  requestUpdate(): void;
  close(reason: 'escape' | 'backdrop'): void;
}

export interface ResponsivePanelPopoverHooks {
  panel(): HTMLElement | null;
  /** Where the focus goes when the panel closes. */
  focusReturn(): Pick<OverlayActivationOptions, 'restoreFocusTo' | 'deferredReturn'>;
  /** The panel could not be placed. It stays open only if the application refuses to close it. */
  unplaceable(): void;
}

export interface ResponsivePanelPlacement {
  readonly placement: Placement;
  readonly distance: number;
}

/** The anchored, non-modal presentation of a responsive panel. */
export class ResponsivePanelPopover {
  private readonly identity = new OverlayAnchorIdentity();
  private readonly triggerObserver: OverlayTriggerObserver;
  private readonly press: DocumentPointerListener;
  private watched?: { readonly anchor: Element | null; readonly id: string };
  private aria?: AriaOwnershipLease;
  private overlay?: OverlayHandle;
  private placed?: ResponsivePanelPlacement & {
    readonly panel: HTMLElement;
    readonly anchor: Element;
    readonly handle: DeferredOperationHandle;
  };

  constructor(
    private readonly host: ResponsivePanelPopoverHost,
    private readonly hooks: ResponsivePanelPopoverHooks,
  ) {
    this.triggerObserver = new OverlayTriggerObserver(host, 'popover', () => host.requestUpdate());
    this.press = new DocumentPointerListener(host, outsidePressHandler(host, {
      contains: (path) => [host, this.trigger, this.anchor].some((own) => own && path.includes(own)),
      overlay: () => this.overlay,
      dismiss: () => host.close('backdrop'),
    }));
  }

  get anchor(): Element | null {
    // Neither source is a virtual element.
    return resolveOverlayAnchor(this.host, { anchor: this.host.anchor, for: this.host.for }) as Element | null;
  }

  private get trigger(): HTMLElement | undefined {
    return resolveOverlayTriggerById(this.host, this.host.for);
  }

  /** Keeps the relationship with the `for` control, also while the panel is closed. */
  link(popup: 'dialog' | null): void {
    const { host, trigger } = this, { anchor, for: id } = host;
    if (this.watched?.anchor !== anchor || this.watched.id !== id) {
      this.watched = { anchor, id };
      let place = this.anchor, control = trigger;
      this.identity.observe(host, anchor ?? undefined, id, () => host.anchor, () => {
        if (this.anchor === place && this.trigger === control) return;
        place = this.anchor;
        control = this.trigger;
        host.requestUpdate();
      });
    }
    const control = this.triggerObserver.resolveCached(trigger, resolveOverlayAccessibleTrigger);
    this.triggerObserver.observe(trigger ?? null, control);
    const owner = control && supportsTriggerExpansion(control) ? control : null;
    const panel = this.hooks.panel();
    const contribution = {
      attributes: { 'aria-haspopup': popup, 'aria-expanded': String(host.open) },
      controls: panel ? [panel] : [],
    };
    if (this.aria) this.aria.update(owner, contribution);
    else this.aria = acquireAriaOwnership(owner, contribution);
  }

  unlink(): void {
    this.watched = undefined;
    this.identity.stop();
    this.triggerObserver.release();
    this.aria?.release();
    this.aria = undefined;
  }

  /** Shows the rendered panel at its anchor. `opening` lets an `autofocus` control take the focus. */
  show({ placement, distance }: ResponsivePanelPlacement, opening: boolean): void {
    const { host, anchor, placed } = this, panel = this.hooks.panel();
    if (!anchor || !panel) return;
    if (!this.overlay?.isActive()) {
      this.overlay = activateOverlay({
        host,
        modal: false,
        trapFocus: false,
        panel: this.hooks.panel,
        onEscape: () => host.close('escape'),
        onBackdrop: () => host.close('backdrop'),
        ...this.hooks.focusReturn(),
      });
      this.press.bind();
    }
    if (
      placed?.panel === panel && placed.anchor === anchor &&
      placed.placement === placement && placed.distance === distance
    ) return;
    placed?.handle();
    const unmoved = opening ? captureOpeningFocus(host) : undefined;
    const handle = deferredPlaceReady(anchor, panel, {
      placement,
      offset: distance,
      ...topLayerPlacement(true, 'fixed'),
    });
    this.placed = { placement, distance, panel, anchor, handle };
    void handle.ready.then((ready) => {
      if (this.placed?.handle !== handle) return;
      if (!ready) {
        this.hooks.unplaceable();
        if (!host.open || this.placed?.handle !== handle) return;
        // Unplaced, but in sight.
        handle();
        clearPlacementStyles(panel);
      }
      if (unmoved?.()) this.overlay?.focusAutofocus();
    });
  }

  hide(restoreFocus: boolean): void {
    const { placed, overlay } = this;
    this.placed = this.overlay = undefined;
    this.press.unbind();
    if (placed) {
      placed.handle();
      // The same panel may stay visible, docked or modal.
      syncTopLayerRelease(placed.panel, true, false);
      clearPlacementStyles(placed.panel);
    }
    overlay?.deactivate({ restoreFocus });
  }

  /** The `for` control, what opened the panel, and the anchor, in this order. */
  returnTargets(opener: HTMLElement | undefined): HTMLElement[] {
    const { trigger, anchor } = this;
    return [
      trigger && resolveOverlayAccessibleTrigger(trigger),
      opener,
      anchor && resolveOverlayAccessibleTrigger(anchor as HTMLElement),
    ].filter((target) => target != null);
  }
}
