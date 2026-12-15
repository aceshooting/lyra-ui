import type { ReactiveControllerHost } from 'lit';
import { deferredPlace } from './anchored-overlay-runtime.js';
import { isKeyboardFocusEvent } from './focus-modality.js';
import { shouldIgnoreNavigationKey } from './list-navigation.js';
import { activateNonmodalOverlay, type OverlayHandle } from './nonmodal-overlay-manager.js';
import { OwnedTimeout } from './owned-timer.js';
import { resolveEffectivePositioningStrategy } from './positioning-strategy.js';

export interface PreviewDisclosureOptions {
  host: HTMLElement;
  button: () => HTMLElement | undefined;
  panel: () => HTMLElement | undefined;
  hasContent: () => boolean;
  isOpen: () => boolean;
  setOpen: (open: boolean) => void;
  hideDelayMs: number;
  /** Whether the button is about to render disabled. A focused button that becomes disabled loses
   *  focus without a `focusout`, so its keyboard hold on the preview is released before render. */
  isDisabled?: () => boolean;
}

/** Shared hover/focus ownership and anchored, nonmodal lifecycle for small preview controls. */
export class PreviewDisclosureController {
  private cleanupPositioner?: () => void;
  private overlayHandle?: OverlayHandle;
  private readonly hideTimer: OwnedTimeout;
  private hovering = false;
  private focused = false;

  constructor(private readonly options: PreviewDisclosureOptions) {
    this.hideTimer = new OwnedTimeout(options.host);
  }

  /** Call when the host's open state has rendered. */
  syncOpen(): void {
    this.releaseOverlay();
    if (!this.options.host.isConnected) return;
    const { host, button, panel, isOpen } = this.options;
    const anchor = button();
    const surface = panel();
    if (!isOpen() || !anchor || !surface) return;
    this.cleanupPositioner = deferredPlace(anchor, surface, {
      placement: 'top-start',
      strategy: resolveEffectivePositioningStrategy(host, undefined, 'fixed'),
    });
    this.overlayHandle = activateNonmodalOverlay({
      host,
      panel: () => panel() ?? null,
      onEscape: () => this.closeNow(),
      restoreFocusTo: null,
    });
  }

  /** A slot emptied after opening cannot leave an empty tooltip visible. */
  ensureContent(): void {
    if (this.options.isOpen() && !this.options.hasContent()) this.closeNow();
  }

  pointerEnter(): void {
    // A detached host gets no matching leave, so it must not take hover ownership.
    if (!this.options.host.isConnected) return;
    this.hovering = true;
    this.show();
  }

  pointerLeave(): void {
    this.hovering = false;
    this.scheduleHide();
  }

  focusIn(event: FocusEvent): void {
    if (!this.options.host.isConnected || !isKeyboardFocusEvent(event)) return;
    this.focused = true;
    this.show();
  }

  focusOut(): void {
    this.focused = false;
    if (!this.hovering) this.closeNow();
  }

  /** Ends a keyboard hold whose button can no longer keep focus; hover ownership is unaffected. */
  releaseFocus(): void {
    if (this.focused) this.focusOut();
  }

  /** Some preview wrappers route Escape locally as well as through the shared overlay stack. */
  handleEscape(event: KeyboardEvent): boolean {
    // A modified or already-handled Escape is an application shortcut, not a dismissal.
    if (event.key !== 'Escape' || shouldIgnoreNavigationKey(event) || !this.options.isOpen() ||
      !this.overlayHandle?.isTopmost()) return false;
    event.preventDefault();
    this.closeNow();
    return true;
  }

  closeNow(): void {
    this.clearHideTimer();
    if (this.options.isOpen()) this.options.setOpen(false);
  }

  disconnect(): void {
    this.releaseOverlay();
    this.clearHideTimer();
    this.hovering = false;
    this.focused = false;
    this.options.setOpen(false);
  }

  private show(): void {
    if (!this.options.hasContent()) return;
    this.clearHideTimer();
    if (!this.options.isOpen()) this.options.setOpen(true);
  }

  private scheduleHide(): void {
    if (!this.options.isOpen() || this.hovering || this.focused) return;
    this.clearHideTimer();
    this.hideTimer.schedule(this.options.hideDelayMs, () => {
      this.options.setOpen(false);
    });
  }

  private clearHideTimer(): void {
    this.hideTimer.cancel();
  }

  private releaseOverlay(): void {
    this.cleanupPositioner?.();
    this.cleanupPositioner = undefined;
    this.overlayHandle?.deactivate({ restoreFocus: false });
    this.overlayHandle = undefined;
  }
}

/**
 * A {@linkcode PreviewDisclosureController} wired into `host`'s update cycle: an open preview whose
 * content emptied closes before render, the anchored overlay follows each rendered open-state
 * change, and disconnecting releases it and resets hover and focus ownership. An open state that
 * rendered while detached is anchored on reconnect.
 */
export function createPreviewDisclosure(
  host: ReactiveControllerHost & HTMLElement,
  options: Omit<PreviewDisclosureOptions, 'host'>,
): PreviewDisclosureController {
  const preview = new PreviewDisclosureController({ ...options, host });
  let renderedOpen = false;
  host.addController({
    hostConnected: () => {
      if (options.isOpen()) host.requestUpdate();
    },
    hostUpdate: () => {
      if (options.isDisabled?.()) preview.releaseFocus();
      preview.ensureContent();
    },
    hostUpdated: () => {
      if (!host.isConnected) return;
      const open = options.isOpen();
      if (open === renderedOpen) return;
      renderedOpen = open;
      preview.syncOpen();
    },
    hostDisconnected: () => {
      renderedOpen = false;
      preview.disconnect();
    },
  });
  return preview;
}
