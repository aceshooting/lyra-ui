import type { PropertyValues } from 'lit';
import { layoutAxisExtent } from '../../../internal/layout-scale.js';
import {
  CollapseBreakpointController,
  OrientationBreakpointController,
  type BreakpointBasis,
} from '../../../internal/orientation-breakpoint.js';
import { OwnedResizeObserver } from '../../../internal/owned-observer.js';
import type { LyraOrientation } from '../../../internal/shared-unions.js';
import type { LyraMultiSplitCollapsePaneOptions } from './multi-split-floating-drawer.js';
import type {
  LyraMultiSplitCollapseMode,
  LyraMultiSplitCollapseState,
  LyraMultiSplitCollapseStateInput,
} from './multi-split-panel-layout.js';

export interface MultiSplitCollapseElement extends HTMLElement {
  readonly hasUpdated: boolean;
  readonly orientation: LyraOrientation;
  readonly narrowOrientation: LyraOrientation;
  readonly orientationBreakpoint?: number | string;
  readonly orientationBreakpointBasis: BreakpointBasis;
  readonly collapse: LyraMultiSplitCollapseMode;
  readonly railBreakpoint: number | string;
  readonly floatBreakpoint: number | string;
  readonly collapseBreakpointBasis: BreakpointBasis;
  readonly releasePinOnBreakpoint: boolean;
  open: boolean;
  requestUpdate(name?: PropertyKey, oldValue?: unknown): void;
}

export interface MultiSplitCollapseHooks {
  readonly baseEl: () => HTMLElement | undefined;
  readonly panelCount: () => number;
  readonly endDragGestures: () => void;
  readonly decorateOwnedPanels: () => void;
  readonly relocateFocusOutOfCollapsingPanel: (
    next: LyraMultiSplitCollapseState,
    preferredTarget?: HTMLElement | null,
  ) => void;
  readonly setPendingDrawerCloseOptions: (options?: LyraMultiSplitCollapsePaneOptions) => void;
  readonly clearPendingDrawerCloseOptions: () => void;
  readonly emitCollapseChange: (state: LyraMultiSplitCollapseState) => void;
  readonly emitOrientationChange: (orientation: LyraOrientation) => void;
  readonly emitToggleRequest: (expanded: boolean) => CustomEvent<{ readonly expanded: boolean }>;
  readonly emitToggle: (expanded: boolean) => void;
}

/**
 * Owns responsive collapse/orientation breakpoint observation, pin/auto state machine,
 * cancelable drawer open/close proposals, and `collapse-state` reflection repair for `<lr-multi-split>`.
 */
export class MultiSplitCollapseController {
  private stateValue: LyraMultiSplitCollapseState = 'wide';
  #forced = false;
  #pinnedBand?: LyraMultiSplitCollapseState;
  #preferredCollapseFocusTarget?: HTMLElement | null;
  #measuredInlineSize = Number.POSITIVE_INFINITY;
  #effectiveOrientation: LyraOrientation = 'horizontal';
  #repairingCollapseStateAttr = false;
  private toggleProposalDepth = 0;
  private toggleProposalMutationVersion = 0;
  #forcedCloseVersion = 0;
  readonly #resizeObserver: OwnedResizeObserver;
  #observedElement?: HTMLElement;
  #observerOwnerDocument?: Document;
  readonly orientationBreakpoints: OrientationBreakpointController;
  readonly #collapseBreakpoints: CollapseBreakpointController;

  constructor(
    private readonly host: MultiSplitCollapseElement,
    private readonly hooks: MultiSplitCollapseHooks,
  ) {
    this.#resizeObserver = new OwnedResizeObserver(host as never, (entries) =>
      this.#onCollapseResize(entries),
    );
    this.orientationBreakpoints = new OrientationBreakpointController(host as never, () =>
      this.updateEffectiveOrientation(this.#measuredInlineSize, true),
    );
    this.#collapseBreakpoints = new CollapseBreakpointController(host as never, () =>
      this.updateCollapseState(this.#measuredInlineSize, true),
    );
  }

  get collapseState(): LyraMultiSplitCollapseState {
    return this.effectiveCollapseStateFor(this.host.collapse);
  }

  setCollapseState(next: LyraMultiSplitCollapseStateInput): void {
    if (this.#repairingCollapseStateAttr) return;
    if (next !== 'wide' && next !== 'rail' && next !== 'floating') {
      // Removal and unknown values release the pin just like `'auto'`.
      this.#releaseCollapsePin();
      this.updateCollapseState(this.pinMeasurementWidth());
      if (this.host.hasUpdated) this.repairCollapseStateAttribute();
      return;
    }
    this.#forced = true;
    this.#pinnedBand = this.#collapseBreakpoints.classify(this.pinMeasurementWidth());
    this.#setRequestedCollapseState(next);
    if (this.host.hasUpdated) this.repairCollapseStateAttribute();
  }

  get effectiveOrientation(): LyraOrientation {
    return this.#effectiveOrientation;
  }

  /**
   * Flex order already places panel 0 at logical start, on the right in RTL. Mirror drag and
   * keyboard deltas only. Return `-1` if collapse is off or fewer than two panels exist.
   */
  get collapsingIndex(): number {
    const count = this.hooks.panelCount();
    if (this.host.collapse === 'none' || count < 2) return -1;
    return this.host.collapse === 'start' ? 0 : count - 1;
  }

  get collapseActive(): boolean {
    return this.collapsingIndex !== -1 && this.collapseState !== 'wide';
  }

  get paneExpanded(): boolean {
    const state = this.collapseState;
    if (state === 'floating') return this.host.open;
    return state === 'wide';
  }

  /**
   * Viewport orientation uses `matchMedia` alone. Even viewport collapse keeps measuring the base
   * for `'auto'` release and any container-based orientation breakpoint.
   */
  get responsiveObservationEnabled(): boolean {
    return (
      this.host.collapse !== 'none' ||
      this.orientationBreakpoints.containerObservationEnabled
    );
  }

  seedInlineSize(): void {
    const hostWidth = layoutAxisExtent(this.host, 'width').size;
    if (hostWidth > 0) this.#measuredInlineSize = hostWidth;
  }

  pinMeasurementWidth(): number {
    // Before the first render, use the seeded width so a pin starts in the right band.
    const live = this.hooks.baseEl()?.clientWidth ?? 0;
    return live > 0 ? live : this.#measuredInlineSize;
  }

  effectiveCollapseStateFor(
    collapse: LyraMultiSplitCollapseMode,
    panelCount: number = this.hooks.panelCount(),
  ): LyraMultiSplitCollapseState {
    return collapse !== 'none' && panelCount >= 2
      ? this.stateValue
      : 'wide';
  }

  expandPane(): void {
    this.#applyPaneIntent(true);
  }

  collapsePane(options?: LyraMultiSplitCollapsePaneOptions): void {
    const closingOpenDrawer = this.collapseState === 'floating' && this.host.open;
    if (closingOpenDrawer) this.hooks.setPendingDrawerCloseOptions(options);
    this.#preferredCollapseFocusTarget = options?.returnFocusTo;
    try {
      this.#applyPaneIntent(false);
    } finally {
      this.#preferredCollapseFocusTarget = undefined;
    }
    if (closingOpenDrawer && this.collapseState === 'floating' && this.host.open) {
      this.hooks.clearPendingDrawerCloseOptions();
    }
  }

  togglePane(): void {
    this.#applyPaneIntent(!this.paneExpanded);
  }

  #applyPaneIntent(expanded: boolean): void {
    if (this.collapsingIndex === -1) return;
    const band = this.#collapseBreakpoints.classify(this.pinMeasurementWidth());
    if (band === 'floating') {
      // Use the drawer in the floating band. Assigning `collapseState` would pin the state that
      // automatic tracking already supplies.
      if (this.collapseState !== 'floating') {
        this.#releaseCollapsePin();
        this.#setRequestedCollapseState('floating');
      }
      this.host.open = expanded;
      return;
    }
    const target: LyraMultiSplitCollapseState = expanded ? 'wide' : 'rail';
    if (this.collapseState === target) return;
    if (target === band) {
      // Release the conflicting pin when the band supplies the requested state.
      this.#releaseCollapsePin();
      this.#setRequestedCollapseState(target);
      return;
    }
    this.setCollapseState(target);
  }

  #releaseCollapsePin(): void {
    this.#forced = false;
    this.#pinnedBand = undefined;
  }

  willUpdateOrientation(changed: PropertyValues): void {
    if (
      changed.has('orientationBreakpoint') ||
      changed.has('orientationBreakpointBasis')
    ) {
      this.orientationBreakpoints.configure(
        this.host.orientationBreakpoint,
        this.host.orientationBreakpointBasis,
      );
    }
    // Read host width after bindings commit, only when responsive layout needs it.
    if (!this.host.hasUpdated && this.host.isConnected && this.responsiveObservationEnabled) {
      this.seedInlineSize();
    }
    if (
      changed.has('orientation') ||
      changed.has('narrowOrientation') ||
      changed.has('orientationBreakpoint') ||
      changed.has('orientationBreakpointBasis')
    ) {
      // Viewport queries are fresh after `configure()`. Container measurements may be stale, so
      // defer their event to ResizeObserver. Lit lists initial assignments as changes even though
      // the first axis is silent.
      this.updateEffectiveOrientation(
        this.#measuredInlineSize,
        this.host.hasUpdated && this.host.orientationBreakpointBasis === 'viewport',
      );
    }
  }

  willUpdateCollapse(changed: PropertyValues): void {
    const collapseInputsChanged =
      changed.has('collapse') ||
      changed.has('railBreakpoint') ||
      changed.has('floatBreakpoint') ||
      changed.has('collapseBreakpointBasis');
    if (!collapseInputsChanged) return;
    const previousEffective = changed.has('collapse')
      ? this.effectiveCollapseStateFor(
          (changed.get('collapse') as LyraMultiSplitCollapseMode | undefined) ?? 'none',
        )
      : this.collapseState;
    // Switching edges can disable a different divider without changing `collapseState`.
    if (changed.has('collapse') && previousEffective !== 'wide') {
      this.hooks.endDragGestures();
    }
    this.#collapseBreakpoints.configure(
      this.host.railBreakpoint,
      this.host.floatBreakpoint,
      this.host.collapseBreakpointBasis,
    );
    // Classify before first paint using the live viewport queries or the host width seeded above.
    // As with orientation, the initial state is silent.
    if (this.collapsingIndex !== -1 && !this.#forced) {
      this.stateValue = this.#collapseBreakpoints.classify(this.#measuredInlineSize);
    }
    this.applyEffectiveCollapseTransition(
      previousEffective,
      this.collapseState,
      this.host.hasUpdated,
    );
  }

  reclassifyAfterMembershipChange(previousEffective: LyraMultiSplitCollapseState): void {
    if (this.collapsingIndex !== -1 && !this.#forced) {
      this.stateValue = this.#collapseBreakpoints.classify(this.pinMeasurementWidth());
    }
    this.applyEffectiveCollapseTransition(
      previousEffective,
      this.collapseState,
      this.host.hasUpdated,
    );
  }

  updateEffectiveOrientation(width: number, shouldEmit: boolean): void {
    const next: LyraOrientation = this.orientationBreakpoints.isBelow(width)
      ? this.host.narrowOrientation
      : this.host.orientation;
    if (next === this.#effectiveOrientation) return;
    // A live gesture's start coordinates belong to the previous axis.
    this.hooks.endDragGestures();
    this.#effectiveOrientation = next;
    this.host.requestUpdate();
    if (shouldEmit) {
      this.hooks.emitOrientationChange(next);
    }
    // An axis change can invalidate a pin even within the same band. Announce the resulting
    // collapse after orientation. Only initial render suppresses the release effects.
    if (this.#forced && this.host.releasePinOnBreakpoint) {
      this.#releaseCollapsePin();
      this.updateCollapseState(width, this.host.hasUpdated);
    }
  }

  applyEffectiveCollapseTransition(
    previous: LyraMultiSplitCollapseState,
    next: LyraMultiSplitCollapseState,
    shouldEmit = true,
  ): void {
    if (previous === next) return;
    this.hooks.endDragGestures();
    this.host.requestUpdate('collapseState', previous);
    const forceClose = previous === 'floating' && next !== 'floating' && this.host.open;
    const forcedCloseVersion = this.#forcedCloseVersion;
    if (shouldEmit) {
      // Move focus before hiding the pane or focus falls to the body and repair skips it. Decorate
      // before emitting so synchronous listeners see the new visibility, state and sizes.
      this.hooks.relocateFocusOutOfCollapsingPanel(next, this.#preferredCollapseFocusTarget);
      this.hooks.decorateOwnedPanels();
      this.hooks.emitCollapseChange(next);
    }
    if (
      forceClose &&
      this.#forcedCloseVersion === forcedCloseVersion &&
      this.collapseState !== 'floating'
    ) {
      this.setOpen(false, { force: true });
    }
  }

  setOpen(next: boolean, options?: { force?: boolean }): void {
    if (options?.force) {
      this.host.open = next;
      this.#forcedCloseVersion += 1;
      this.hooks.emitToggle(next);
      return;
    }
    if (this.host.open === next) return;
    const collapseState = this.collapseState;
    const open = this.host.open;
    const mutationVersion = this.toggleProposalMutationVersion;
    this.toggleProposalDepth += 1;
    try {
      const event = this.hooks.emitToggleRequest(next);
      if (
        event.defaultPrevented ||
        this.toggleProposalMutationVersion !== mutationVersion ||
        this.collapseState !== collapseState ||
        this.host.open !== open
      ) {
        return;
      }
    } finally {
      this.toggleProposalDepth -= 1;
    }
    this.host.open = next;
    this.hooks.emitToggle(next);
  }

  noteRequestUpdate(name?: PropertyKey, oldValue?: unknown): void {
    if (
      this.toggleProposalDepth > 0 &&
      ((name === 'open' && oldValue !== this.host.open) ||
        (name === 'collapse' && oldValue !== this.host.collapse) ||
        (name === 'collapseState' && oldValue !== this.collapseState))
    ) {
      this.toggleProposalMutationVersion += 1;
    }
  }

  #setRequestedCollapseState(
    next: LyraMultiSplitCollapseState,
    shouldEmit = true,
  ): void {
    const previousEffective = this.collapseState;
    if (next === this.stateValue) {
      if (this.host.getAttribute('collapse-state') !== previousEffective) {
        this.host.requestUpdate('collapseState', next);
      }
      return;
    }
    this.stateValue = next;
    const nextEffective = this.collapseState;
    this.applyEffectiveCollapseTransition(previousEffective, nextEffective, shouldEmit);
    // When collapse is disabled, restore `collapse-state` to `wide` even without a transition.
    if (previousEffective === nextEffective && next !== nextEffective) {
      this.host.requestUpdate('collapseState', next);
    }
  }

  updateCollapseState(width: number, shouldEmit = true): void {
    if (this.host.collapse === 'none') return;
    const classified = this.#collapseBreakpoints.classify(width);
    if (this.#forced) {
      // A pin survives measurements in its original band.
      if (!this.host.releasePinOnBreakpoint || classified === this.#pinnedBand) return;
      this.#releaseCollapsePin();
    }
    this.#setRequestedCollapseState(classified, shouldEmit);
  }

  repairCollapseStateAttribute(): void {
    const effective = this.collapseState;
    if (!this.host.hasAttribute('collapse-state') || this.host.getAttribute('collapse-state') === effective) {
      return;
    }
    this.#repairingCollapseStateAttr = true;
    try {
      this.host.setAttribute('collapse-state', effective);
    } finally {
      this.#repairingCollapseStateAttr = false;
    }
  }

  armObserver(): void {
    const observedElement = this.hooks.baseEl();
    if (!this.host.isConnected || !observedElement) return;
    const ownerDocument = this.host.ownerDocument;
    if (
      this.#resizeObserver.active &&
      this.#observedElement === observedElement &&
      this.#observerOwnerDocument === ownerDocument
    ) {
      return;
    }
    this.resetObserver();
    this.#observedElement = observedElement;
    this.#observerOwnerDocument = ownerDocument;
    this.#resizeObserver.observe(observedElement);
  }

  #onCollapseResize(entries: readonly ResizeObserverEntry[]): void {
    const observedElement = this.#observedElement;
    if (!observedElement || this.hooks.baseEl() !== observedElement) return;
    const box = entries[0]?.contentBoxSize?.[0];
    const width = box ? box.inlineSize : observedElement.getBoundingClientRect().width;
    this.#measuredInlineSize = width;
    this.updateCollapseState(width);
    this.updateEffectiveOrientation(width, true);
  }

  resetObserver(): void {
    this.#resizeObserver.clear();
    this.#observedElement = undefined;
    this.#observerOwnerDocument = undefined;
  }

  syncObserver(): void {
    if (!this.responsiveObservationEnabled) {
      this.resetObserver();
      return;
    }
    this.armObserver();
  }
}
