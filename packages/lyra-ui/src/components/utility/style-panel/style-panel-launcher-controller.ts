import { isDefinedForRoot, scopeOf, type LyraDefinitionRoot } from '../../../internal/definition-registry.js';
import { loadLazyChildren, trackLazyChildLoad, type LazyChildLoaders } from '../../../internal/lazy-children.js';
import { activatePassiveOverlay, type PassiveOverlayHandle } from '../../../internal/passive-overlay.js';
import { tag } from '../../../internal/prefix.js';
import type { LyraPopover } from '../../overlays/overlay/popover.class.js';

export type LauncherPopoverKind = 'mode' | 'accent' | 'design';

export interface StylePanelLauncherHost extends HTMLElement {
  readonly renderRoot: HTMLElement | DocumentFragment;
  readonly layout: string;
  readonly modeLauncher: string;
  readonly launcherCollapse: string;
  readonly withoutReset: boolean;
  readonly disabled: boolean;
  requestUpdate(name?: PropertyKey, oldValue?: unknown): void;
}

export interface StylePanelLauncherDeps {
  readonly ownChildren: LazyChildLoaders;
  readonly axes: () => readonly string[];
  readonly isBuilt: (kind: LauncherPopoverKind) => boolean;
  readonly markBuilt: (kind: LauncherPopoverKind) => void;
  readonly hideTooltip: (triggerId: string) => void;
  readonly renderComplete: () => Promise<boolean>;
}

const MAX_SETTLE_PASSES = 3;

function kindOf(popover: Element): LauncherPopoverKind | null {
  if (popover.classList.contains('mode-popover')) return 'mode';
  if (popover.classList.contains('accent-popover')) return 'accent';
  if (popover.classList.contains('design-popover')) return 'design';
  return null;
}

function addAxisTags(
  axis: string,
  panelTags: Set<string>,
  ownTags: Set<string>,
  includeAccentClear: boolean,
): void {
  if (axis === 'mode' || axis === 'surface' || axis === 'density') panelTags.add('segmented');
  else if (axis === 'surface-opacity') panelTags.add('slider');
  else if (axis === 'accent') {
    panelTags.add('swatch-picker');
    if (includeAccentClear) panelTags.add('button');
  } else if (axis === 'custom-accent') {
    ownTags.add('color-picker');
    panelTags.add('button');
  } else {
    panelTags.add('select');
    panelTags.add('option');
  }
}

/**
 * Coordinates lazy-child preloading, detached-root warming, trigger busy state, and
 * cancellation for `<lr-style-panel layout="launcher">` popovers so a first open reveals
 * one complete, defined surface without blank flashes or height jumps.
 */
export class StylePanelLauncherController {
  #token = 0;
  #pending?: LyraPopover | undefined;
  #loadingTriggerId: string | null = null;
  #overlayHandle?: PassiveOverlayHandle | undefined;
  #cancelListeners?: AbortController | undefined;
  #allowingShow?: LyraPopover | undefined;
  #clearingPending = false;

  constructor(
    private readonly host: StylePanelLauncherHost,
    private readonly deps: StylePanelLauncherDeps,
  ) {}

  get loadingTriggerId(): string | null {
    return this.#loadingTriggerId;
  }

  /** Whether this controller currently owns a launcher popover load/render pass. */
  get isPreparing(): boolean {
    return this.#pending !== undefined || this.#clearingPending;
  }

  /** Whether any active pending open still belongs to a connected popover in this panel. */
  isPendingConnected(): boolean {
    return !this.#pending || this.host.renderRoot.contains(this.#pending);
  }

  /** Cancels any pending launcher open, clears trigger busy state, and releases listeners. */
  cancel(): void {
    this.#token += 1;
    this.#clearingPending = false;
    this.#clearPending();
  }

  /** Warms the lazy definitions for one trigger's popover on hover or focus without mounting controls. */
  readonly onTriggerIntent = (event: Event): void => {
    if (this.host.disabled || !this.host.isConnected || this.host.layout !== 'launcher') return;
    const popover = (event.currentTarget as Element | null)?.closest<LyraPopover>(tag('popover')) ?? null;
    if (!popover || popover.open) return;
    const kind = kindOf(popover);
    if (kind) void this.#startPreload(popover, kind);
  };

  /** Drives manual launcher popovers on trigger click without stopping event propagation. */
  readonly onTriggerClick = (event: Event): void => {
    if (this.host.disabled || !this.host.isConnected) return;
    const popover = (event.currentTarget as Element | null)?.closest<LyraPopover>(tag('popover')) ?? null;
    if (!popover) return;
    if (popover.open) {
      void popover.hide();
      return;
    }
    if (this.#pending === popover) {
      this.cancel();
      return;
    }
    if (this.#pending) this.cancel();
    if (this.#isReady(popover)) {
      void popover.show();
      return;
    }
    const triggerId = popover.dataset['triggerId'];
    if (triggerId) this.deps.hideTooltip(triggerId);
    void this.#openPopover(popover, true);
  };

  /** Cancels a pending open when keyboard focus tabs off the loading trigger. */
  readonly onTriggerKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Tab' && this.#pending) this.cancel();
  };

  /** Guards direct programmatic opens (`popover.open = true` / `popover.show()`) before controls are ready. */
  readonly onPopoverShow = (event: Event): void => {
    const popover = event.currentTarget as LyraPopover | null;
    if (!popover || event.target !== popover) return;
    const triggerId = popover.dataset['triggerId'];
    if (triggerId) this.deps.hideTooltip(triggerId);
    if (this.#allowingShow === popover || this.#isReady(popover) || event.defaultPrevented) return;
    event.preventDefault();
    if (this.#pending !== popover) {
      trackLazyChildLoad(this.host, this.#openPopover(popover, false));
    }
  };

  /** Prepares a popover before a caller invokes `popover.show()`; resolves `false` if cancelled. */
  async prepareForOpen(popover: LyraPopover, showBusy: boolean): Promise<boolean> {
    if (this.#isReady(popover)) {
      if (this.#pending) this.cancel();
      return true;
    }
    const kind = kindOf(popover);
    return kind ? this.#prepare(popover, kind, showBusy) : true;
  }

  /** Lets the synchronous `lr-show` preflight of a prepared popover pass even if a lazy import failed. */
  showPrepared<T>(popover: LyraPopover, show: () => T): T {
    this.#allowingShow = popover;
    try {
      return show();
    } finally {
      if (this.#allowingShow === popover) this.#allowingShow = undefined;
    }
  }

  #neededTags(kind: LauncherPopoverKind): { readonly panelTags: readonly string[]; readonly ownTags: readonly string[] } {
    if (kind === 'mode') return { panelTags: ['segmented'], ownTags: [] };
    if (kind === 'accent') return { panelTags: ['swatch-picker', 'button'], ownTags: [] };
    const axes = this.deps.axes();
    const compact = this.host.launcherCollapse === 'compact';
    const designAxes = compact
      ? axes
      : axes.filter((axis) => axis !== 'accent' && (this.host.modeLauncher !== 'menu' || axis !== 'mode'));
    const includeAccentClear = !axes.includes('custom-accent') || !compact;
    const panelTags = new Set<string>();
    const ownTags = new Set<string>();
    for (const axis of designAxes) addAxisTags(axis, panelTags, ownTags, includeAccentClear);
    if (!this.host.withoutReset) panelTags.add('button');
    return { panelTags: [...panelTags], ownTags: [...ownTags] };
  }

  #isReady(popover: LyraPopover): boolean {
    const kind = kindOf(popover);
    if (!kind || !this.deps.isBuilt(kind) || typeof popover.show !== 'function') return false;
    const root = this.host.renderRoot as ParentNode & LyraDefinitionRoot;
    if (scopeOf(root)) return true;
    const { panelTags, ownTags } = this.#neededTags(kind);
    return panelTags.every((name) => isDefinedForRoot(root, tag(name))) &&
      ownTags.every((name) => isDefinedForRoot(root, tag(name)));
  }

  #probeLoad(owner: string | LazyChildLoaders, names: readonly string[]): Promise<boolean> | undefined {
    const root = this.host.renderRoot as ParentNode & LyraDefinitionRoot;
    if (scopeOf(root)) return undefined;
    const missing = names.filter((name) => !isDefinedForRoot(root, tag(name)));
    if (missing.length === 0) return undefined;
    const doc = this.host.ownerDocument;
    const probe = doc.createElement('div');
    for (const name of missing) probe.append(doc.createElement(tag(name)));
    return loadLazyChildren(owner, probe);
  }

  #startPreload(popover: LyraPopover, kind: LauncherPopoverKind): Promise<boolean> | undefined {
    const { panelTags, ownTags } = this.#neededTags(kind);
    const extraOwn = typeof popover.show !== 'function' ? [...ownTags, 'popover'] : ownTags;
    const panelLoad = this.#probeLoad('style-panel', panelTags);
    const ownLoad = extraOwn.length > 0 ? this.#probeLoad(this.deps.ownChildren, extraOwn) : undefined;
    if (!panelLoad || !ownLoad) return panelLoad ?? ownLoad;
    return Promise.all([panelLoad, ownLoad]).then(([a, b]) => a && b);
  }

  async #openPopover(popover: LyraPopover, fromTrigger: boolean): Promise<void> {
    const kind = kindOf(popover);
    if (!kind || !await this.#prepare(popover, kind, fromTrigger) || typeof popover.show !== 'function') return;
    void this.showPrepared(popover, () => popover.show());
  }

  async #prepare(popover: LyraPopover, kind: LauncherPopoverKind, showBusy: boolean): Promise<boolean> {
    this.cancel();
    const token = ++this.#token;
    this.#pending = popover;
    const trigger = popover.querySelector<HTMLElement>('[slot="trigger"]');
    const triggerId = popover.dataset['triggerId'] ?? null;
    this.#bindCancelHandlers(popover, trigger);

    const preload = this.#startPreload(popover, kind);
    if (preload) {
      if (showBusy && triggerId) this.#setLoadingTriggerId(triggerId);
      await preload;
      if (!this.#isCurrent(token, popover)) return false;
    }

    if (!this.deps.isBuilt(kind)) {
      this.deps.markBuilt(kind);
      await this.deps.renderComplete();
      if (!this.#isCurrent(token, popover)) return false;
    }

    await this.#settleControls(popover);
    if (!this.#isCurrent(token, popover)) return false;

    const hadBusyTrigger = this.#loadingTriggerId !== null;
    this.#clearingPending = hadBusyTrigger;
    try {
      this.#clearPending();
      if (hadBusyTrigger) {
        await this.deps.renderComplete();
        if (token !== this.#token || !this.#canStillOpen(popover)) return false;
      }
      return true;
    } finally {
      this.#clearingPending = false;
    }
  }

  async #settleControls(popover: LyraPopover): Promise<void> {
    const controls = popover.querySelector('.controls');
    if (!controls) return;
    if (this.host.ownerDocument !== document && !scopeOf(this.host.renderRoot as ParentNode & LyraDefinitionRoot)) {
      for (const child of controls.querySelectorAll(':not(:defined)')) {
        const { parentNode, nextSibling } = child;
        if (!parentNode || !customElements.get(child.localName) || child.matches(':defined')) continue;
        document.adoptNode(child);
        customElements.upgrade(child);
        parentNode.insertBefore(child, nextSibling);
      }
    }
    for (let pass = 0; pass < MAX_SETTLE_PASSES; pass += 1) {
      const pending: Promise<unknown>[] = [];
      for (const child of controls.querySelectorAll('*')) {
        if (!child.localName.includes('-') || !child.matches(':defined')) continue;
        const candidate = child as Element & { isUpdatePending?: unknown; updateComplete?: Promise<unknown> };
        if ((pass === 0 || candidate.isUpdatePending === true) && typeof candidate.updateComplete?.then === 'function') {
          pending.push(Promise.resolve(candidate.updateComplete).catch(() => undefined));
        }
      }
      if (pending.length === 0) return;
      await Promise.all(pending);
    }
  }

  #bindCancelHandlers(popover: LyraPopover, trigger: HTMLElement | null): void {
    this.#overlayHandle = activatePassiveOverlay({
      host: popover,
      panel: () => popover.shadowRoot?.querySelector<HTMLElement>('[part~="popup"]') ?? popover,
      onEscape: () => this.cancel(),
    });
    const controller = new AbortController();
    this.#cancelListeners = controller;
    this.host.ownerDocument.addEventListener('pointerdown', (event) => {
      if (!trigger || !event.composedPath().includes(trigger)) this.cancel();
    }, { capture: true, signal: controller.signal });
  }

  #setLoadingTriggerId(next: string | null): void {
    if (this.#loadingTriggerId === next) return;
    this.#loadingTriggerId = next;
    this.host.requestUpdate();
  }

  #clearPending(): void {
    this.#overlayHandle?.deactivate({ restoreFocus: false });
    this.#overlayHandle = undefined;
    this.#cancelListeners?.abort();
    this.#cancelListeners = undefined;
    this.#pending = undefined;
    this.#setLoadingTriggerId(null);
  }

  #canStillOpen(popover: LyraPopover): boolean {
    return this.host.isConnected && !this.host.disabled && this.host.layout === 'launcher' &&
      this.host.renderRoot.contains(popover);
  }

  #isCurrent(token: number, popover: LyraPopover): boolean {
    return token === this.#token && this.#pending === popover && this.#canStillOpen(popover);
  }
}
