import type { VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import type { MapSceneControlActivation, MapSceneControlContext } from './map-scene-controls.js';
import { moveKeepingFocus } from './map-control-chrome.js';
import { mapGeolocationErrorCode, type LyraMapGeolocationErrorCode, type MapOwnedControlKind, type LyraMapControlPosition,
  type NormalizedMapControlOptions } from './map-control-options.js';
import { customAttributionList, declaredAttributionMarkup, readMapSourceAttributions } from './map-attribution-order.js';
import { loadMapControl } from './map-loader.js';
import { PendingLoadTracker } from './map-pending-load.js';
import type { LyraMapGeolocateDetail, LyraMapProjectionChangeDetail, LyraMapTerrainChangeDetail } from './map-types.js';
import type { MapControlIssue } from './map-view-state.js';
import type { MapHost, MapServices } from './map-session-context.js';

export interface MapManagedControl {
  setSceneContext?(context: MapSceneControlContext): void;
  refreshSceneControl?(): void;
  onAdd?(...args: unknown[]): HTMLElement;
  on?(type: string, callback: (event: unknown) => void): unknown;
  off?(type: string, callback: (event: unknown) => void): unknown;
}
export type MapManagedControlConstructor = new (options?: Record<string, unknown>) => unknown;
export interface MapControlLifecyclePeer {
  addControl(control: MapManagedControl, position: LyraMapControlPosition): unknown;
  removeControl(control: MapManagedControl): unknown;
  /** Native corner containers, used to move owned roots without recreating controls. */
  controlContainer?(position: LyraMapControlPosition): HTMLElement | undefined;
}
export type MapControlLifecycleEvent =
  { readonly kind: 'scene-action'; readonly action: MapSceneControlActivation } |
  { readonly kind: 'geolocate-error'; readonly code: LyraMapGeolocationErrorCode } |
  { readonly kind: 'geolocate-out-of-bounds'; readonly code: 'out-of-bounds' } |
  { readonly kind: 'geolocate-success'; readonly lngLat?: readonly [number, number]; readonly accuracy?: number };
export interface MapControlLifecycleContext {
  readonly scene?: MapSceneControlContext;
  /** Captures the component's current connection, map and control configuration. */
  readonly isCurrent: () => boolean;
  readonly onEvent: (event: MapControlLifecycleEvent) => void;
  readonly onFailure: (failure: { readonly kind: MapOwnedControlKind; readonly code: 'control-failed' }) => void;
  /** The native map whose public style and sources supply declared-order attribution credits. */
  readonly attribution?: { readonly map: object; readonly document: Document };
}
/** Reads a native `GeolocationPosition` through own data or its standard prototype getters only:
 *  finite `longitude`/`latitude` within range and a finite nonnegative `accuracy`, or nothing. */
function geolocatedPosition(event: unknown): { readonly lngLat: readonly [number, number]; readonly accuracy: number } | Record<string, never> {
  try {
    if (event === null || typeof event !== 'object') return {};
    const coords = (event as { readonly coords?: unknown }).coords;
    if (coords === null || typeof coords !== 'object') return {};
    const { longitude, latitude, accuracy } = coords as { readonly longitude?: unknown; readonly latitude?: unknown; readonly accuracy?: unknown };
    if (typeof longitude !== 'number' || typeof latitude !== 'number' || typeof accuracy !== 'number' ||
      !Number.isFinite(longitude) || !Number.isFinite(latitude) || !Number.isFinite(accuracy) ||
      Math.abs(longitude) > 180 || Math.abs(latitude) > 90 || accuracy < 0) return {};
    return { lngLat: Object.freeze([longitude, latitude] as const), accuracy };
  } catch { return {}; }
}
interface Entry {
  readonly map: MapControlLifecyclePeer;
  options: NormalizedMapControlOptions;
  root?: HTMLElement;
  attributionSeedApplied?: boolean;
  context: MapControlLifecycleContext;
  control?: MapManagedControl;
  installed: boolean;
  attempted: boolean;
  adding: boolean;
  subscribing: boolean;
  removed: boolean;
  retired: boolean;
  readonly subscriptions: { readonly type: string; readonly callback: (event: unknown) => void }[];
}

/**
 * Owns native controls and exact event subscriptions. The caller disables constructor-native
 * attribution and includes normalized attribution:true for an unset attribution option. Passing
 * attribution:false omits that entry. Provider attribution remains managed by the native control.
 * No location trigger is called: native user activation alone starts geolocation.
 */
export class MapControlsLifecycle {
  #generation = 0;
  readonly #entries = new Map<MapOwnedControlKind, Entry>();
  readonly #pendingLoads = new PendingLoadTracker();

  constructor(private readonly load: (kind: MapOwnedControlKind) => Promise<MapManagedControlConstructor | null | undefined>) {}

  async sync(map: MapControlLifecyclePeer, desired: ReadonlyMap<MapOwnedControlKind, NormalizedMapControlOptions>,
    context: MapControlLifecycleContext): Promise<void> {
    const generation = ++this.#generation;
    const retired: Entry[] = [];
    // Clear ownership before any callback-capable native teardown. Pending imports are retried
    // rather than stranded when the same desired configuration is synchronized again.
    for (const [kind, entry] of this.#entries) {
      const next = desired.get(kind);
      if (entry.map === map && entry.installed && next && (next.key === entry.options.key ||
        (entry.root && map.controlContainer && next.initialExpanded === entry.options.initialExpanded &&
          next.attributionOrder === entry.options.attributionOrder && JSON.stringify(next.options) === JSON.stringify(entry.options.options)))) {
        entry.context = context; entry.options = next;
        if (context.scene) entry.control?.setSceneContext?.(context.scene);
      }
      else { this.#entries.delete(kind); retired.push(entry); }
    }
    for (const entry of retired) this.#retire(entry);
    if (generation !== this.#generation || !this.#validContext(context) || generation !== this.#generation) return;
    const pending: Entry[] = [];
    // Start every import together, but never let completion order determine native insertion.
    for (const [kind, options] of desired) {
      if (generation !== this.#generation) break;
      if (this.#entries.has(kind)) continue;
      const entry: Entry = { map, options, context, installed: false, attempted: false, adding: false, subscribing: false,
        removed: false, retired: false, subscriptions: [] };
      this.#entries.set(kind, entry); pending.push(entry);
    }
    const loaded = await Promise.all(pending.map((entry) => new Promise<MapManagedControlConstructor | null | undefined>((resolve) => {
      let loadPromise: Promise<MapManagedControlConstructor | null | undefined>;
      try { loadPromise = this.load(entry.options.kind); } catch { resolve(undefined); return; }
      this.#pendingLoads.observe(
        loadPromise,
        (ctor) => resolve(ctor),
        () => resolve(undefined),
        () => resolve(undefined),
      );
    })));
    if (generation !== this.#generation || !this.#validContext(context)) return;
    const constructors = new Map(pending.map((entry, index) => [entry, loaded[index]]));
    const priority: readonly MapOwnedControlKind[] = ['navigation', 'scale', 'geolocate', 'globe', 'terrain', 'attribution'];
    for (const corner of ['top-left', 'top-right', 'bottom-left', 'bottom-right'] as const) {
      const ordered = priority.map(kind => this.#entries.get(kind)).filter((entry): entry is Entry =>
        entry !== undefined && entry.options.position === corner).sort((a, b) => a.options.order - b.options.order);
      const order = corner.startsWith('bottom') ? ordered.reverse() : ordered;
      for (const entry of order) {
        if (generation !== this.#generation || !this.#validContext(context)) return;
        if (constructors.has(entry)) this.#install(entry, constructors.get(entry));
      }
    }
    // Native bottom corners prepend; the resulting DOM and keyboard order is always top-to-bottom.
    for (const corner of ['top-left', 'top-right', 'bottom-left', 'bottom-right'] as const) {
      if (generation !== this.#generation || !this.#validContext(context)) return;
      const entries = priority.map(kind => this.#entries.get(kind)).filter((entry): entry is Entry =>
        entry !== undefined && entry.installed && entry.options.position === corner).sort((a, b) => a.options.order - b.options.order);
      for (let index = entries.length - 1; index >= 0; index--) {
        const entry = entries[index]!;
        if (generation !== this.#generation || !this.#current(entry)) return;
        try {
          const parent = map.controlContainer?.(corner);
          if (generation !== this.#generation || !this.#current(entry)) return;
          if (!parent || !entry.root) continue;
          const before = entries.slice(index + 1).find(next => next.root?.parentNode === parent)?.root ?? null;
          const root = entry.root;
          if (root.parentNode === parent && (before ? root.nextSibling === before : root.nextSibling === null)) continue;
          if (generation !== this.#generation || !this.#current(entry)) return;
          const restore = moveKeepingFocus(root, () => {
            if (generation === this.#generation && this.#current(entry)) parent.insertBefore(root, before);
          });
          if (generation !== this.#generation || !this.#current(entry)) return;
          restore();
          if (generation !== this.#generation || !this.#current(entry)) return;
        } catch {
          if (generation === this.#generation && this.#current(entry)) {
            try { entry.context.onFailure({ kind: entry.options.kind, code: 'control-failed' }); } catch { /* Caller owns feedback. */ }
          }
        }
      }
    }
  }

  /** Kinds whose installation the latest synchronization still awaits; retained installed controls are excluded. */
  pendingKinds(): ReadonlySet<MapOwnedControlKind> {
    return new Set([...this.#entries].filter(([, entry]) => !entry.installed && !entry.retired).map(([kind]) => kind));
  }

  /** The exact root an installed owned control returned from its public `onAdd` hook. */
  ownedRoot(kind: MapOwnedControlKind): HTMLElement | undefined {
    const entry = this.#entries.get(kind);
    return entry?.installed && !entry.retired ? entry.root : undefined;
  }

  /** Applies the installation's preference on its first compact layout, including after credits load. */
  applyAttributionSeed(): boolean {
    const entry = this.#entries.get('attribution');
    const seed = entry?.options.initialExpanded;
    const root = entry?.root;
    if (!entry?.installed || seed === undefined || entry.attributionSeedApplied ||
      !root?.classList.contains('maplibregl-compact') || !this.#current(entry)) return false;
    entry.attributionSeedApplied = true;
    // The peer uses both flags to display credits and to handle the next native activation.
    root.classList.toggle('maplibregl-compact-show', seed);
    root.toggleAttribute('open', seed);
    return true;
  }

  refreshSceneControls(): void {
    for (const entry of this.#entries.values()) if (this.#current(entry)) entry.control?.refreshSceneControl?.();
  }

  /** Retire subscriptions before the caller removes the native map. Reusable after reconnect. */
  dispose(): void {
    this.#generation += 1;
    this.#pendingLoads.cancelAll();
    const retired = [...this.#entries.values()]; this.#entries.clear();
    for (const entry of retired) this.#retire(entry);
  }

  #validContext(context: MapControlLifecycleContext): boolean {
    try { return context.isCurrent(); } catch { return false; }
  }

  #current(entry: Entry): boolean {
    const owned = (): boolean => !entry.retired && this.#entries.get(entry.options.kind) === entry;
    return owned() && this.#validContext(entry.context) && owned();
  }

  #install(entry: Entry, Constructor: MapManagedControlConstructor | null | undefined): void {
    try {
      if (!this.#current(entry)) { this.#release(entry); return; }
      if (typeof Constructor !== 'function') throw new Error('Map control is unavailable.');
      const control: unknown = new Constructor(entry.options.kind === 'attribution' && entry.options.attributionOrder === 'declared'
        ? this.#declaredAttributionOptions(entry) : entry.options.options);
      if (control === null || (typeof control !== 'object' && typeof control !== 'function')) throw new Error('Map control is unavailable.');
      entry.control = control as MapManagedControl;
      if (!this.#current(entry)) { this.#release(entry); return; }
      if (entry.options.kind === 'globe' || entry.options.kind === 'terrain') {
        if (!entry.context.scene || typeof entry.control.setSceneContext !== 'function' || typeof entry.control.on !== 'function' || typeof entry.control.off !== 'function') throw new Error('Scene control is unavailable');
        entry.control.setSceneContext(entry.context.scene);
        this.#subscribe(entry, 'activate', action => { if (this.#current(entry)) entry.context.onEvent({ kind: 'scene-action', action: action as MapSceneControlActivation }); });
        if (!this.#current(entry)) { this.#release(entry); return; }
      }
      if (entry.options.kind === 'geolocate') {
        if (typeof entry.control.on !== 'function' || typeof entry.control.off !== 'function') throw new Error('Map control events are unavailable.');
        this.#subscribe(entry, 'error', event => {
          if (!this.#current(entry)) return;
          let code: unknown;
          try { if (event !== null && typeof event === 'object') code = (event as { readonly code?: unknown }).code; } catch { /* Native code unavailable. */ }
          if (this.#current(entry)) entry.context.onEvent({ kind: 'geolocate-error', code: mapGeolocationErrorCode(code) });
        });
        if (!this.#current(entry)) { this.#release(entry); return; }
        this.#subscribe(entry, 'outofmaxbounds', () => {
          if (this.#current(entry)) entry.context.onEvent({ kind: 'geolocate-out-of-bounds', code: 'out-of-bounds' });
        });
        if (!this.#current(entry)) { this.#release(entry); return; }
        this.#subscribe(entry, 'geolocate', event => {
          if (!this.#current(entry)) return;
          const position = geolocatedPosition(event);
          if (this.#current(entry)) entry.context.onEvent(Object.freeze({ kind: 'geolocate-success', ...position }));
        });
        if (!this.#current(entry)) { this.#release(entry); return; }
      }
      const onAdd = entry.control.onAdd;
      if (!this.#current(entry)) { this.#release(entry); return; }
      const descriptor = Object.getOwnPropertyDescriptor(entry.control, 'onAdd');
      if (!this.#current(entry)) { this.#release(entry); return; }
      try {
        // Public native lifecycle hook yields the exact owned root; no private peer fields are read.
        if (onAdd) entry.control.onAdd = function (...args: unknown[]): HTMLElement {
          const root = onAdd.apply(this, args); entry.root = root; return root;
        };
        if (!this.#current(entry)) { this.#release(entry); return; }
        entry.attempted = true; entry.adding = true;
        entry.map.addControl(entry.control, entry.options.position);
      } finally {
        try {
          if (onAdd) {
            if (descriptor) Object.defineProperty(entry.control, 'onAdd', descriptor);
            else delete entry.control.onAdd;
          }
        } finally {
          entry.adding = false;
          // Reentrant teardown during addControl cannot assume native installation has finished.
          if (entry.retired) this.#retire(entry);
        }
      }
      if (!this.#current(entry)) { this.#release(entry); return; }
      entry.installed = true;
      if (entry.options.kind === 'attribution') this.applyAttributionSeed();
      if (!this.#current(entry)) this.#release(entry);
    } catch {
      const report = this.#current(entry);
      const generation = this.#generation;
      this.#release(entry);
      if (report && generation === this.#generation && this.#validContext(entry.context) && generation === this.#generation) {
        try { entry.context.onFailure({ kind: entry.options.kind, code: 'control-failed' }); } catch { /* Caller owns feedback. */ }
      }
    }
  }

  /**
   * The native control reads `customAttribution` on every credit update, so a getter hands it one
   * entry with every credit in declared order, composed from the current style each time. When
   * composition is unavailable or fails, the admitted custom credits keep the renderer's order.
   */
  #declaredAttributionOptions(entry: Entry): Record<string, unknown> {
    const options = entry.options.options, admitted = options['customAttribution'];
    const custom = customAttributionList(admitted);
    return Object.defineProperty({ ...options }, 'customAttribution', { enumerable: true, get: (): unknown => {
      const source = entry.context.attribution;
      if (!source) return admitted;
      try { return declaredAttributionMarkup(custom, readMapSourceAttributions(source.map), source.document); } catch { return admitted; }
    } });
  }

  #subscribe(entry: Entry, type: string, callback: (event: unknown) => void): void {
    // Journal before on(): it can register then throw or synchronously reenter teardown.
    entry.subscriptions.push({ type, callback });
    entry.subscribing = true;
    try { entry.control!.on!(type, callback); }
    finally { entry.subscribing = false; if (entry.retired) this.#retire(entry); }
  }

  #release(entry: Entry): void {
    if (this.#entries.get(entry.options.kind) === entry) this.#entries.delete(entry.options.kind);
    this.#retire(entry);
  }

  #retire(entry: Entry): void {
    entry.retired = true;
    if (entry.subscribing) return;
    const subscriptions = entry.subscriptions.splice(0);
    for (const { type, callback } of subscriptions) {
      try { entry.control?.off?.(type, callback); } catch { /* Continue retiring remaining exact subscriptions. */ }
    }
    if (!entry.attempted || entry.adding || entry.removed || !entry.control) return;
    entry.removed = true;
    try { entry.map.removeControl(entry.control); } catch { /* Native partial installation may already be removed. */ }
  }
}

type ControlsSession = Pick<MapServices, 'map' | 'library' | 'styleLoaded' | 'pointer' | 'view'>;

interface MapControlInstallationHost {
  controlLifecycle?: MapControlsLifecycle;
  readonly sceneControlsRequestPending: boolean;
  readonly sceneConfiguration?: { readonly pending: boolean };
  readonly projectionGuard: VetoWriteGuard;
  readonly terrainGuard: VetoWriteGuard;
  readonly pendingControlIssue?: MapControlIssue;
  readonly pendingControlOutlines: readonly NormalizedMapControlOptions[];
  setSceneControlIssue(unavailable: boolean): void;
  setControlIssue(issue: MapControlIssue | undefined): void;
  setControlOutlines(outlines: readonly NormalizedMapControlOptions[]): void;
  configurationMessage(issue: MapControlIssue): string;
}

export function syncInstalledControls(
  owner: MapControlInstallationHost,
  session: ControlsSession,
  host: MapHost,
  peer: MapControlLifecyclePeer,
  wanted: ReadonlyMap<MapOwnedControlKind, NormalizedMapControlOptions>,
  requested: readonly NormalizedMapControlOptions[],
  defaultAttribution: boolean,
  current: () => boolean,
  failReady: () => void,
): Promise<void> {
  if (!current()) return Promise.resolve();
  const { view, pointer } = session;
  const lifecycle = owner.controlLifecycle ??= new MapControlsLifecycle(kind => loadMapControl(kind, host.engine, session.library));
  const synchronized = lifecycle.sync(peer, wanted, {
    isCurrent: current,
    attribution: { map: session.map!, document: host.ownerDocument },
    scene: {
      isCurrent: current,
      state: kind => ({
        ready: session.styleLoaded && !view.failure,
        busy: !session.styleLoaded || owner.sceneControlsRequestPending || owner.sceneConfiguration?.pending === true,
        label: view.localize(kind === 'globe' ? 'mapGlobe' : 'mapTerrain'),
      }),
      unavailable: (kind, unavailable) => { if (current() && kind === 'terrain') owner.setSceneControlIssue(unavailable); },
    },
    onEvent: event => {
      if (!current()) return;
      if (event.kind === 'scene-action') {
        if (event.action.kind === 'globe') {
          const projection = event.action.pressed === true ? 'mercator' : 'globe';
          const detail = Object.freeze({ projection, source: 'control' } satisfies LyraMapProjectionChangeDetail);
          requestThenCommit({
            guard: owner.projectionGuard, requestDetail: detail,
            emitRequest: (proposal, init: { cancelable: true }) => view.emit('lr-map-projection-change-request', proposal, init),
            commit: () => {
              if (!current() || pointer.blocked()) return;
              host.projection = projection;
              view.emit('lr-map-projection-change', detail);
            },
          });
        } else {
          const terrain = event.action.pressed === true ? null : event.action.terrain;
          if (terrain === undefined) return;
          const detail = Object.freeze({ terrain, source: 'control' } satisfies LyraMapTerrainChangeDetail);
          requestThenCommit({
            guard: owner.terrainGuard, requestDetail: detail,
            emitRequest: (proposal, init: { cancelable: true }) => view.emit('lr-map-terrain-change-request', proposal, init),
            commit: () => {
              if (!current() || pointer.blocked()) return;
              host.terrain = terrain;
              view.emit('lr-map-terrain-change', detail);
            },
          });
        }
        return;
      }
      if (event.kind === 'geolocate-success') {
        if (owner.pendingControlIssue !== 'mapControlUnavailable') owner.setControlIssue(undefined);
        if (event.lngLat && event.accuracy !== undefined) {
          view.emit('lr-map-geolocate', { lngLat: event.lngLat, accuracy: event.accuracy } satisfies LyraMapGeolocateDetail);
        }
        return;
      }
      const issue: MapControlIssue = event.kind === 'geolocate-out-of-bounds' ? 'mapGeolocateOutOfBounds'
        : event.code === 'permission-denied' ? 'mapGeolocatePermissionDenied'
        : event.code === 'position-unavailable' ? 'mapGeolocatePositionUnavailable'
        : event.code === 'timeout' ? 'mapGeolocateTimeout' : 'mapGeolocateError';
      owner.setControlIssue(issue);
      view.announcements.announceAssertive(owner.configurationMessage(issue));
      if (event.kind === 'geolocate-out-of-bounds') view.emit('lr-map-geolocate-out-of-bounds', { code: event.code });
      else view.emit('lr-map-geolocate-error', { code: event.code });
    },
    onFailure: failure => {
      if (!current()) return;
      failReady();
      owner.setControlOutlines(owner.pendingControlOutlines.filter(outline => outline.kind !== failure.kind));
      if (defaultAttribution && failure.kind === 'attribution') return;
      owner.setControlIssue('mapControlUnavailable');
      view.announcements.announceAssertive(view.localize('mapControlUnavailable'));
    },
  });
  if (current()) {
    const pending = lifecycle.pendingKinds();
    owner.setControlOutlines(requested.filter(outline => pending.has(outline.kind)));
  }
  return synchronized;
}
