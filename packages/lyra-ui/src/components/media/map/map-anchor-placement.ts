import { html, type TemplateResult } from 'lit';
import { DEV_DIAGNOSTICS, devWarnOnce } from '../../../internal/dev-mode-attribute-warning.js';
import { finiteNumber } from '../../../internal/numbers.js';
import { closeIcon } from '../../../internal/icons.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import type { LyraMapAnchorSafeArea } from './map-anchor-options.js';
import type { MapAnchorChildren, MapAnchorController, MapAnchorHost, MapAnchorMapHost } from './map-anchor-controller.js';
import { MAP_ANCHOR_SEAM, type MapAnchorChild, type MapAnchorOwnerOperation } from './map-anchor-seam.js';
import { tag } from '../../../internal/prefix.js';
import { MapAnchorAvoidance, mergeSafeAreas } from './map-anchor-avoid.js';
import { loadMapAnchorRuntime } from './map-feature-loader.js';
import { ownListLength } from './map-fit.js';
import type { MapHost, MapServices } from './map-session-context.js';

declare module './map-session-context.js' {
  interface MapServices { readonly anchors: MapAnchorPlacement; }
}

type Session = Pick<MapServices, 'connection' | 'map' | 'pendingLoads' | 'styleGeneration' | 'styleLoaded'
  | 'engine' | 'updating' | 'pointer' | 'view'>;

export class MapAnchorPlacement {
  constructor(private readonly session: Session, private readonly host: MapHost) {}

  controlsAvoidance?: MapAnchorAvoidance;
  syncControlsAvoidance(): void {
    if (!ownListLength(this.host.controlsAvoid) && !this.controlsAvoidance) return;
    this.controlsAvoidance ??= new MapAnchorAvoidance({ element: this.host, direction: () => this.session.view.effectiveDirection, changed: () => { this.applyControlsAvoid(); } });
    this.controlsAvoidance.observe(this.host.isConnected ? this.host.controlsAvoid : undefined);
    this.applyControlsAvoid();
  }
  legendAvoidance?: MapAnchorAvoidance;
  syncLegendAvoidance(): void {
    if (!ownListLength(this.host.legendAvoidElements) && !this.legendAvoidance) return;
    this.legendAvoidance ??= new MapAnchorAvoidance({ element: this.host, direction: () => this.session.view.effectiveDirection, changed: () => { this.applyLegendAvoid(); } });
    this.legendAvoidance.observeTargets(this.host.isConnected ? this.host.legendAvoidElements : undefined);
    this.applyLegendAvoid();
  }
  anchorAvoidance?: MapAnchorAvoidance;
  #mergedSafeArea?: { readonly authored: LyraMapAnchorSafeArea | undefined; readonly avoid: LyraMapAnchorSafeArea | undefined; readonly value: LyraMapAnchorSafeArea | undefined };
  /** `anchorSafeArea` with the observed `anchorAvoid` overlap folded in; stable while neither changes. */
  #effectiveSafeArea(): LyraMapAnchorSafeArea | undefined {
    const authored = this.host.anchorSafeArea, avoid = this.anchorAvoidance?.area, cached = this.#mergedSafeArea;
    if (cached && cached.authored === authored && cached.avoid === avoid) return cached.value;
    const value = mergeSafeAreas(authored, avoid);
    this.#mergedSafeArea = { authored, avoid, value };
    return value;
  }
  syncAnchorAvoidance(): void {
    const host = this.host;
    const { view } = this.session;
    if (!ownListLength(host.anchorAvoid) && !ownListLength(host.anchorAvoidSides) && !this.anchorAvoidance) return;
    this.anchorAvoidance ??= new MapAnchorAvoidance({ element: host, direction: () => view.effectiveDirection, changed: () => { this.scheduleSync(); }, gap: () => view.safeAnchorGap });
    if (host.isConnected) this.anchorAvoidance.observe(host.anchorAvoid, host.anchorAvoidSides);
    else this.anchorAvoidance.observe(undefined);
  }

  /** Placement and close ownership, once a requested coordinate has loaded the anchor runtime. */
  controller?: MapAnchorController;
  /** `loading` while the anchor runtime imports; `failed` until a coordinate is requested again
   * or the map reconnects. */
  load?: 'loading' | 'failed';
  syncRequested = false;
  /** `lr-map-anchor` children rendered through the `anchors` slot. */
  readonly childSet = new Set<MapAnchorChild>();
  readonly openChildAnchors = new Set<MapAnchorChild>();
  /** Discovers assignments before the optional slot exists, without adding chrome to unused maps. */
  readonly slotPresence = new SlotPresenceController(this.host, { observeLightDom: true });
  /** Their placement, once one has opened and the shared anchor runtime has loaded. */
  childAnchors?: MapAnchorChildren;

  /** The anchor controller. A requested coordinate loads its runtime once; nothing can be placed
   * before it exists, so without one the anchor simply stays hidden. */
  private runtime(): MapAnchorController | undefined {
    if (this.controller) return this.controller;
    if (this.host.anchorLngLat === null || this.host.anchorLngLat === undefined) return undefined;
    const runtime = this.#placementRuntime();
    return runtime && (this.controller = new runtime.MapAnchorController(this.#anchorHost()));
  }

  /** The anchor runtime, imported on first use; the slot anchor and every child anchor share one import. */
  #placementRuntime(): typeof loadMapAnchorRuntime.loaded {
    const runtime = loadMapAnchorRuntime.loaded;
    if (runtime || this.load) return runtime;
    this.load = 'loading';
    this.session.pendingLoads.observe(
      loadMapAnchorRuntime(),
      () => {
        this.load = undefined;
        if (this.host.isConnected) this.scheduleSync();
      },
      (error: unknown) => {
        this.load = 'failed';
        if (DEV_DIAGNOSTICS) devWarnOnce('lyra-map-anchor-runtime', `<${this.host.localName}>: the anchor runtime could not be loaded; anchors stay hidden until a new coordinate, open request or reconnect retries it.`, error);
      },
      () => { if (this.load === 'loading') this.load = undefined; },
    );
    return undefined;
  }

  /** Child-anchor placement, created once a registered child opens and the runtime has loaded. */
  anchorChildren(): MapAnchorChildren | undefined {
    if (this.childAnchors || this.openChildAnchors.size === 0) return this.childAnchors;
    const runtime = this.#placementRuntime();
    return this.childAnchors = runtime && new runtime.MapAnchorChildren({
      ...this.#anchorMapHost(),
      // Children stay placed through a same-engine style replacement and re-place once it is restored.
      engineReady: () => this.session.styleLoaded || this.session.engine.mapLoadEmitted,
      canvas: () => { try { return (this.session.map?.getCanvas?.() as HTMLCanvasElement | undefined) ?? null; } catch { return null; } },
    }, this.childSet);
  }

  sync(): void { this.runtime()?.sync(); this.anchorChildren()?.sync(); }

  /** Places the anchors on the next animation frame, once however many callers ask. */
  scheduleSync(): void { this.runtime()?.schedule(); this.anchorChildren()?.schedule(); }

  onFocus = (event: FocusEvent): void => { this.controller?.focusIn(event); };

  onSlotChange = (): void => { this.scheduleSync(); };

  /** Re-checks registered children and lets newly assigned ones, or ones inside an assigned wrapper, attach. */
  onChildrenChange = (event: Event): void => {
    const refresh = (node: Element): void => { (node as Partial<MapAnchorChild>)[MAP_ANCHOR_SEAM]?.('refresh'); };
    this.childSet.forEach(refresh);
    for (const node of (event.target as HTMLSlotElement).assignedElements({ flatten: true })) {
      if (node.localName === tag('map-anchor') && !customElements.get(node.localName)) {
        if (DEV_DIAGNOSTICS) devWarnOnce('lyra-map-anchor-undefined', `<${this.host.localName}>: import @aceshooting/lyra-ui/components/${node.localName}.js to place <${node.localName}> children.`);
      }
      refresh(node); node.querySelectorAll(tag('map-anchor')).forEach(refresh);
    }
  };

  #anchorMapHost(): MapAnchorMapHost {
    const session = this.session;
    const { view } = session;
    return {
      element: this.host,
      container: () => view.containerEl,
      map: () => session.map,
      generations: () => [session.styleGeneration, session.connection],
      updateActive: () => session.updating,
      afterUpdate: (callback, key) => { view.scheduleAfterUpdate(callback, key); },
      interactionBlocked: () => session.pointer.blocked(),
      direction: () => view.effectiveDirection,
      mapSafeArea: () => this.#effectiveSafeArea(),
    };
  }

  #anchorHost(): MapAnchorHost {
    const host = this.host;
    const { view } = this.session;
    return {
      ...this.#anchorMapHost(),
      key: 'map-anchor',
      overlayHost: host,
      wrapper: () => view.anchorEl,
      fence: () => view.anchorBoundaryEl,
      content: () => host.shadowRoot?.querySelector<HTMLSlotElement>('slot[name="anchor"]'),
      styleLoaded: () => this.session.styleLoaded,
      request: () => host.anchorLngLat,
      boundary: () => host.anchorBoundary,
      safeArea: () => this.#effectiveSafeArea(),
      closable: () => host.anchorClosable,
      pending: () => host.isUpdatePending,
      requestClose: detail => !view.emit('lr-map-anchor-close-request', detail, { cancelable: true }).defaultPrevented,
      retire: () => { host.anchorLngLat = null; },
      emitClose: detail => { view.emit('lr-map-anchor-close', detail); },
    };
  }

  /** The `anchorClosable` action: localized text, or an icon button named by the same string. */
  renderClose(): TemplateResult {
    const { view } = this.session;
    const onClick = (): void => { this.controller?.close('close-button'); };
    return this.host.anchorCloseAppearance === 'icon'
      ? html`<button type="button" part="anchor-close" data-appearance="icon" aria-label=${view.localize('close')} @click=${onClick}
          ><span part="anchor-close-icon" aria-hidden="true"><slot name="anchor-close-icon">${closeIcon()}</slot></span></button>`
      : html`<button type="button" part="anchor-close" @click=${onClick}>${view.localize('close')}</button>`;
  }

  get safeAnchorGap(): number {
    return Math.max(0, finiteNumber(this.host.anchorAvoidGap, 0));
  }

  handleChildSeam(anchor: MapAnchorChild, operation: MapAnchorOwnerOperation, value?: unknown): unknown {
    if (operation === 'disconnect') {
      this.session.view.emit('lr-map-anchor-disconnect', {
        anchor,
        reason: value === 'map-removed' ? 'map-removed' : 'disconnect',
      });
      return;
    }
    if (operation === 'attach') this.childSet.add(anchor);
    if (operation === 'detach') this.childSet.delete(anchor);
    if (anchor.open && this.childSet.has(anchor)) this.openChildAnchors.add(anchor);
    else this.openChildAnchors.delete(anchor);
    // A new open request retries a runtime whose import failed.
    if (operation === 'request' && this.load === 'failed') this.load = undefined;
    return this.anchorChildren()?.run(anchor, operation, value);
  }

  /** Writes the observed `controlsAvoid` overlap onto `[part="base"]` as private inset edges that
   * fold the authored `--lr-map-controls-inset-*` in; a free edge is removed, so the public token
   * alone applies exactly as before. Re-run after the first render. */
  private applyControlsAvoid(): void {
    const base = this.host.shadowRoot?.querySelector<HTMLElement>('[part="base"]');
    if (!base) return;
    const area = this.controlsAvoidance?.area;
    for (const [key, edge] of [['blockStart', 'block-start'], ['blockEnd', 'block-end'], ['inlineStart', 'inline-start'], ['inlineEnd', 'inline-end']] as const) {
      const name = `--_lr-map-controls-inset-${edge}`, value = area?.[key];
      if (value) base.style.setProperty(name, `calc(var(--lr-map-controls-inset-${edge}, 0px) + ${value}px)`);
      else base.style.removeProperty(name);
    }
  }

  /** Writes observed `legendAvoidElements` overlap onto `[part="base"]` so the legend clears those obstacles. */
  applyLegendAvoid(): void {
    const base = this.host.shadowRoot?.querySelector<HTMLElement>('[part="base"]');
    if (!base) return;
    const area = this.legendAvoidance?.area;
    for (const [key, edge] of [['blockStart', 'block-start'], ['blockEnd', 'block-end'], ['inlineStart', 'inline-start'], ['inlineEnd', 'inline-end']] as const) {
      const name = `--_lr-map-legend-avoid-${edge}`, value = area?.[key];
      if (value) base.style.setProperty(name, `${value}px`);
      else base.style.removeProperty(name);
    }
  }
}
