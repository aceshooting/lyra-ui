import { activeFocusFromHost, shadowFocusTarget } from '../../../internal/active-element.js';
import { isLiveDisabled } from '../../../internal/form-associated.js';
import { isElementNode } from '../../../internal/dom-guards.js';
import { relayNativeEvent } from '../../../internal/native-event-relay.js';
import type { PlaceStrategy, PlaceSync } from '../../../internal/positioner.js';
import type { LyraComboboxPlacement } from './combobox-types.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { layoutAxisExtent } from '../../../internal/layout-scale.js';
import {
  loadAnchoredOverlayRuntime,
  syncTopLayerRelease,
  topLayerPlacement,
} from '../../../internal/anchored-overlay-runtime.js';
import { PopupController, emitPopupEvent, outsidePressHandler } from '../../../internal/popup-controller.js';
import {
  activateNonmodalOverlay,
  type OverlayHandle,
} from '../../../internal/nonmodal-overlay-manager.js';
import { type PositioningStrategyState, resolveEffectivePositioningStrategy } from '../../../internal/positioning-strategy.js';

const TEXT_ENTRY_SELECTOR = 'input, textarea, select, [contenteditable]:not([contenteditable="false" i])';

interface ListboxHost extends HTMLElement {
  readonly renderRoot: HTMLElement | DocumentFragment;
  readonly updateComplete: Promise<unknown>;
  readonly effectiveDisabled: boolean;
  readonly readonly: boolean;
  readonly input: HTMLInputElement | null;
  readonly open: boolean;
  readonly sync?: PlaceSync;
  readonly placement: LyraComboboxPlacement;
  readonly topLayer: boolean;
  show(): Promise<void>;
  hide(): Promise<void>;
  refresh(): void;
}

/** Owns the nonmodal popup's placement, pointer handling and focus return. */
export class ComboboxListbox {
  constructor(
    private readonly host: ListboxHost,
    private readonly strategy: PositioningStrategyState,
    private readonly positioned: () => void,
    private readonly sourceErrorShown: () => boolean,
    private readonly commitDraft: () => void,
  ) {}

  #placedTopLayer?: boolean;
  #cleanup?: () => void;
  #generation = 0;
  #pendingStrategy?: PlaceStrategy;
  #overlayActivated = false;
  ready: Promise<boolean> = Promise.resolve(false);
  #resolveReady?: (positioned: boolean) => void;
  overlay?: OverlayHandle;
  restoreFocus = true;
  #restoring = false;
  #hadFocusInPanel = false;
  /** Whether an open or close transition still owes its after-event. */
  settling?: Promise<void>;
  readonly popup = new PopupController({
    host: this.host,
    popup: () => this.#panel,
    emit: (name, cancelable) => emitPopupEvent(this.host, name, cancelable),
    onPointer: outsidePressHandler(this.host, {
      overlay: () => this.overlay,
      dismiss: () => {
        this.restoreFocus = false;
        void this.host.hide();
      },
    }),
  });

  /** Runs one open or close transition and remembers it until it ends. */
  settle(...[event, hooks]: Parameters<PopupController['settle']>): Promise<void> {
    const settling = this.popup.settle(event, { ...hooks, settled: () => { this.settling = undefined; } });
    this.settling = settling;
    const done = (): void => {
      if (this.settling === settling) this.settling = undefined;
    };
    void settling.then(done, done);
    return settling;
  }

  /** Stops a running transition and releases every show() and hide() caller. */
  cancelTransition(): void {
    this.settling = undefined;
    this.popup.cancel();
  }

  /** Ends a request that its own listener reversed. A transition that was already running the other
   *  way is the result, so it finishes and releases its callers itself. */
  abandonRequest(event: 'lr-after-show' | 'lr-after-hide'): void {
    if (this.settling) this.popup.release(event);
    else this.cancelTransition();
  }

  /** A positioning failure cannot keep the listbox open, even if ordinary dismissal is vetoed.
   *  An update that finds the listbox open again positions it anew. */
  placementFailed = false;

  get #trigger(): HTMLElement | null {
    return this.host.renderRoot.querySelector('[part="combobox"]');
  }

  get #panel(): HTMLElement | null {
    return this.host.renderRoot.querySelector('[part="listbox"]');
  }

  /** Reads cascading strategy before `render()` unhides `[part="listbox"]`, and activates the
   *  overlay entry ahead of row insertion when reopening an already-updated combobox. */
  prepareOpen(activateOverlay: boolean): void {
    this.#pendingStrategy = resolveEffectivePositioningStrategy(
      this.host,
      this.strategy.authored,
      'fixed',
    );
    if (activateOverlay) {
      this.#activateOverlayEntry();
      this.#overlayActivated = true;
    }
  }

  clearPendingOpen(): void {
    this.#pendingStrategy = undefined;
    this.#overlayActivated = false;
  }

  #activateOverlayEntry(): void {
    this.invalidate();
    this.overlay?.deactivate({ restoreFocus: false });
    this.restoreFocus = true;
    this.#hadFocusInPanel = false;
    this.overlay = activateNonmodalOverlay({
      host: this.host,
      panel: () => this.#panel,
      onEscape: () => void this.host.hide(),
      onBackdrop: () => {
        this.restoreFocus = false;
        void this.host.hide();
      },
      restoreFocusTo: this.host.input,
    });
  }

  activate(): void {
    if (this.#overlayActivated) {
      this.#overlayActivated = false;
    } else {
      this.#activateOverlayEntry();
    }
    this.popup.bindPointer();
    this.position();
  }

  position(): void {
    const anchor = this.#trigger;
    const listbox = this.#panel;
    const preReadStrategy = this.#pendingStrategy;
    this.#pendingStrategy = undefined;
    if (anchor && listbox) {
      const generation = this.#generation;
      this.ready = new Promise<boolean>((resolve) => {
        this.#resolveReady = resolve;
      });
      void this.#place(generation, anchor, listbox, preReadStrategy);
    }
  }

  invalidate(): void {
    this.#generation++;
    this.placementFailed = false;
    this.#cleanup?.();
    this.#cleanup = undefined;
    this.#resolveReady?.(false);
    this.#resolveReady = undefined;
  }

  #settlePlacement(positioned: boolean): void {
    const resolve = this.#resolveReady;
    this.#resolveReady = undefined;
    resolve?.(positioned);
  }

  async #place(
    generation: number,
    anchor: HTMLElement,
    listbox: HTMLElement,
    preReadStrategy?: PlaceStrategy,
  ): Promise<void> {
    const fail = (): void => {
      if (generation !== this.#generation || !this.#resolveReady) return;
      this.#settlePlacement(false);
      this.settling = undefined;
      this.placementFailed = true;
      void this.host.hide();
    };
    try {
      const runtime = await loadAnchoredOverlayRuntime();
      const { place } = runtime;
      // A list that is closed right now may be open again before its update, which decides.
      if (
        generation !== this.#generation ||
        !this.host.isConnected ||
        this.#trigger !== anchor ||
        this.#panel !== listbox
      ) {
        return;
      }
      this.#placedTopLayer = syncTopLayerRelease(
        listbox, this.#placedTopLayer, this.host.topLayer, runtime,
      );
      const strategy =
        preReadStrategy ??
        resolveEffectivePositioningStrategy(this.host, this.strategy.authored, 'fixed');
      const cleanup = place(anchor, listbox, {
        placement: `${this.host.placement === 'top' ? 'top' : 'bottom'}-start`,
        ...topLayerPlacement(this.host.topLayer, strategy),
        sync: this.host.sync,
        onPlaced: () => {
          if (generation !== this.#generation) return;
          this.positioned();
          void this.host.updateComplete.then(() => {
            if (generation === this.#generation) this.#settlePlacement(true);
          });
        },
        onFailed: fail,
      });
      if (generation !== this.#generation) cleanup();
      else this.#cleanup = cleanup;
    } catch {
      fail();
    }
  }

  captureFocusBeforeClose(): void {
    const panel = this.#panel;
    const active = activeFocusFromHost(this.host);
    this.#hadFocusInPanel = Boolean(panel && active && composedContains(panel, active));
  }

  #shouldRestoreFocus(): boolean {
    if (isLiveDisabled(this.host)) return false;
    const doc = this.host.ownerDocument;
    const active = activeFocusFromHost(this.host);
    const panel = this.#panel;
    const focusInPanelNow = Boolean(panel && active && composedContains(panel, active));
    if (!this.#hadFocusInPanel && !focusInPanelNow) return false;
    return (
      active === null ||
      active === doc.body ||
      active === doc.documentElement ||
      composedContains(this.host, active)
    );
  }

  close(restoreFocus = this.restoreFocus): void {
    this.clearPendingOpen();
    this.invalidate();
    const shouldRestore = restoreFocus && this.#shouldRestoreFocus();
    this.#hadFocusInPanel = false;
    this.#restoring = shouldRestore;
    try {
      this.overlay?.deactivate({ restoreFocus: shouldRestore });
    } finally {
      this.#restoring = false;
    }
    this.overlay = undefined;
    this.popup.unbindPointer();
    this.restoreFocus = true;
  }

  detach(): void {
    this.clearPendingOpen();
    this.#hadFocusInPanel = false;
    this.overlay?.deactivate({ restoreFocus: false });
    this.overlay = undefined;
    this.popup.unbindPointer();
  }

  /**
   * Applies `visibleOptions` as an inline `max-block-size` on the listbox.
   *
   * Measured rather than computed from a token, because a row's height varies with `sub` lines,
   * adornments, and group labels -- an estimate would cut a row in half. Measuring where row N
   * *starts* also naturally accounts for the listbox's own padding.
   *
   * The inline value keeps the positioner clamp inside its own `min()` rather than overriding the
   * stylesheet's: an inline declaration beats the shadow stylesheet outright, so writing a bare
   * pixel length here would let a capped listbox overflow the space the positioner actually has.
   * The property is removed entirely when the cap is unset, normalizes away, or is not exceeded, so
   * the stylesheet's own expression is what applies and behavior is unchanged.
   *
   * Deliberately NOT a custom property: `check-style-policy` forbids component runtime code writing
   * a documented `@cssprop`, and rightly so -- a documented hook is consumer-owned.
   */
  syncVisibleOptionsCap(requested: number): void {
    const listbox = (this.host.renderRoot as ShadowRoot | undefined)?.querySelector<HTMLElement>(
      '[part="listbox"]',
    );
    if (!listbox) return;
    const clear = (): void => {
      if (listbox.style.getPropertyValue('max-block-size')) {
        listbox.style.removeProperty('max-block-size');
      }
    };
    if (requested <= 0) return clear();
    const rows = listbox.querySelectorAll<HTMLElement>('[part="option"]');
    if (rows.length <= requested) return clear();
    const boundary = rows[requested]!;
    // Use unscrolled layout coordinates. Scrolling moves rows and ancestor transforms scale rects
    // independently of scrollTop and the cap.
    const cap =
      (boundary.getBoundingClientRect().top - listbox.getBoundingClientRect().top) /
        layoutAxisExtent(listbox, 'height').scale + listbox.scrollTop;
    if (!Number.isFinite(cap) || cap <= 0) return clear();
    listbox.style.setProperty(
      'max-block-size',
      `min(${Math.ceil(cap)}px, var(--lr-positioner-available-block-size, var(--lr-size-18rem)))`,
    );
  }

  onComboFocusOut = (event: FocusEvent): void => {
    // Keep the query while focus moves within the trigger. Otherwise blur removes the clear
    // button before click. Tab out of the trigger still dismisses.
    if (this.#containsControlFocus(event.relatedTarget)) return;
    this.#dismissOnFocusExit();
  };

  /** Focus left the whole control: free text is committed, then the popup closes. */
  #dismissOnFocusExit(): void {
    this.restoreFocus = false;
    this.commitDraft();
    if (!this.popup.opening) void this.host.hide();
  }

  /** Allow Tab to move between the trigger and retry or custom error content without dismissal. */
  #containsControlFocus(target: EventTarget | null): boolean {
    if (!target || typeof (target as Node).nodeType !== 'number') return false;
    const node = target as Node;
    const trigger = this.#trigger;
    if (trigger?.contains(node)) return true;
    if (!this.sourceErrorShown()) return false;
    const listbox = this.#panel;
    if (!listbox) return false;
    // Slotted `source-error` content can be light DOM of this element or of a wrapper forwarding it.
    return isElementNode(node) && composedContains(listbox, node);
  }

  onListboxFocusOut = (event: FocusEvent): void => {
    if (!this.host.open || this.#containsControlFocus(event.relatedTarget)) return;
    this.#dismissOnFocusExit();
  };

  /** Focuses the filter input without the focus handler's implicit open. */
  readonly focusInputSilently = (): void => {
    const restoringFocus = this.#restoring;
    this.#restoring = true;
    try {
      this.host.input?.focus();
    } finally {
      this.#restoring = restoringFocus;
    }
  };

  /** The retry control unmounts when the retried request starts, so a focused retry hands focus
   *  back to the filter input instead of dropping it on the document. */
  retrySource(): void {
    const focused = shadowFocusTarget(this.host);
    const retryFocused = Boolean(focused && this.#panel?.contains(focused));
    this.host.refresh();
    if (retryFocused) this.focusInputSilently();
  }

  onInputFocus = (event: FocusEvent): void => {
    if (isLiveDisabled(this.host)) {
      event.stopPropagation();
      return;
    }
    if (!this.#restoring) void this.host.show();
    relayNativeEvent(this.host, event);
  };

  onComboMouseDown = (e: MouseEvent): void => {
    // Secondary and middle presses keep their native meaning (context menu, paste, autoscroll).
    if (isLiveDisabled(this.host) || e.button !== 0) return;
    // Preserve native caret placement and Shift selection on the input. Its focus handler opens
    // the listbox. See handleComboMouseDown in `internal/catalog-picker.ts`.
    if (e.composedPath()[0] === this.host.input) {
      // A press on the already-focused input gets no new focus event, so reopen here.
      if (shadowFocusTarget(this.host) === this.host.input && !this.host.open && !this.host.readonly) void this.host.show();
      return;
    }
    // A text node target (synthetic dispatch on slotted text) resolves through its parent element.
    const origin = e.target as Node | null;
    const target = isElementNode(origin) ? origin : origin?.parentElement;
    if (target?.closest('button')) return;
    e.preventDefault();
    this.host.input?.focus();
    void this.host.show();
  };

  // Delegate presses to the listbox. Prevent focus loss even on scrollbar drags, group labels and
  // overflow rows so blur cannot close the popup mid-press. Cancelling mousedown still allows the
  // option click.
  onListboxMouseDown = (e: MouseEvent): void => {
    // Allow focus and caret placement in custom error fields. See containsControlFocus().
    if (this.sourceErrorShown() && e.composedPath().some((node) => isElementNode(node) && node.matches(TEXT_ENTRY_SELECTOR))) return;
    e.preventDefault();
  };

}
