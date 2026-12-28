import { html, nothing, type TemplateResult } from 'lit';
import { DEV_DIAGNOSTICS, devWarnOnce } from '../../../internal/dev-mode-attribute-warning.js';
import { finiteNumber } from '../../../internal/numbers.js';
import { closeIcon } from '../../../internal/icons.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import type { LyraMapAnchorSafeArea } from './map-anchor-options.js';
import type { MapAnchorChildren, MapAnchorController } from './map-anchor-controller.js';
import { MAP_ANCHOR_SEAM, type MapAnchorChild, type MapAnchorOwnerOperation } from './map-anchor-seam.js';
import { tag } from '../../../internal/prefix.js';
import { localNameOf, querySelectorAllOf } from '../../../internal/safe-dom-read.js';
import type { MapAnchorAvoidance } from './map-anchor-avoid.js';
import { loadMapAnchorRuntime } from './map-feature-loader.js';
import { ownListLength } from './map-fit.js';
import type { MapHost, MapServices } from './map-session-context.js';

type AnchorAvoidModule = typeof import('./map-anchor-avoid.js');
let anchorAvoidModule: AnchorAvoidModule | undefined;
let anchorAvoidPromise: Promise<AnchorAvoidModule | undefined> | undefined;

function loadAnchorAvoid(): Promise<AnchorAvoidModule | undefined> {
  if (!anchorAvoidPromise) {
    anchorAvoidPromise = import('./map-anchor-avoid.js').then(
      mod => { anchorAvoidModule = mod; return mod; },
      () => { anchorAvoidPromise = undefined; return undefined; },
    );
  }
  return anchorAvoidPromise;
}

declare module './map-session-context.js' {
  interface MapServices { readonly anchors: MapAnchorPlacement; }
}

type Session = Pick<MapServices, 'connection' | 'map' | 'pendingLoads' | 'styleGeneration' | 'styleLoaded'
  | 'engine' | 'updating' | 'pointer' | 'trackUiLoad' | 'view'>;

export class MapAnchorPlacement {
  constructor(private readonly session: Session, private readonly host: MapHost) {}

  readonly #avoidanceWanted = (): boolean => {
    const { host } = this;
    return [host.controlsAvoid, host.legendAvoidElements, host.anchorAvoid, host.anchorAvoidSides].some(ownListLength);
  };

  /** Forgets a failed load of the avoidance module that no property needs any more. */
  #avoidanceUnused(): void {
    if (!this.#avoidanceWanted()) this.session.view.lazyParts.forget('anchor-avoid');
  }

  /** Whether the shared avoidance module is loaded; otherwise loads it and calls `sync` again. */
  #avoidanceReady(sync: () => void): boolean {
    const { session } = this;
    if (anchorAvoidModule) {
      session.view.lazyParts.forget('anchor-avoid');
      return true;
    }
    const { connection } = session;
    session.trackUiLoad(session.view.lazyPart('anchor-avoid', loadAnchorAvoid(), this.#avoidanceWanted).then(mod => {
      if (mod && this.host.isConnected && session.connection === connection) sync();
    }));
    return false;
  }

  controlsAvoidance?: MapAnchorAvoidance;
  syncControlsAvoidance(): void {
    if (!ownListLength(this.host.controlsAvoid) && !this.controlsAvoidance) { this.#avoidanceUnused(); return; }
    if (!this.controlsAvoidance && !this.#avoidanceReady(() => { this.syncControlsAvoidance(); })) return;
    this.controlsAvoidance ??= new anchorAvoidModule!.MapAnchorAvoidance({ element: this.host, direction: () => this.session.view.effectiveDirection, changed: () => { this.applyControlsAvoid(); } });
    this.controlsAvoidance.observe(this.host.isConnected ? this.host.controlsAvoid : undefined);
    this.applyControlsAvoid();
  }
  legendAvoidance?: MapAnchorAvoidance;
  syncLegendAvoidance(): void {
    if (!ownListLength(this.host.legendAvoidElements) && !this.legendAvoidance) { this.#avoidanceUnused(); return; }
    if (!this.legendAvoidance && !this.#avoidanceReady(() => { this.syncLegendAvoidance(); })) return;
    this.legendAvoidance ??= new anchorAvoidModule!.MapAnchorAvoidance({ element: this.host, direction: () => this.session.view.effectiveDirection, changed: () => { this.applyLegendAvoid(); } });
    this.legendAvoidance.observeTargets(this.host.isConnected ? this.host.legendAvoidElements : undefined);
    this.applyLegendAvoid();
  }
  anchorAvoidance?: MapAnchorAvoidance;
  #mergedSafeArea?: { readonly authored: LyraMapAnchorSafeArea | undefined; readonly avoid: LyraMapAnchorSafeArea | undefined; readonly value: LyraMapAnchorSafeArea | undefined };
  /** `anchorSafeArea` with the observed `anchorAvoid` overlap folded in; stable while neither changes. */
  effectiveSafeArea(): LyraMapAnchorSafeArea | undefined {
    const authored = this.host.anchorSafeArea, avoid = this.anchorAvoidance?.area, cached = this.#mergedSafeArea;
    if (cached && cached.authored === authored && cached.avoid === avoid) return cached.value;
    const value = avoid && anchorAvoidModule ? anchorAvoidModule.mergeSafeAreas(authored, avoid) : authored;
    this.#mergedSafeArea = { authored, avoid, value };
    return value;
  }
  syncAnchorAvoidance(): void {
    const host = this.host;
    const { view } = this.session;
    if (!ownListLength(host.anchorAvoid) && !ownListLength(host.anchorAvoidSides) && !this.anchorAvoidance) { this.#avoidanceUnused(); return; }
    if (!this.anchorAvoidance && !this.#avoidanceReady(() => { this.syncAnchorAvoidance(); })) return;
    this.anchorAvoidance ??= new anchorAvoidModule!.MapAnchorAvoidance({ element: host, direction: () => view.effectiveDirection, changed: () => { this.scheduleSync(); }, gap: () => view.safeAnchorGap });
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
    return runtime && (this.controller = runtime.createSlotAnchorController(this, this.session, this.host));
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
    return this.childAnchors = runtime && runtime.createChildAnchors(this, this.session, this.host);
  }

  sync(): void { this.runtime()?.sync(); this.anchorChildren()?.sync(); }

  /** Places the anchors on the next animation frame, once however many callers ask. */
  scheduleSync(): void { this.runtime()?.schedule(); this.anchorChildren()?.schedule(); }

  onFocus = (event: FocusEvent): void => { this.controller?.focusIn(event); };

  onSlotChange = (): void => { this.scheduleSync(); };

  /** Re-checks registered children and lets newly assigned ones, or ones inside an assigned wrapper, attach. */
  onChildrenChange = (event: Event): void => {
    // The target, not this map's own slot: an anchor forwarded into a wrapper is assigned only there.
    const refresh = (node: Element): void => { (node as Partial<MapAnchorChild>)[MAP_ANCHOR_SEAM]?.('refresh'); };
    this.childSet.forEach(refresh);
    for (const node of (event.target as HTMLSlotElement).assignedElements({ flatten: true })) {
      if (localNameOf(node) === tag('map-anchor') && !customElements.get(node.localName)) {
        if (DEV_DIAGNOSTICS) devWarnOnce('lyra-map-anchor-undefined', `<${this.host.localName}>: import @aceshooting/lyra-ui/components/${node.localName}.js to place <${node.localName}> children.`);
      }
      refresh(node); querySelectorAllOf(node, tag('map-anchor')).forEach(refresh);
    }
  };

  /** The `anchorClosable` action: localized text, or an icon button named by the same string. */
  renderClose(): TemplateResult {
    const { view } = this.session;
    const onClick = (): void => { this.controller?.close('close-button'); };
    // icon-centring-exempt: mapAnchorSurfaceStyles in map-anchor-controller.ts applies iconCentring to [part='anchor-close'][data-appearance='icon']
    const label = view.localize('close');
    const icon = this.host.anchorCloseAppearance === 'icon';
    // One button for both appearances, so a change keeps the keyboard focus on it.
    return html`<button type="button" part="anchor-close" data-appearance=${icon ? 'icon' : nothing} aria-label=${icon ? label : nothing} @click=${onClick}
      >${icon
        ? html`<span part="anchor-close-icon" aria-hidden="true"><slot name="anchor-close-icon">${closeIcon()}</slot></span>`
        : label}</button>`;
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

  private applyControlsAvoid(): void {
    anchorAvoidModule?.applyControlsAvoid(this.host, this.controlsAvoidance);
  }

  applyLegendAvoid(): void {
    anchorAvoidModule?.applyLegendAvoid(this.host, this.legendAvoidance);
  }
}
