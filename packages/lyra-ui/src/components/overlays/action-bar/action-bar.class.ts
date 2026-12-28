import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { attributeOf, getRootNodeOf } from '../../../internal/safe-dom-read.js';
import { property, query } from 'lit/decorators.js';
import { resolveAccessibleName } from '../../../internal/accessible-name.js';
import {
  activeFocusFromHost,
  composedParentElement,
} from '../../../internal/active-element.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import {
  blankNumberConverter,
  literalSetConverter,
  trueDefaultBooleanConverter,
  optionalStringConverter,
} from '../../../internal/converters.js';
import { installDeprecatedAliases, type LyraDeprecatedAliases } from '../../../internal/deprecated-aliases.js';
import { isHtmlElement } from '../../../internal/dom-guards.js';
import {
  applyComposedFocusRepair,
  captureComposedFocusRepair,
  collectComposedFocusTargets,
  isSemanticActionElement,
  nearestExternalFocusTarget,
  type ComposedFocusRepairSnapshot,
} from '../../../internal/focus-navigation.js';
import { isEditableKeyEventTarget } from '../../../internal/hotkey.js';
import { closeIcon } from '../../../internal/icons.js';
import { holdSlideIn } from '../../../internal/registered-animation.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { ModalOpenRequest } from '../../../internal/modal-open-request.js';
import { prefersReducedMotion } from '../../../internal/motion.js';
import { finiteCount } from '../../../internal/numbers.js';
import { activateOverlay, type OverlayHandle } from '../../../internal/overlay-manager.js';
import { composedContains } from '../../../internal/composed-tree.js';
import {
  leaseTabIndex,
  observeStopChanges,
  RovingToolbarController,
  type TabIndexLease,
} from '../../../internal/roving-toolbar.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { styles } from './action-bar.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_actionBarClearSelection, LYRA_DEFAULT_actionBarLabel, LYRA_DEFAULT_actionBarSelectedCount, LYRA_DEFAULT_actionBarSelectionCleared } from '../../../internal/default-strings/overlays.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


/** Viewport or scroll-container edge the action bar anchors to. */
export type LyraActionBarPlacement = 'bottom' | 'top';

/** @deprecated Use {@link LyraActionBarPlacement}. */
export type ActionBarPlacement = LyraActionBarPlacement;

/** Cause of a selection-clear request emitted by `<lr-action-bar>`. */
export type LyraActionBarClearReason = 'clear-button' | 'escape' | 'programmatic';

/** @deprecated Use {@link LyraActionBarClearReason}. */
export type ActionBarClearReason = LyraActionBarClearReason;

/** Reason `<lr-action-bar>` closed or was asked to close. */
export type LyraActionBarCloseReason =
  | LyraActionBarClearReason
  | 'api'
  | 'unmount'
  | (string & Record<never, never>);

/** @deprecated Use {@link LyraActionBarCloseReason}. */
export type ActionBarCloseReason = LyraActionBarCloseReason;

/** Detail payload emitted with `lr-clear-request` and `lr-clear`. */
export interface LyraActionBarClearDetail {
  readonly reason: LyraActionBarClearReason;
}

/** Detail payload emitted with `lr-close-request`, `lr-hide`, and `lr-close`. */
export interface LyraActionBarCloseDetail {
  readonly reason: LyraActionBarCloseReason;
}

export interface LyraActionBarEventMap {
  'lr-clear-request': CustomEvent<LyraActionBarClearDetail>;
  'lr-clear': CustomEvent<LyraActionBarClearDetail>;
  'lr-show': CustomEvent<null>;
  'lr-after-show': CustomEvent<null>;
  'lr-close-request': CustomEvent<LyraActionBarCloseDetail>;
  'lr-hide': CustomEvent<LyraActionBarCloseDetail>;
  'lr-close': CustomEvent<LyraActionBarCloseDetail>;
  'lr-after-hide': CustomEvent<null>;
}

const ACTION_BAR_PLACEMENT = literalSetConverter<LyraActionBarPlacement>(
  ['bottom', 'top'],
  'bottom',
);

const COMPOSITE_ROLES = new Set([
  'menu',
  'menubar',
  'listbox',
  'tree',
  'treegrid',
  'grid',
  'tablist',
  'radiogroup',
]);

interface StopFocusRepair {
  index: number;
  repair: ComposedFocusRepairSnapshot;
  stop: HTMLElement;
}

/** Whether `element` needs the arrow keys for its caret, by the same rule that leaves them to it. */
function isTextEntry(element: HTMLElement): boolean {
  return isEditableKeyEventTarget({ composedPath: () => [element] } as unknown as Event);
}

/** Whether `element` is or sits inside a composite widget (menu, listbox, etc.) that owns its own roving focus. */
function insideComposite(element: Element, root: Element): boolean {
  for (
    let node: Element | null = element;
    node && node !== root;
    node = composedParentElement(node)
  ) {
    if (COMPOSITE_ROLES.has(attributeOf(node, 'role') ?? '')) return true;
  }
  return false;
}

/**
 * `<lr-action-bar>` — a floating or sticky contextual bulk-action toolbar for multi-selection
 * workflows (`"N selected"`, primary slotted actions, optional trailing controls, and clear
 * selection / `Escape` dismissal), designed to pair with `<lr-data-grid>`, `<lr-table>`, and
 * `<lr-document-library>`.
 *
 * The toolbar uses pure CSS `position: fixed` (default floating) or `position: sticky` (`sticky`)
 * anchored to the bottom or top edge via `placement`. Inside its `role="toolbar"` surface,
 * slotted actions, `end` controls, and the built-in clear button share one RTL-aware roving
 * tabindex group (`ArrowLeft`/`ArrowRight`, `Home`/`End`), while text inputs and nested composite
 * widgets (menus, listboxes) keep their own keys.
 *
 * While `open`, unless `without-escape-clears` is set, the bar registers on the shared nonmodal overlay
 * stack via `activateOverlay()` so pressing `Escape` when topmost requests clearing selection
 * without conflicting with dialogs or menus opened above it. Selection count changes and clear
 * operations are announced politely through `AnnouncementSinkController` in the light DOM.
 *
 * @customElement lr-action-bar
 * @slot - Primary bulk-action controls participating in the toolbar's roving-focus group.
 * @slot count - Optional custom selection summary replacing the default localized "{count} selected" readout.
 * @slot end - Optional trailing controls rendered before the clear button inside the toolbar's roving-focus group.
 * @event {CustomEvent<LyraActionBarClearDetail>} lr-clear-request - Cancelable proposal to clear
 *   selection; detail is `{ reason: 'clear-button' | 'escape' | 'programmatic' }`. Call
 *   `preventDefault()` to keep the bar open.
 * @event {CustomEvent<LyraActionBarClearDetail>} lr-clear - Noncancelable notification emitted
 *   after a clear request is accepted and the bar commits closed; detail is
 *   `{ reason: 'clear-button' | 'escape' | 'programmatic' }`.
 * @event {CustomEvent<null>} lr-show - Cancelable proposal emitted before the bar opens after
 *   initial mount. Call `preventDefault()` to keep it closed.
 * @event {CustomEvent<null>} lr-after-show - Noncancelable notification emitted after the bar's
 *   show animation completes (or immediately under reduced motion).
 * @event {CustomEvent<LyraActionBarCloseDetail>} lr-close-request - Single cancelable proposal
 *   emitted before the bar closes after initial mount; detail is `{ reason }`. Call
 *   `preventDefault()` to keep it open.
 * @event {CustomEvent<LyraActionBarCloseDetail>} lr-hide - Noncancelable notification emitted
 *   immediately after a close is accepted (or when an open bar unmounts); detail is `{ reason }`.
 * @event {CustomEvent<LyraActionBarCloseDetail>} lr-close - Noncancelable notification emitted
 *   after a close is accepted (or when an open bar unmounts); detail is `{ reason }`.
 * @event {CustomEvent<null>} lr-after-hide - Noncancelable notification emitted after the bar
 *   finishes hiding.
 * @csspart toolbar - The floating or sticky `role="toolbar"` container.
 * @csspart count - The selection summary wrapper holding the `count` slot or default count text.
 * @csspart actions - The flex-wrap wrapper around the default slot's bulk actions.
 * @csspart end - The wrapper around the `end` slot (hidden while empty).
 * @csspart clear-button - The clear-selection icon button, sized to `--lr-icon-button-size`.
 * @csspart clear-icon - The decorative clear glyph wrapper inside `clear-button`.
 * @cssprop [--lr-action-bar-offset=var(--lr-space-l)] - Block distance from the viewport edge
 *   (floating) or scroll-container edge (sticky, default `var(--lr-space-m)`).
 * @cssprop [--lr-action-bar-inset-inline=var(--lr-space-m)] - Minimum inline margin from viewport
 *   or container edges (sticky default `var(--lr-space-s)`).
 * @cssprop [--lr-action-bar-padding] - Internal padding of the `toolbar` part.
 * @cssprop [--lr-action-bar-gap=var(--lr-space-s)] - Gap between sections and action controls.
 * @cssprop [--lr-action-bar-max-inline-size=var(--lr-size-48rem)] - Maximum inline size of the
 *   toolbar before wrapping (always clamped to 100% of available inline width).
 * @cssprop [--lr-action-bar-z-index=var(--lr-layer-popover)] - Stacking layer of the host
 *   (sticky default `var(--lr-layer-sticky)`).
 * @cssprop --lr-action-bar-clear-hover-bg - Hover background of `clear-button`.
 * @cssprop [--lr-overlay-surface=var(--lr-color-surface-container-high)] - Shared floating-surface fill.
 * @cssprop [--lr-overlay-border=var(--lr-color-border-subtle)] - Shared floating-surface edge color.
 * @cssprop [--lr-overlay-radius=var(--lr-radius-container)] - Shared floating-surface corner radius.
 * @cssprop [--lr-overlay-shadow-anchored=var(--lr-shadow-m)] - Elevation shadow of the toolbar.
 * @cssprop --lr-icon-button-bg - Resting background of `clear-button`.
 * @cssprop --lr-icon-button-hover-bg - Hover background of `clear-button`.
 * @cssprop --lr-icon-button-active-bg - Pressed background of `clear-button`.
 * @cssprop --lr-icon-button-border - Resting border of `clear-button`.
 * @cssprop --lr-icon-button-hover-border - Hover border of `clear-button`.
 * @cssprop --lr-icon-button-active-border - Pressed border of `clear-button`.
 * @cssprop --lr-icon-button-color - Resting foreground color of `clear-button`.
 * @cssprop --lr-icon-button-hover-color - Hover foreground color of `clear-button`.
 * @cssprop --lr-icon-button-active-color - Pressed foreground color of `clear-button`.
 * @cssprop --lr-icon-button-radius - Corner radius of `clear-button`.
 * @status experimental
 * @since 38.3.0
 */
export class LyraActionBar extends LyraElement<LyraActionBarEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    actionBarClearSelection: LYRA_DEFAULT_actionBarClearSelection,
    actionBarLabel: LYRA_DEFAULT_actionBarLabel,
    actionBarSelectedCount: LYRA_DEFAULT_actionBarSelectedCount,
    actionBarSelectionCleared: LYRA_DEFAULT_actionBarSelectionCleared,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles];

  static { installDeprecatedAliases(); }
  protected static override deprecatedAliases: LyraDeprecatedAliases = {
    escapeClears: ['withoutEscapeClears', (value) => !value, (value) => !value],
  };

  private _open = false;

  /** Whether the action bar is visible and active. Reflects to the `open` attribute.
   * @default false */
  @property({ type: Boolean, reflect: true })
  get open(): boolean {
    return this._open;
  }
  set open(next: boolean) {
    const normalized = Boolean(next);
    this.clearGeneration += 1;
    if (this.openRequest.coalesce(normalized)) return;
    if (normalized === this._open) return;
    if (!this.hasUpdated) {
      this.commitOpen(normalized);
      return;
    }
    this.requestOpen(normalized);
  }

  /**
   * Number of selected items displayed in the default count summary and announced on change.
   * Non-finite and negative values normalize to `0`; blank attributes parse as `0`.
   */
  @property({ converter: blankNumberConverter(0) }) count = 0;

  /**
   * Edge of the viewport (floating) or scroll container (sticky) the action bar anchors to.
   * Unsupported values normalize to `'bottom'`.
   * @default 'bottom'
   */
  @property({ reflect: true, converter: ACTION_BAR_PLACEMENT })
  placement: LyraActionBarPlacement = 'bottom';

  /** Uses `position: sticky` inside a scroll container instead of `position: fixed` over the viewport. */
  @property({ type: Boolean, reflect: true }) sticky = false;

  /** Stops `Escape` from requesting that the selection be cleared while the bar is open. */
  @property({ type: Boolean, attribute: 'without-escape-clears', reflect: true })
  withoutEscapeClears = false;

  /**
   * Whether pressing `Escape` while open requests clearing the selection.
   * @deprecated Use `without-escape-clears` (`withoutEscapeClears`), which has the opposite meaning.
   */
  @property({
    attribute: 'escape-clears',
    converter: trueDefaultBooleanConverter,
  })
  escapeClears = true;

  /**
   * Accessible name for the toolbar. Omitting it (or setting blank/whitespace text) falls back to
   * the localized `actionBarLabel` message. Host `aria-label` (`accessibleLabel`) always wins.
   */
  @property({ converter: optionalStringConverter }) label?: string;

  /** Overrides the toolbar's accessible name; wins over `label` and the localized default. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;

  @query('[part="toolbar"]') private toolbar?: HTMLElement;

  private readonly slotPresence = new SlotPresenceController(this, { namedOnly: true });
  private readonly announcements = new AnnouncementSinkController(this, { eager: ['polite'] });
  private readonly hostDescription = new HostDescriptionController(
    this,
    () => this.renderRoot.querySelector<HTMLElement>('[part="toolbar"][role="toolbar"]'),
  );
  private readonly rovingToolbar = new RovingToolbarController();
  private readonly openRequest = new ModalOpenRequest();
  /** Counts openings, so that a listener of a close cannot make it report on a later opening. */
  private openings = 0;

  private overlay?: OverlayHandle;
  private stopObserver?: MutationObserver;
  private readonly managedStops = new Map<HTMLElement, TabIndexLease>();
  private focusedStop?: StopFocusRepair;
  private activeStopIndex = 0;
  private lifecycleGeneration = 0;
  private connectionGeneration = 0;
  private rovingGeneration = 0;
  private motionGeneration = 0;
  private clearGeneration = 0;
  private clearing = false;
  private wasOpen = false;
  private lastAnnouncedCount?: number;

  /** Opens the bar through the cancelable `lr-show` lifecycle; no-op when already open. */
  show(): void {
    this.requestOpen(true);
  }

  /** Requests closing the bar with `reason` (default `'api'`) through the cancelable `lr-close-request` lifecycle. */
  close(reason: LyraActionBarCloseReason = 'api'): void {
    this.requestOpen(false, reason);
  }

  /** Closes the bar with reason `'api'`. */
  hide(): void {
    this.close('api');
  }

  /** Programmatically requests clearing selection, emitting a cancelable `lr-clear-request` event
   *  followed by non-cancelable `lr-clear` once committed. */
  clear(): boolean {
    return this.requestClear('programmatic');
  }

  /** Moves focus to the active toolbar stop (or queues until the first render completes). */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    if (!this.open) return;
    const stops = this.toolbarStops();
    const target = stops[this.activeStopIndex] ?? stops[0] ?? this.toolbar;
    target?.focus(options);
  }

  /** Removes focus from the active control inside the action bar, if any. */
  override blur(): void {
    const active = activeFocusFromHost(this);
    if (isHtmlElement(active) && composedContains(this, active)) {
      active.blur();
    }
    super.blur();
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.connectionGeneration += 1;
    if (this.hasUpdated) {
      this.syncOverlay();
      if (this.open) void this.syncRovingStops();
    }
  }

  override disconnectedCallback(): void {
    this.lifecycleGeneration += 1;
    this.motionGeneration += 1;
    this.clearGeneration += 1;
    this.teardownRovingStops();
    this.overlay?.suspend();
    super.disconnectedCallback();

    if (this._open && !this.isConnected) {
      const generation = ++this.connectionGeneration;
      queueMicrotask(() => {
        if (generation !== this.connectionGeneration || this.isConnected || !this._open) return;
        this.deactivateOverlay(false);
        this.commitOpen(false);
        this.wasOpen = false;
        this.lastAnnouncedCount = undefined;
        this.toggleAttribute('open', false);
        const detail = Object.freeze({ reason: 'unmount' as const });
        const openings = this.openings;
        this.emit('lr-hide', detail);
        if (openings === this.openings) this.emit('lr-close', detail);
        if (openings === this.openings) this.emit('lr-after-hide', null);
      });
    }
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.announcements.adopted();
    this.hostDescription.adopted();
    this.lifecycleGeneration += 1;
    this.motionGeneration += 1;
    this.clearGeneration += 1;
    this.teardownRovingStops();
    this.deactivateOverlay(false);
  }

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    this.wasOpen = this.open;
    if (this.open) this.lastAnnouncedCount = this.safeCount;
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (changed.has('open') && !this.open && this.wasOpen) {
      const focusInside = composedContains(this, activeFocusFromHost(this));
      const repair = captureComposedFocusRepair(this, () => nearestExternalFocusTarget(this));
      this.deactivateOverlay(focusInside);
      if (repair) applyComposedFocusRepair(repair);
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const openChanged = this.open !== this.wasOpen;
    if (changed.has('open') || changed.has('withoutEscapeClears')) {
      this.syncOverlay();
    }
    if (this.open) {
      if (changed.has('open')) void this.syncRovingStops();
    } else if (changed.has('open')) {
      this.teardownRovingStops();
    }

    if (openChanged) {
      this.wasOpen = this.open;
      const motionGen = ++this.motionGeneration;
      if (this.open) {
        const count = this.safeCount;
        this.lastAnnouncedCount = count;
        if (count > 0) this.announcements.announcePolite(this.formatCountSummary(count));
        void this.completeShowTransition(motionGen);
      } else {
        this.lastAnnouncedCount = undefined;
        void this.completeHideTransition(motionGen);
      }
      return;
    }

    if (this.open && changed.has('count')) {
      const count = this.safeCount;
      if (count !== this.lastAnnouncedCount) {
        const previous = this.lastAnnouncedCount;
        this.lastAnnouncedCount = count;
        if (count > 0) {
          this.announcements.announcePolite(this.formatCountSummary(count));
        } else if (previous !== undefined && previous > 0) {
          this.announcements.announcePolite(this.localize('actionBarSelectionCleared'));
        }
      }
    }
  }

  private get safeCount(): number {
    return finiteCount(this.count, 0);
  }

  private formatCountSummary(count: number): string {
    return this.localize('actionBarSelectedCount', undefined, {
      count: this.formatLocaleNumber(count),
    });
  }

  private syncOverlay(): void {
    if (!this.isConnected || !this.open || this.withoutEscapeClears) {
      this.deactivateOverlay(false);
      return;
    }
    if (this.overlay?.isActive()) {
      this.overlay.resume();
      return;
    }
    this.overlay = activateOverlay({
      host: this,
      panel: () => this.renderRoot.querySelector<HTMLElement>('[part="toolbar"]'),
      modal: false,
      trapFocus: false,
      onEscape: () => {
        this.requestClear('escape');
      },
    });
  }

  private deactivateOverlay(restoreFocus: boolean): void {
    const active = this.overlay;
    if (!active) return;
    this.overlay = undefined;
    active.deactivate({ restoreFocus });
  }

  private readonly slideHold = {
    capture: true,
    handleEvent: (event: PointerEvent): void => holdSlideIn(event, (animation) =>
      ((animation as CSSAnimation).animationName ?? '').startsWith('lr-action-bar-enter')),
  };

  private async completeShowTransition(generation: number): Promise<void> {
    const toolbar = this.toolbar;
    const view = this.ownerDocument.defaultView;
    if (toolbar && view && !prefersReducedMotion(this)) {
      void view.getComputedStyle(toolbar).opacity;
      const animations = toolbar.getAnimations({ subtree: true }).filter((animation) => {
        const end = animation.effect?.getComputedTiming().endTime;
        return typeof end === 'number' && Number.isFinite(end);
      });
      await Promise.all(animations.map((animation) => animation.finished.catch(() => undefined)));
    } else {
      await Promise.resolve();
    }
    if (generation !== this.motionGeneration || !this.isConnected || !this.open) return;
    this.emit('lr-after-show', null);
  }

  private async completeHideTransition(generation: number): Promise<void> {
    await Promise.resolve();
    if (generation !== this.motionGeneration || !this.isConnected || this.open) return;
    this.emit('lr-after-hide', null);
  }

  private commitOpen(next: boolean): void {
    const previous = this._open;
    if (previous === next) return;
    this._open = next;
    this.clearGeneration += 1;
    if (next) this.openings += 1;
    this.requestUpdate('open', previous);
  }

  private requestOpen(next: boolean, reason: LyraActionBarCloseReason = 'api'): boolean {
    if (this.openRequest.coalesce(next)) return false;
    if (next === this._open) return false;
    const wasConnected = this.isConnected;
    const startDocument = this.ownerDocument;
    this.openRequest.begin(next);
    const abort = (): false => {
      this.openRequest.finish();
      this.toggleAttribute('open', this._open);
      return false;
    };
    const interrupted = (): boolean =>
      this.openRequest.superseded(next) ||
      (wasConnected && (!this.isConnected || this.ownerDocument !== startDocument));
    const prevented = next
      ? this.emit('lr-show', null, { cancelable: true }).defaultPrevented
      : this.emit('lr-close-request', Object.freeze({ reason }), { cancelable: true }).defaultPrevented;
    if (prevented || interrupted()) return abort();
    this.commitOpen(next);
    this.openRequest.finish();
    if (!next) {
      const detail = Object.freeze({ reason });
      const openings = this.openings;
      this.emit('lr-hide', detail);
      // A listener that reopened the bar owns the state now: reporting a close would be wrong.
      if (openings !== this.openings) return false;
      this.emit('lr-close', detail);
      if (openings !== this.openings) return false;
    }
    return true;
  }

  private requestClear(reason: LyraActionBarClearReason): boolean {
    if (!this.open || !this.isConnected || this.clearing) return false;
    const generation = ++this.clearGeneration;
    const startDocument = this.ownerDocument;
    const detail = Object.freeze({ reason });
    this.clearing = true;
    let prevented: boolean;
    try {
      prevented = this.emit('lr-clear-request', detail, { cancelable: true }).defaultPrevented;
    } finally {
      this.clearing = false;
    }
    if (
      prevented ||
      !this.isConnected ||
      this.ownerDocument !== startDocument ||
      !this.open ||
      this.clearGeneration !== generation
    ) {
      return false;
    }
    if (!this.requestOpen(false, reason) || this.ownerDocument !== startDocument) return false;
    this.emit('lr-clear', detail);
    this.announcements.announcePolite(this.localize('actionBarSelectionCleared'));
    this.lastAnnouncedCount = 0;
    return true;
  }

  private readonly onClearClick = (): void => {
    this.requestClear('clear-button');
  };

  private readonly onSlotChange = (): void => {
    if (!this.open) return;
    void this.syncRovingStops();
  };

  /** The actions that share one Tab stop, and the text fields that keep their own. */
  private toolbarTargets(): HTMLElement[] {
    const toolbar = this.toolbar;
    if (!toolbar) return [];
    return collectComposedFocusTargets(toolbar, {
      mode: 'programmatic',
      includeRoot: false,
    }).elements.filter(
      (element) =>
        (Boolean(isSemanticActionElement(element)) || this.hasAuthoredTabIndex(element)) &&
        !insideComposite(element, toolbar),
    );
  }

  private toolbarStops(targets = this.toolbarTargets()): HTMLElement[] {
    return targets.filter((element) => !isTextEntry(element));
  }

  private slottedElements(): Element[] {
    const elements: Element[] = [];
    for (const slot of this.renderRoot.querySelectorAll<HTMLSlotElement>('slot')) {
      elements.push(...slot.assignedElements({ flatten: true }));
    }
    return elements;
  }

  private hasAuthoredTabIndex(element: HTMLElement): boolean {
    const lease = this.managedStops.get(element);
    return lease ? lease.hasAuthored(element) : element.hasAttribute('tabindex');
  }

  private writeStopTabIndex(element: HTMLElement, tabIndex: 0 | -1): void {
    let lease = this.managedStops.get(element);
    if (!lease) {
      lease = leaseTabIndex();
      this.managedStops.set(element, lease);
    }
    lease.set(element, tabIndex);
  }

  private teardownRovingStops(): void {
    this.rovingGeneration += 1;
    this.focusedStop = undefined;
    this.stopObserver?.disconnect();
    this.stopObserver = undefined;
    for (const lease of this.managedStops.values()) lease.release();
    this.managedStops.clear();
  }

  private setRovingStops(toolbar: HTMLElement, targets: HTMLElement[], index: number): void {
    this.stopObserver?.disconnect();
    const stops = this.toolbarStops(targets);
    const nextStops = new Set(stops);
    for (const [previous, lease] of [...this.managedStops]) {
      if (!nextStops.has(previous)) {
        lease.release();
        this.managedStops.delete(previous);
      }
    }
    this.activeStopIndex = Math.min(Math.max(0, index), Math.max(0, stops.length - 1));
    stops.forEach((stop, stopIndex) => {
      this.writeStopTabIndex(stop, stopIndex === this.activeStopIndex ? 0 : -1);
    });
    this.observeStopMutations(toolbar, targets);
  }

  private observeStopMutations(toolbar: HTMLElement, stops: HTMLElement[]): void {
    this.stopObserver?.disconnect();
    const Observer = this.ownerDocument.defaultView?.MutationObserver;
    if (!Observer) {
      this.stopObserver = undefined;
      return;
    }
    const observer = new Observer(this.onStopMutations);
    const roots = new Set<Node>([toolbar, ...this.slottedElements()]);
    for (const stop of stops) {
      let current: Element | null = stop;
      while (current && current !== this) {
        const root = getRootNodeOf(current);
        if (root.nodeType === 11 && 'host' in root) roots.add(root);
        current = composedParentElement(current);
      }
    }
    const options = observeStopChanges();
    for (const root of roots) observer.observe(root, options);
    this.stopObserver = observer;
  }

  private readonly onStopMutations = (): void => {
    void this.syncRovingStops();
  };

  private async syncRovingStops(): Promise<void> {
    const generation = this.lifecycleGeneration;
    const owner = this.ownerDocument.defaultView;
    const request = ++this.rovingGeneration;
    if (!owner || !this.isConnected || !this.open) return;
    const slotted = this.slottedElements();
    await Promise.allSettled(
      slotted.map(
        async (el) => (el as Element & { updateComplete?: Promise<unknown> }).updateComplete,
      ),
    );
    await Promise.resolve();
    const toolbar = this.toolbar;
    if (
      request !== this.rovingGeneration ||
      generation !== this.lifecycleGeneration ||
      !this.isConnected ||
      this.ownerDocument.defaultView !== owner ||
      !this.open ||
      !toolbar
    ) {
      return;
    }
    const targets = this.toolbarTargets();
    const stops = this.toolbarStops(targets);
    const focused = this.focusedStop;
    const focusLost = focused !== undefined && !targets.includes(focused.stop);
    const exactIndex = focused ? stops.indexOf(focused.stop) : -1;
    const targetIndex =
      exactIndex >= 0
        ? exactIndex
        : focusLost
          ? Math.min(Math.max(0, focused.index), Math.max(0, stops.length - 1))
          : Math.min(Math.max(0, this.activeStopIndex), Math.max(0, stops.length - 1));
    this.setRovingStops(toolbar, targets, targetIndex);
    const target = stops[targetIndex];
    if (focusLost) {
      this.focusedStop = undefined;
      applyComposedFocusRepair(focused.repair, target ?? toolbar);
    }
  }

  private readonly onToolbarFocusIn = (event: FocusEvent): void => {
    const toolbar = event.currentTarget as HTMLElement;
    const targets = this.toolbarTargets();
    const path = event.composedPath();
    const position = targets.findIndex((target) => path.includes(target));
    if (position < 0) {
      this.focusedStop = undefined;
      return;
    }
    const stop = targets[position]!;
    const index = this.toolbarStops(targets.slice(0, position)).length;
    const repair = captureComposedFocusRepair(stop, toolbar);
    this.focusedStop = repair ? { index, repair, stop } : undefined;
    if (!isTextEntry(stop)) this.setRovingStops(toolbar, targets, index);
  };

  private readonly onToolbarFocusOut = (event: FocusEvent): void => {
    const destination = event.relatedTarget;
    if (
      destination &&
      (destination as Node).nodeType === 1 &&
      !composedContains(this, destination as Element)
    ) {
      this.focusedStop = undefined;
    }
  };

  private readonly onToolbarKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || isEditableKeyEventTarget(event)) return;
    const toolbar = event.currentTarget as HTMLElement;
    const targets = this.toolbarTargets();
    const stops = this.toolbarStops(targets);
    if (stops.length === 0) return;
    const path = event.composedPath();
    const originIndex = stops.findIndex((stop) => path.includes(stop));
    if (originIndex < 0 && path[0] !== toolbar) return;
    const currentIndex = originIndex >= 0 ? originIndex : this.activeStopIndex;
    const next = this.rovingToolbar.move(event, stops.length, currentIndex, this.effectiveDirection);
    if (next === null) return;
    event.preventDefault();
    this.focusedStop = undefined;
    this.setRovingStops(toolbar, targets, next);
    stops[next]!.focus();
  };

  override render(): TemplateResult | typeof nothing {
    if (!this.open) return nothing;
    const toolbarLabel = resolveAccessibleName(
      this,
      this.label,
      this.localize('actionBarLabel'),
    );
    const clearLabel = this.localize('actionBarClearSelection');
    const countSummary = this.formatCountSummary(this.safeCount);
    return html`<div
      part="toolbar"
      role="toolbar"
      tabindex="-1"
      aria-label=${toolbarLabel ?? nothing}
      @pointerdown=${this.slideHold}
      @keydown=${this.onToolbarKeyDown}
      @focusin=${this.onToolbarFocusIn}
      @focusout=${this.onToolbarFocusOut}
    ><div part="count"><slot name="count" @slotchange=${this.onSlotChange}>${countSummary}</slot></div><div part="actions"><slot @slotchange=${this.onSlotChange}></slot></div><div part="end" ?hidden=${!this.slotPresence.has('end')}><slot name="end" @slotchange=${this.onSlotChange}></slot></div><button
      type="button"
      part="clear-button"
      aria-label=${clearLabel}
      title=${clearLabel}
      @click=${this.onClearClick}
    ><span part="clear-icon" aria-hidden="true">${closeIcon()}</span></button></div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-action-bar': LyraActionBar;
  }
}
