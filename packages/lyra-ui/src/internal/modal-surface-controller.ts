import type { NativeModalCarrier } from './native-modal-carrier.js';
import type { OverlayHandle } from './overlay-manager.js';
import { isLibraryPromotedAndShowing, promoteToTopLayer, releaseTopLayer } from './top-layer-escape.js';
import { observeOverlayStack } from './overlay-stack.js';
import { nativePopoverSupported } from './native-popover.js';
import {
  cancelDeferredFocusReturn,
  captureFocusReturnOpener,
  scheduleDeferredFocusReturn,
} from './deferred-focus-return.js';
import { activeFocusFromHost } from './active-element.js';
import { composedContains } from './composed-tree.js';
import { isComposedFocusAvailable } from './focus-navigation.js';

const presentations = new WeakMap<Document, Set<ModalSurfaceController>>();

/** What a modal host hands {@linkcode ModalSurfaceController.reconnect}. */
export interface ModalSurfaceReconnectOptions {
  isOpen(): boolean;
  /** The host's current overlay handle, read again after the update. */
  overlay(): Pick<OverlayHandle, 'focusInitial' | 'isActive' | 'resume'> | undefined;
  /** Registers a fresh overlay when the current handle is gone. */
  activate(): void;
}

/** Keeps a modal host above sibling top-layer surfaces when no nested native carrier is needed. */
export class ModalSurfaceController {
  private opener: HTMLElement | null = null;
  private active = false;
  private observationDocument?: Document;
  private releaseObservation?: () => void;
  private generation = 0;
  private reconcileQueued = false;
  private highestModal?: HTMLElement;
  private presentedSurface?: HTMLElement;
  /** Whether {@link presentedSurface} holds a top-layer lease rather than the host's own popover. */
  private presentedByLease = false;
  private previousHostPopover?: string | null;
  private presentationDocument?: Document;
  private activationOrder?: number;
  private closing = false;
  private reconnectGeneration = 0;
  constructor(
    private readonly host: HTMLElement & {
      readonly updateComplete: Promise<unknown>;
      readonly hasUpdated: boolean;
      requestUpdate(): void;
    },
    private readonly carrier: NativeModalCarrier,
    /**
     * Resolves the element to lease into the top layer instead of the host's own popover. `null`
     * defers presentation; `undefined` (or omitting the resolver) presents the host itself, so a
     * host can switch per render between a shadow surface and its own presentation.
     */
    private readonly surface?: () => HTMLElement | null | undefined,
  ) {}

  prepare(): void {
    this.carrier.prepare();
  }

  /** Applies the common open effect before component-specific state resets. */
  open(activate: () => void): void {
    cancelDeferredFocusReturn(this.host);
    this.opener = captureFocusReturnOpener(this.host) ?? (this.active ? this.opener : null);
    this.prepare();
    activate();
  }

  /**
   * Returns focus after the owner's synchronous overlay deactivation if its opener reappears.
   * `keepPresentation` leaves the surface in the top layer for an exit animation; the owner then
   * calls {@linkcode hide} once that animation settles (or {@linkcode disconnect} on removal).
   */
  close(
    hadOverlay: boolean,
    deactivate: () => void,
    isCurrent: () => boolean,
    options: { readonly keepPresentation?: boolean; readonly settled?: Promise<unknown> } = {},
  ): void {
    const doc = this.host.ownerDocument;
    const activeBefore = activeFocusFromHost(this.host);
    const focusInside = activeBefore !== null && composedContains(this.host, activeBefore);
    // Style is read only for focus outside the surface: focus inside it is returned either way.
    const preserveExternal = !focusInside && !(
      !activeBefore ||
      activeBefore === doc.body ||
      activeBefore === doc.documentElement ||
      !activeBefore.isConnected ||
      !isComposedFocusAvailable(activeBefore)
    );
    if (options.keepPresentation) this.beginClose();
    else this.hide();
    deactivate();
    const opener = this.opener;
    this.opener = null;
    if (hadOverlay && opener && this.host.isConnected && !preserveExternal) {
      const landed = activeFocusFromHost(this.host);
      scheduleDeferredFocusReturn({
        host: this.host,
        candidates: () => [opener],
        settled: options.settled,
        isCurrent,
        landedIsFallback: landed !== activeBefore,
      });
    }
  }

  disconnect(options?: { readonly preserveSurviving?: boolean }): void {
    this.hide();
    cancelDeferredFocusReturn(this.host, options);
  }

  /**
   * Restores an open modal after a same-instance reconnect, which runs no update between the two
   * callbacks. Focus returns at once because the shadow panel survives the move; the surface is
   * presented and focused again after the next update while the host stays connected and open.
   */
  reconnect(options: ModalSurfaceReconnectOptions): void {
    if (!this.host.hasUpdated || !options.isOpen()) return;
    this.prepare();
    this.host.requestUpdate();
    const current = options.overlay();
    if (current?.isActive()) current.resume();
    else options.activate();
    options.overlay()?.focusInitial();
    const generation = ++this.reconnectGeneration;
    const present = (): void => {
      if (generation !== this.reconnectGeneration || !this.host.isConnected || !options.isOpen()) return;
      this.show();
      options.overlay()?.focusInitial();
    };
    void this.host.updateComplete.then(present, present);
  }

  show(): void {
    if (!this.host.isConnected) return;
    this.active = true;
    const document = this.host.ownerDocument;
    this.closing = false;
    if (this.presentationDocument !== document) {
      this.releasePresentation();
      let owners = presentations.get(document);
      if (!owners) {
        owners = new Set();
        presentations.set(document, owners);
      }
      owners.add(this);
      this.presentationDocument = document;
    }
    if (this.observationDocument !== document) {
      this.stopObservation();
      this.observationDocument = document;
      this.releaseObservation = observeOverlayStack(document, ({ entries }) => {
        const own = entries.find(entry => entry.host === this.host);
        if (own) this.activationOrder = own.order;
        this.highestModal = undefined;
        for (let index = entries.length - 1; index >= 0; index -= 1) {
          const entry = entries[index]!;
          if (!entry.modal) continue;
          this.highestModal = entry.host;
          break;
        }
        this.queueReconcile(document);
      });
    }
    try {
      if (this.carrier.show()) {
        this.releaseSurface();
        return;
      }
    } catch (error) {
      this.active = false;
      this.stopObservation();
      this.releasePresentation();
      throw error;
    }
    this.reconcile();
  }

  /** Keeps a closing surface visible until its owner finishes the exit animation. */
  beginClose(): void {
    this.deactivate();
    this.carrier.beginExit();
  }

  private deactivate(): void {
    this.active = false;
    this.closing = this.presentedSurface !== undefined && this.surfaceIsShowing();
    this.stopObservation();
    if (!this.closing) this.releasePresentation();
  }

  private queueReconcile(document: Document): void {
    if (this.reconcileQueued) return;
    const view = document.defaultView;
    if (!view) return;
    this.reconcileQueued = true;
    const generation = this.generation;
    view.queueMicrotask(() => {
      if (generation !== this.generation || document !== this.host.ownerDocument) return;
      this.reconcileQueued = false;
      this.reconcile();
    });
  }

  private reconcile(): void {
    if (!this.active || !this.host.isConnected || this.observationDocument !== this.host.ownerDocument) return;
    // Native presentation is attempted only by the owner's explicit show call. A stack update
    // must not reopen a carrier that native close handling is currently dismissing.
    if (this.carrier.requested) return;
    const requested = this.surface?.();
    const leased = requested !== undefined;
    const surface = leased ? requested : this.host;
    if (this.presentedSurface !== surface || (surface && this.presentedByLease !== leased)) this.releaseSurface();
    if (!surface) return;
    // Leave an existing promotion in place: a newer modal promotes above it, preserving the
    // native order of any retained author-owned nonmodal popovers inside this surface.
    if (leased ? isLibraryPromotedAndShowing(surface) : this.hostIsShowing()) return;
    // A reconnect loses native membership but retains logical activation order. Wait until
    // exposed instead of inserting this older surface above a newer modal and its children.
    if (this.highestModal !== this.host) return;
    if (this.activationOrder === undefined) return;
    for (const other of presentations.get(this.host.ownerDocument) ?? []) {
      if (other.closing && other.activationOrder !== undefined && other.activationOrder > this.activationOrder) return;
    }
    if (leased) {
      if (promoteToTopLayer(surface)) {
        this.presentedSurface = surface;
        this.presentedByLease = true;
      }
      return;
    }
    // A selector-patching polyfill emulates the popover with z-index and has no real top layer.
    if (!nativePopoverSupported() || typeof this.host.showPopover !== 'function') return;
    this.previousHostPopover = this.host.getAttribute('popover');
    this.host.setAttribute('popover', 'manual');
    // The popover focusing steps would focus an [autofocus] descendant during showPopover(), even
    // when the owner vetoed automatic initial focus; a hidden element cannot take focus. Without
    // such a target the steps do nothing, and hiding would only restyle the whole panel twice.
    const mayAutofocus = this.host.hasAttribute('autofocus') || this.host.querySelector('[autofocus]') !== null ||
      this.host.shadowRoot?.querySelector('[autofocus]') != null;
    const visibility = this.host.style.getPropertyValue('visibility');
    const priority = this.host.style.getPropertyPriority('visibility');
    if (mayAutofocus) this.host.style.setProperty('visibility', 'hidden', 'important');
    try {
      this.host.showPopover();
      this.presentedSurface = this.host;
      this.presentedByLease = false;
    } catch {
      this.restoreHostPopover();
    } finally {
      if (mayAutofocus) {
        this.host.style.removeProperty('visibility');
        if (visibility) this.host.style.setProperty('visibility', visibility, priority);
      }
    }
  }

  private hostIsShowing(): boolean {
    try {
      return this.host.matches(':popover-open');
    } catch {
      return false;
    }
  }

  private surfaceIsShowing(): boolean {
    const surface = this.presentedSurface;
    return surface !== undefined && (this.presentedByLease ? isLibraryPromotedAndShowing(surface) : this.hostIsShowing());
  }

  private releasePresentation(): void {
    const document = this.presentationDocument;
    this.presentationDocument = undefined;
    this.activationOrder = undefined;
    this.closing = false;
    if (!document) return;
    const owners = presentations.get(document);
    owners?.delete(this);
    if (!owners?.size) presentations.delete(document);
    else for (const owner of owners) owner.queueReconcile(document);
  }

  private restoreHostPopover(): void {
    const previous = this.previousHostPopover;
    this.previousHostPopover = undefined;
    if (previous === undefined || this.host.getAttribute('popover') !== 'manual') return;
    if (previous === null) this.host.removeAttribute('popover');
    else this.host.setAttribute('popover', previous);
  }

  private stopObservation(): void {
    this.generation += 1;
    this.reconcileQueued = false;
    this.releaseObservation?.();
    this.releaseObservation = undefined;
    this.observationDocument = undefined;
    this.highestModal = undefined;
  }

  private releaseSurface(): void {
    const surface = this.presentedSurface;
    const leased = this.presentedByLease;
    this.presentedSurface = undefined;
    this.presentedByLease = false;
    if (!surface) return;
    if (leased) {
      releaseTopLayer(surface);
      return;
    }
    try {
      if (this.hostIsShowing()) surface.hidePopover();
    } catch {
      // Removal or a native close may already have ended presentation.
    } finally {
      this.restoreHostPopover();
    }
  }

  hide(): void {
    this.deactivate();
    this.carrier.hide();
    this.releaseSurface();
    this.releasePresentation();
  }
}
