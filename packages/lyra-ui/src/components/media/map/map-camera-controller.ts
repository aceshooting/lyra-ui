import type { MapCanvasAllocationController, MapCanvasAllocation } from './map-canvas-target.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';

type CanvasTargetModule = typeof import('./map-canvas-target.js');
let canvasTargetModule: CanvasTargetModule | undefined;
let canvasTargetPromise: Promise<CanvasTargetModule | undefined> | undefined;
import type { PropertyValues } from 'lit';
import type { Feature } from 'geojson';
import {
  getOwnDataDescriptor,
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
} from '../../../internal/data-descriptors.js';
import { DEV_DIAGNOSTICS, devWarnOnce } from '../../../internal/dev-mode-attribute-warning.js';
import { finiteRange } from '../../../internal/numbers.js';
import { prefersReducedMotion } from '../../../internal/motion.js';
import type { MapLibreMapCapability } from './map-loader.js';
import { mapCoordinates, mapOwnValue, ownerWindow } from './map-readers.js';
import type { MapHashOwner } from './map-hash-owner.js';
import { MAP_HASH_UNNAMED } from './map-hash-option.js';
import { loadMapHashRuntime } from './map-feature-loader.js';
import { loadedLayerEngine } from './map-layer-inputs.js';
import {
  emptyExtent,
  extendExtent,
  extentToBounds,
  normalizeCameraOptions,
  type LyraMapCameraOptions,
  type MapCameraTarget,
} from './map-camera.js';
import {
  isFiniteCoordinate,
  ownLeadingPair,
  ownPair,
  ownBox,
  normalizeFitBounds,
  normalizeFitPadding,
  wrapLongitude,
  type MapCamera,
  readPeerCamera,
} from './map-fit.js';
import type {
  LyraMapBounds,
  LyraMapPadding,
  LyraMapFitBoundsOptions,
  LyraMapViewChangeSource,
  LyraMapPoint,
  LyraMapVisibleBoundsOptions,
} from './map-types.js';
import { DEFAULT_ZOOM_LIMITS, type MapHashIssue } from './map-view-state.js';
import type { MapHost, MapServices } from './map-session-context.js';

/** A validated `fitBounds()` request, ready for the peer. */
interface MapFitRequest {
  readonly bounds: LyraMapBounds;
  readonly padding: Readonly<Required<LyraMapPadding>>;
  readonly maxZoom: number | undefined;
  readonly animate: boolean;
}

/** A fit requested before the map existed, with the declarative camera it was requested against. */
interface PendingMapFit {
  readonly fit: MapFitRequest;
  readonly center: unknown;
  readonly zoom: unknown;
}

/** Event-data key the peer merges into the movement events of this component's own fits. */
export const FIT_EVENT_KEY = 'lyraMapFit';

/** The same for this component's own camera commands (`flyTo()`, `easeTo()`, `jumpTo()`). */
export const COMMAND_EVENT_KEY = 'lyraMapCommand';

export const ZERO_CAMERA_PADDING: Readonly<Required<LyraMapPadding>> = Object.freeze({
  top: 0,
  right: 0,
  bottom: 0,
  left: 0,
});

/** The ceiling `fitToData()` applies unless told otherwise, so a single marker does not zoom to the
 *  street. */
const FIT_TO_DATA_MAX_ZOOM = 16;

export const DEFAULT_MAP_CENTER = Object.freeze([0, 0] as const);

type MapCommandKind = 'flyTo' | 'easeTo' | 'jumpTo';

/** A camera command requested before the map existed, with the declarative camera it was
 *  requested against. */
interface PendingMapCommand {
  readonly kind: MapCommandKind;
  readonly target: MapCameraTarget;
  readonly center: unknown;
  readonly zoom: unknown;
}

/** Copies a `center` value for a later by-value comparison, detaching it from the host's array. */
export function snapshotCenter(center: unknown): unknown {
  return Array.isArray(center) ? [center[0], center[1]] : center;
}

/** Compares two `center` values by coordinates rather than identity: a framework that rebuilds an
 *  equal array on every render is not assigning a new camera. */
export function sameCenterValue(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b)) return Object.is(a[0], b[0]) && Object.is(a[1], b[1]);
  return Object.is(a, b);
}

/** A coordinate number: a number, or a numeric string as an attribute's JSON may carry; never a
 *  coerced `null`, boolean, symbol or object. */
function coordinateNumber(value: unknown): number {
  if (typeof value === 'number') return value;
  return typeof value === 'string' && value.trim() !== '' ? Number(value) : Number.NaN;
}

declare module './map-session-context.js' {
  interface MapServices { readonly camera: MapCameraController; }
}

type Session = Pick<MapServices, 'connection' | 'map' | 'pendingLoads' | 'styleGeneration' | 'styleLoaded'
  | 'anchors' | 'controls' | 'drawing' | 'engine' | 'layers' | 'lease' | 'updating' | 'model'
  | 'pointer' | 'readiness' | 'scene' | 'trackFeatureLoad' | 'trackUiLoad' | 'view'>;

export class MapCameraController {
  constructor(private readonly session: Session, private readonly host: MapHost) {}

  /** The last value the host assigned to `center`, copied, so a later equal assignment is a no-op
   *  however far the camera has since travelled. */
  assignedCenter: unknown;
  hasAssignedCenter = false;
  _center: readonly [number, number] = DEFAULT_MAP_CENTER;
  canvasAllocationController?: MapCanvasAllocationController;
  #canvasAllocation?: MapCanvasAllocation;
  #canvasPaddingUsable = true;

  syncCanvasAllocation(): void {
    const { host, session } = this;
    if (!host.isConnected) return;
    if (canvasTargetModule || host.canvasTarget === undefined) session.view.lazyParts.forget('canvas-target');
    if (!this.canvasAllocationController && host.canvasTarget === undefined) return;
    if (!this.canvasAllocationController && !canvasTargetModule) {
      if (!canvasTargetPromise) {
        canvasTargetPromise = import('./map-canvas-target.js').then(
          mod => { canvasTargetModule = mod; return mod; },
          () => { canvasTargetPromise = undefined; return undefined; },
        );
      }
      const connection = session.connection;
      session.trackUiLoad(session.view.lazyPart('canvas-target', canvasTargetPromise, () => host.canvasTarget !== undefined).then(mod => {
        if (mod && host.isConnected && session.connection === connection) this.syncCanvasAllocation();
      }));
      return;
    }
    this.canvasAllocationController ??= new canvasTargetModule!.MapCanvasAllocationController({
      element: host,
      base: () => host.shadowRoot?.querySelector<HTMLElement>('[part="base"]') ?? undefined,
      target: () => host.canvasTarget,
      changed: allocation => {
        this.#canvasAllocation = allocation;
        const map = session.map, generation = session.connection, document = host.ownerDocument;
        const current = (): boolean => host.isConnected && session.map === map &&
          session.connection === generation && host.ownerDocument === document;
        if (map && current()) {
          this.writeCamera(() => { try { map.resize(); } catch { /* A retiring engine cannot retain allocation work. */ } });
          if (!current()) return;
          this.applyPadding();
          if (!current()) return;
          session.drawing.controller?.scheduleHandles();
          session.scene.renderer?.refreshAllocation();
          session.anchors.scheduleSync();
        }
      },
    });
    this.canvasAllocationController.refresh();
  }

  releaseCanvasAllocation(): void {
    this.canvasAllocationController?.dispose(); this.canvasAllocationController = undefined;
    this.#canvasAllocation = undefined; this.#canvasPaddingUsable = true;
  }

  /** The padding currently applied to the engine. */
  appliedPadding: Readonly<Required<LyraMapPadding>> = ZERO_CAMERA_PADDING;

  /** A camera command requested before the map existed; applied once, right after construction,
   *  unless `center` or `zoom` has meanwhile been given a different value. */
  pendingCommand?: PendingMapCommand;
  /** Identifies this element's own camera commands when their `moveend` arrives from the peer. */
  readonly commandToken = Object.freeze({});
  /** Set while the settled camera is being written into `center`/`zoom`: that write is the
   *  engine's own state, which the update it schedules does not push back. */
  reflecting = false;
  /** Invalidates a deferred limit clamp when a newer authored zoom or limit update wins. */
  zoomLimitRevision = 0;
  /** Whether a `center`/`zoom` write is waiting for the update that pushes it to the peer. */
  updatePending = false;
  /** Camera work waiting for that update, so it applies after the assigned camera, not before. */
  deferredWork: Array<() => void> = [];
  /** Retires deferred camera work on a genuine disconnect. */
  deferredEpoch = 0;
  /** Counts authored (not reflected) `center`/`zoom` changes, so newer intent supersedes deferred work. */
  authoredRevision = 0;
  /** The animation frame a `lr-map-move` report is waiting for. */
  readonly #moveFrame = new OwnedFrame(this.host);

  /** A fit requested before the map existed; applied once, right after construction, unless
   *  `center` or `zoom` has meanwhile been given a different value. */
  pendingFit?: PendingMapFit;
  /** Identifies this element's own fits when their `moveend` arrives from the peer. */
  readonly fitToken = Object.freeze({});
  /** The camera just read back from the peer into `center`/`zoom`. The update that write schedules
   *  consumes it, so that update does not push the same camera straight back. */
  reflected?: { readonly center: readonly [number, number]; readonly zoom: number };
  /** Set between the peer's `boxzoomend` and the `moveend` of the animation that follows it. The
   *  peer animates a box zoom with no event data, so this is the only thing that marks that
   *  `moveend` as the user's. */
  boxZoomSettling = false;
  /** Set while `updated()` moves the peer's camera itself (`center`/`zoom`, a `maxBounds` revert).
   *  Such a move can stop a fit that is still animating, which makes the peer settle that fit
   *  early; the settle must not be written back over the value being applied. */
  writing = false;

  /** The option the URL owner receives: `hash` itself, or the internal unnamed-form selector. */
  get hashOption(): unknown {
    if (this.host.hashFormat !== 'unnamed' || !this.hashRequested()) return this.host.hash;
    // An empty string is never a valid field name, so a named key under `'unnamed'` is invalid.
    return this.host.hash === true ? MAP_HASH_UNNAMED : '';
  }
  hashOwner?: MapHashOwner;
  #hashRuntimePending = false;
  hashRuntimeFailed = false;
  applyingHash = false;

  #pendingHashIssue?: MapHashIssue;

  /** Whether `hash` asks for URL ownership; only these values need the ownership runtime. */
  hashRequested(): boolean {
    return this.host.hash !== false && this.host.hash !== undefined && this.host.hash !== null;
  }

  /** The URL owner once its runtime has loaded; a requested hash starts loading it once. */
  private hashRuntime(): MapHashOwner | undefined {
    if (this.hashOwner || !this.hashRequested() || this.hashRuntimeFailed) return this.hashOwner;
    const runtime = loadMapHashRuntime.loaded;
    if (runtime) return this.hashOwner = new runtime.MapHashOwner();
    if (!this.#hashRuntimePending) {
      this.#hashRuntimePending = true;
      const done = (): void => {
        this.#hashRuntimePending = false;
        if (!this.host.isConnected) return;
        this.syncHash(); this.applyHash(); this.session.engine.tryConstructMap();
      };
      this.session.trackFeatureLoad(this.session.pendingLoads.observeSettled(
        loadMapHashRuntime(),
        done,
        () => { this.hashRuntimeFailed = true; done(); },
        () => { this.#hashRuntimePending = false; },
      ));
    }
    return undefined;
  }

  syncHash(): void {
    const { view } = this.session;
    if (!this.host.isConnected) return;
    const owner = this.hashRuntime();
    const status = owner ? owner.configure(this.host.ownerDocument.defaultView, this.hashOption, () => this.applyHash()) : undefined;
    const issue = status === 'conflict' ? 'mapHashConflict' : status === 'invalid' ? 'mapHashInvalid'
      : !owner && this.hashRuntimeFailed && this.hashRequested() ? 'mapControlUnavailable' : undefined;
    this.#pendingHashIssue = issue;
    view.scheduleAfterUpdate(() => {
      const latest = this.#pendingHashIssue;
      if (latest !== view.hashIssue) {
        view.hashIssue = latest;
        if (latest) view.announcements.announceAssertive(this.session.controls.configurationMessage(latest));
      }
    }, 'map-hash-feedback');
  }

  applyHash(): void {
    if (!this.hashOwner) return;
    loadMapHashRuntime.loaded?.applyMapHash(this, this.session, this.host);
  }

  writeHash(map: MapLibreMapCapability): void {
    if (!this.hashOwner) return;
    loadMapHashRuntime.loaded?.writeMapHash(this, this.session, this.host, map);
  }

  /** Normalized `maxBounds`, or `null` when unset or unusable. Rejects rather than clamps a
   *  malformed box: a silently corrected constraint is harder to debug than none at all. */
  private get safeMaxBounds(): LyraMapBounds | null {
    const box = ownBox(this.host.maxBounds);
    if (!box) return null;
    const values = box.map(coordinateNumber);
    if (!values.every((value) => Number.isFinite(value))) return null;
    const [w, s, e, n] = values as [number, number, number, number];
    if (w >= e || s >= n) return null;
    if (w < -180 || e > 180 || s < -90 || n > 90) return null;
    return [
      [w, s],
      [e, n],
    ];
  }

  /** At fractional zooms below 1 in wide containers, MapLibre can throw from setMaxBounds or leave a
   * nonnumeric zoom. The damaged transform can also throw during camera reads. Guard the entire
   * operation and restore the unconstrained camera on either failure. */
  applyMaxBounds(): void {
    const map = this.session.map;
    if (!map || typeof map.setMaxBounds !== 'function') return;
    const bounds = this.safeMaxBounds;
    let zoomBefore: number | undefined;
    let centerBefore: { lng: number; lat: number } | undefined;
    try {
      zoomBefore = map.getZoom();
      centerBefore = map.getCenter();
      if (this.#constrainTo(map, bounds)) return;
      if (
        bounds !== null && typeof zoomBefore === 'number' && Number.isFinite(zoomBefore) && zoomBefore < 1 &&
        this.#constrainFromWholeZoom(map, bounds, zoomBefore, centerBefore)
      ) return;
    } catch {
      // Fall through to the shared revert below. Clearing `maxBounds` is what un-wedges the
      // peer's transform, so it must happen even though the call that wedged it threw.
    }
    try {
      map.setMaxBounds(null);
    } catch {
      // Nothing further to try: the revert is best-effort by construction.
    }
    // A damaged transform can throw from the restore too, or have reported a non-finite camera;
    // the revert is best-effort and must never escape the update that applied the constraint.
    const restoreCenter = mapCoordinates(centerBefore);
    try { if (typeof zoomBefore === 'number' && Number.isFinite(zoomBefore)) map.setZoom(zoomBefore); } catch { /* best-effort */ }
    try { if (restoreCenter) map.setCenter([restoreCenter[0], restoreCenter[1]]); } catch { /* best-effort */ }
    if (DEV_DIAGNOSTICS) devWarnOnce(
      'lyra-map-max-bounds-rejected',
      '<lr-map>: maxBounds left maplibre-gl without a usable camera, so it was dropped and the '
        + 'camera restored. This is a peer limitation, not a bad value -- it shows up at sub-1 '
        + 'fractional zooms in wide containers. Raise the zoom, narrow the box, or leave maxBounds '
        + 'unset.'
    );
  }

  /** Applies the constraint and reports whether the camera survived it. Never throws. */
  #constrainTo(map: MapLibreMapCapability, bounds: LyraMapBounds | null): boolean {
    try {
      map.setMaxBounds?.(bounds);
      return bounds === null || Number.isFinite(map.getZoom());
    } catch {
      return false;
    }
  }

  /**
   * Forwards `minZoom`/`maxZoom` to a live engine. The order keeps the engine's own `min <= max`
   * invariant at every step. A camera the new limits move is written back into `zoom`, without a
   * view-change report: the host assigned the limits, so the clamp is its own intent.
   */
  applyZoomLimits(): void {
    const { host, session } = this;
    const { view } = session;
    const map = session.map;
    if (!map || typeof map.setMinZoom !== 'function' || typeof map.setMaxZoom !== 'function') return;
    const revision = ++this.zoomLimitRevision;
    const authoredZoom = host.zoom, minZoom = host.minZoom, maxZoom = host.maxZoom;
    const connection = session.connection, generation = session.styleGeneration, style = view.activeMapStyle;
    const [min, max] = view.zoomLimits;
    const current = (): boolean => host.isConnected && session.map === map && this.zoomLimitRevision === revision &&
      session.connection === connection && session.styleGeneration === generation && view.activeMapStyle === style &&
      Object.is(host.zoom, authoredZoom) && Object.is(host.minZoom, minZoom) && Object.is(host.maxZoom, maxZoom);
    this.writeCamera(() => {
      try {
        const currentMax = map.getMaxZoom?.();
        if (typeof currentMax === 'number' && min > currentMax) { map.setMaxZoom!(max); map.setMinZoom!(min); }
        else { map.setMinZoom!(min); map.setMaxZoom!(max); }
      } catch { /* A peer that rejects the limits keeps its previous ones. */ }
    });
    if (!current() || (host.zoom >= min && host.zoom <= max)) return;
    // Native constraints apply immediately; reactive normalization waits until Lit has finished.
    view.scheduleAfterUpdate(() => {
      if (!current()) return;
      const shown = readPeerCamera(map);
      if (!current() || !shown || host.zoom === shown.zoom) return;
      this.reflected = { center: shown.center, zoom: shown.zoom };
      this.reflecting = true;
      try { host.zoom = shown.zoom; } finally { this.reflecting = false; }
    }, `map-zoom-limits-${revision}`);
  }

  /** Retries a rejected constraint from zoom 1, then restores the zoom and centre that were shown. */
  #constrainFromWholeZoom(
    map: MapLibreMapCapability,
    bounds: LyraMapBounds,
    zoom: number,
    center: { lng: number; lat: number },
  ): boolean {
    try {
      map.setMaxBounds?.(null);
      map.setZoom(1);
      if (!this.#constrainTo(map, bounds)) return false;
      map.setZoom(zoom);
      map.setCenter([center.lng, center.lat]);
      return Number.isFinite(map.getZoom());
    } catch {
      return false;
    }
  }

  /** Longitude/latitude normalized before reaching MapLibre's constructor or live setter. */
  get safeCenter(): [number, number] {
    const center = ownPair(this.host.center);
    return [
      finiteRange(coordinateNumber(center?.[0]), 0, -180, 180),
      finiteRange(coordinateNumber(center?.[1]), 0, -90, 90),
    ];
  }

  fitBounds(bounds: LyraMapBounds, options: LyraMapFitBoundsOptions = {}): boolean {
    const box = normalizeFitBounds(bounds);
    if (!box) {
      if (DEV_DIAGNOSTICS) devWarnOnce(
        'lyra-map-fit-bounds-rejected',
        `<${this.host.localName}>: fitBounds() ignored a box that is not [[west, south], [east, north]] `
          + 'with finite coordinates, latitudes in [-90, 90], south <= north, and longitudes in '
          + '[-180, 180] (east may run past 180, up to one full turn east of west, for a box '
          + 'crossing the antimeridian).',
      );
      return false;
    }
    // Options are read as own data properties, so a getter or proxy trap never runs here.
    const maxZoom = mapOwnValue(options, 'maxZoom');
    const fit: MapFitRequest = Object.freeze({
      bounds: box,
      padding: normalizeFitPadding(mapOwnValue(options, 'padding')),
      maxZoom: isFiniteCoordinate(maxZoom) ? finiteRange(maxZoom, 24, 0, 24) : undefined,
      animate: mapOwnValue(options, 'animate') !== false,
    });
    if (this.session.map && !this.host.isConnected) return false;
    if (!this.session.lease.interrupt('external', true)) return false;
    this.clusterZoomToken += 1;
    return this.#runInOrder(() => this.#executeFit(fit));
  }

  #executeFit(fit: MapFitRequest): boolean {
    const map = this.session.map;
    // A removed element's engine is about to be torn down; it takes no new camera work.
    if (map && !this.host.isConnected) return false;
    if (!map) {
      this.pendingCommand = undefined;
      this.pendingFit = Object.freeze({ fit, center: snapshotCenter(this.host.center), zoom: this.host.zoom });
      return true;
    }
    // A live fit is newer than anything still queued from before construction.
    this.pendingFit = undefined;
    this.pendingCommand = undefined;
    return this.#applyFit(map, fit, fit.animate && !prefersReducedMotion(this.host));
  }

  /** The queue that is running now. */
  #running?: Array<() => void>;

  /** Whether an accepted command has not started yet. */
  get commandsWaiting(): boolean {
    return this.deferredWork.length > 0 || !!this.#running?.length;
  }

  /** Runs a command after all older ones. It waits until pending center and zoom assignments reach the
   * peer, or they would undo the newer command. Returns the result of the command, true while it waits. */
  #runInOrder(run: () => boolean): boolean {
    let result = true;
    // A disconnect retires the queue, and a `center`/`zoom` assigned after the call is the newer
    // intent, exactly as for a command queued before construction.
    const epoch = this.deferredEpoch, revision = this.authoredRevision;
    const task = (): void => {
      if (epoch === this.deferredEpoch && revision === this.authoredRevision) result = run();
    };
    if (!this.updatePending) {
      // A listener of an older command called this one: the commands queued before it go first, also
      // those that waited for an update which the listener has completed itself.
      if (this.#running) {
        // A new array: the drain of the old one must not find commands that wait for a later update.
        const waiting = this.deferredWork;
        this.deferredWork = [];
        this.#running.push(...waiting, task);
        return true;
      }
      if (this.deferredWork.length === 0) return run();
      // The assignments have reached the peer, but the queue still waits, for example for optional code
      // of the same update. It runs now, so an older command cannot land on top of this one.
      if (!this.session.updating) {
        this.deferredWork.push(task);
        this.#runDeferred(this.deferredWork);
        return result;
      }
    }
    this.deferredWork.push(task);
    if (this.deferredWork.length === 1) {
      const batch = this.deferredWork;
      // A rejected update still drains, so the queue (and `cameraSessionReady()`) never wedges.
      const drain = (): void => { this.#runDeferred(batch); };
      void this.host.updateComplete.then(drain, drain);
    }
    return true;
  }

  #runDeferred(batch: Array<() => void>): void {
    if (this.deferredWork !== batch) return;
    this.deferredWork = [];
    this.#running = batch;
    try {
      while (batch.length) batch.shift()!();
    } finally {
      this.#running = undefined;
    }
  }

  runCommand(kind: MapCommandKind, options: LyraMapCameraOptions): boolean {
    const target = normalizeCameraOptions(options, this.session.view.zoomLimits);
    if (!target) {
      if (DEV_DIAGNOSTICS) devWarnOnce(
        'lyra-map-camera-command-rejected',
        `<${this.host.localName}>: ${kind}() ignored options with no usable center, zoom, bearing or `
          + 'pitch (center is [longitude, latitude]; every number must be finite).',
      );
      return false;
    }
    if (this.session.map && !this.host.isConnected) return false;
    if (!this.session.lease.interrupt('external', true)) return false;
    this.clusterZoomToken += 1;
    return this.#runInOrder(() => this.#executeCommand(kind, target));
  }

  #executeCommand(kind: MapCommandKind, target: MapCameraTarget): boolean {
    const map = this.session.map;
    if (map && !this.host.isConnected) return false;
    // A command is newer than a fit or command still queued from before construction.
    this.pendingFit = undefined;
    this.pendingCommand = undefined;
    if (!map) {
      this.pendingCommand = Object.freeze({
        kind,
        target,
        center: snapshotCenter(this.host.center),
        zoom: this.host.zoom,
      });
      return true;
    }
    return this.applyCommand(map, kind, target, kind !== 'jumpTo' && !prefersReducedMotion(this.host));
  }

  applyCommand(
    map: MapLibreMapCapability,
    kind: MapCommandKind,
    target: MapCameraTarget,
    animate: boolean,
  ): boolean {
    const method = animate ? kind : 'jumpTo';
    const command = map[method];
    if (typeof command !== 'function') return false;
    const { duration, ...camera } = target;
    this.session.readiness.invalidate();
    try {
      command.call(
        map,
        { ...camera, ...(animate && duration !== undefined ? { duration } : {}) },
        { [COMMAND_EVENT_KEY]: this.commandToken },
      );
    } catch {
      return false;
    }
    return true;
  }

  applyPendingCommand(): void {
    const map = this.session.map;
    const pending = this.pendingCommand;
    if (!map || !pending) return;
    this.pendingCommand = undefined;
    // A camera assigned a different value after the call is the newer intent.
    if (!sameCenterValue(this.host.center, pending.center) || !Object.is(this.host.zoom, pending.zoom)) return;
    this.applyCommand(map, pending.kind, pending.target, false);
  }

  fitToData(options: LyraMapFitBoundsOptions = {}): boolean {
    const { model } = this.session;
    const extent = emptyExtent();
    for (const marker of model.canonicalMarkers) extendExtent(extent, wrapLongitude(marker.lngLat[0]), marker.lngLat[1]);
    const extendGeoJson = loadedLayerEngine()?.extendExtentWithGeoJson;
    if (extendGeoJson) {
      for (const layer of model.canonicalDataLayers) extendGeoJson(extent, layer.geojson);
      const choropleth = model.canonicalChoropleth;
      if (choropleth) extendGeoJson(extent, choropleth.geojson);
    }
    const bounds = extentToBounds(extent);
    if (!bounds) return false;
    // Read as own data properties, like `fitBounds()`; an explicit `undefined` still lifts the ceiling.
    const maxZoom = getOwnDataDescriptor(options ?? {}, 'maxZoom');
    return this.host.fitBounds(bounds, {
      padding: mapOwnValue(options, 'padding') as LyraMapFitBoundsOptions['padding'],
      animate: mapOwnValue(options, 'animate') as boolean | undefined,
      maxZoom: maxZoom === MISSING_OWN_DATA_DESCRIPTOR || maxZoom === UNSAFE_OWN_DATA_DESCRIPTOR
        ? FIT_TO_DATA_MAX_ZOOM : maxZoom.value as number | undefined,
    });
  }

  project(lngLat: readonly [number, number]): LyraMapPoint | undefined {
    const map = this.host.isConnected ? this.session.map : undefined;
    if (!map || typeof map.project !== 'function') return undefined;
    const position = ownLeadingPair(lngLat);
    if (!position || !isFiniteCoordinate(position[0]) || !isFiniteCoordinate(position[1])) return undefined;
    try {
      const { x, y } = map.project([position[0], position[1]]);
      return isFiniteCoordinate(x) && isFiniteCoordinate(y) ? Object.freeze([x, y] as const) : undefined;
    } catch {
      return undefined;
    }
  }

  unproject(point: LyraMapPoint): readonly [number, number] | undefined {
    const map = this.host.isConnected ? this.session.map : undefined;
    if (!map || typeof map.unproject !== 'function') return undefined;
    const position = ownLeadingPair(point);
    if (!position || !isFiniteCoordinate(position[0]) || !isFiniteCoordinate(position[1])) return undefined;
    try {
      const { lng, lat } = map.unproject([position[0], position[1]]);
      return isFiniteCoordinate(lng) && isFiniteCoordinate(lat)
        ? Object.freeze([wrapLongitude(lng), finiteRange(lat, 0, -90, 90)] as const)
        : undefined;
    } catch {
      return undefined;
    }
  }

  /**
   * Eases the camera into a clicked cluster when its entry opted in with `cluster.zoomOnClick`.
   * The expansion zoom comes from the cluster's own source; a peer without that capability, a
   * cluster that has vanished, or a click that a newer one superseded leaves the camera alone.
   */
  zoomIntoCluster(publicSourceId: string, hit: Feature | undefined): void {
    loadedLayerEngine()?.zoomIntoCluster(this, this.session, this.host, publicSourceId, hit);
  }

  /** Supersedes an earlier cluster zoom still waiting for its expansion zoom. */
  clusterZoomToken = 0;

  /** Pushes `cameraPadding` into the engine when it differs from what the engine already has. */
  applyPadding(): void {
    const map = this.session.map;
    if (!map || typeof map.setPadding !== 'function') return;
    const authored = normalizeFitPadding(this.host.cameraPadding);
    const allocation = this.#canvasAllocation;
    this.#canvasPaddingUsable = !allocation || authored.left + authored.right < allocation.width - allocation.padding.left - allocation.padding.right &&
      authored.top + authored.bottom < allocation.height - allocation.padding.top - allocation.padding.bottom;
    // A collapsed authored region is unreadable/unfittable; keep valid automatic native padding
    // until the author supplies a usable region again, without forwarding an invalid box.
    const extra = this.#canvasPaddingUsable ? authored : ZERO_CAMERA_PADDING;
    const next = allocation ? { top: allocation.padding.top + extra.top, right: allocation.padding.right + extra.right,
      bottom: allocation.padding.bottom + extra.bottom, left: allocation.padding.left + extra.left } : authored;
    const current = this.appliedPadding;
    if (
      next.top === current.top && next.right === current.right &&
      next.bottom === current.bottom && next.left === current.left
    ) return;
    this.appliedPadding = next;
    this.writeCamera(() => {
      try {
        map.setPadding?.({ ...next });
      } catch {
        // A peer that rejects padding keeps its previous one; record that, so visible bounds,
        // fits and the next retry all compare against what the engine actually has.
        if (this.session.map === map && this.appliedPadding === next) this.appliedPadding = current;
      }
    });
  }

  /** The visible box inside the applied `cameraPadding`, or `undefined` when it cannot be read. */
  readVisibleBounds(map: MapLibreMapCapability, padded = true): LyraMapBounds | undefined {
    const generation = this.session.connection, document = this.host.ownerDocument;
    const current = (): boolean => this.host.isConnected && this.session.map === map &&
      this.session.connection === generation && this.host.ownerDocument === document;
    this.syncCanvasAllocation();
    if (!current() || padded && this.#canvasAllocation && !this.#canvasPaddingUsable) return undefined;
    try {
      const { top, right, bottom, left } = padded ? this.appliedPadding : ZERO_CAMERA_PADDING;
      let west: number;
      let south: number;
      let east: number;
      let north: number;
      const unproject = (top || right || bottom || left) && typeof map.unproject === 'function' ? map.unproject.bind(map) : undefined;
      const container = unproject ? this.session.view.containerEl : undefined;
      const width = container?.clientWidth ?? 0;
      const height = container?.clientHeight ?? 0;
      if (unproject && width - right > left && height - bottom > top) {
        const corners = [
          [left, top], [width - right, top], [width - right, height - bottom], [left, height - bottom],
        ] as const;
        west = south = Infinity;
        east = north = -Infinity;
        for (const [x, y] of corners) {
          const { lng, lat } = unproject([x, y]);
          if (!current()) return undefined;
          west = Math.min(west, lng);
          east = Math.max(east, lng);
          south = Math.min(south, lat);
          north = Math.max(north, lat);
        }
      } else {
        const box = map.getBounds?.();
        if (!box || !current()) return undefined;
        west = box.getWest(); if (!current()) return undefined;
        south = box.getSouth(); if (!current()) return undefined;
        east = box.getEast(); if (!current()) return undefined;
        north = box.getNorth(); if (!current()) return undefined;
      }
      if (![west, south, east, north].every(isFiniteCoordinate)) return undefined;
      // `west` into [-180, 180], keeping the span, so `fitBounds()` takes the box back.
      const span = east - west;
      if (span >= 360) {
        west = -180;
        east = 180;
      } else {
        west = wrapLongitude(west);
        east = west + span;
      }
      return Object.freeze([
        Object.freeze([west, finiteRange(south, 0, -90, 90)] as const),
        Object.freeze([east, finiteRange(north, 0, -90, 90)] as const),
      ] as const);
    } catch {
      return undefined;
    }
  }

  /** Queues a `lr-map-move` for the next animation frame, unless one is already queued. */
  scheduleMoveReport(map: MapLibreMapCapability): void {
    if (this.#moveFrame.pending) return;
    const view = ownerWindow(this.host);
    if (!view || typeof view.requestAnimationFrame !== 'function') {
      this.#reportMove(map);
      return;
    }
    this.#moveFrame.schedule(() => {
      this.#reportMove(map);
    });
  }

  /** Reports a queued move now: the camera has stopped, and its last position must not wait. */
  flushMoveReport(map: MapLibreMapCapability): void {
    if (!this.#moveFrame.pending) return;
    this.cancelMoveReport();
    this.#reportMove(map);
  }

  cancelMoveReport(): void {
    if (!this.#moveFrame.pending) return;
    this.#moveFrame.cancel();
  }

  #reportMove(map: MapLibreMapCapability): void {
    const session = this.session;
    const generation = session.connection, document = this.host.ownerDocument;
    const current = (): boolean => this.host.isConnected && session.map === map &&
      session.connection === generation && this.host.ownerDocument === document;
    if (!current()) return;
    session.anchors.sync();
    if (!current()) return;
    const camera = readPeerCamera(map);
    if (!current() || !camera) return;
    const bounds = this.readVisibleBounds(map);
    if (!current()) return;
    session.view.emit('lr-map-move', bounds ? { ...camera, bounds } : { ...camera });
  }

  #applyFit(map: MapLibreMapCapability, fit: MapFitRequest, animate: boolean): boolean {
    const session = this.session;
    const { view } = session;
    const generation = session.connection, document = this.host.ownerDocument;
    this.syncCanvasAllocation();
    if (!this.host.isConnected || session.map !== map || session.connection !== generation || this.host.ownerDocument !== document) return false;
    const allocation = this.#canvasAllocation, padding = this.appliedPadding;
    if (allocation && (!this.#canvasPaddingUsable ||
      padding.left + padding.right + fit.padding.left + fit.padding.right >= allocation.width ||
      padding.top + padding.bottom + fit.padding.top + fit.padding.bottom >= allocation.height)) return false;
    if (typeof map.fitBounds !== 'function') return false;
    const [[west, south], [east, north]] = fit.bounds;
    // Limits apply when the fit runs: a queued fit honours limits assigned after it was requested.
    const [minZoom, maxZoom] = view.zoomLimits;
    const fitMaxZoom = fit.maxZoom !== undefined ? finiteRange(fit.maxZoom, maxZoom, minZoom, maxZoom)
      : view.zoomLimitsRequested ? maxZoom : undefined;
    session.readiness.invalidate();
    try {
      map.fitBounds(
        [
          [west, south],
          [east, north],
        ],
        {
          padding: { ...fit.padding },
          ...(fitMaxZoom === undefined ? {} : { maxZoom: fitMaxZoom }),
          animate,
        },
        { [FIT_EVENT_KEY]: this.fitToken },
      );
    } catch {
      return false;
    }
    return true;
  }

  applyPendingFit(): void {
    const map = this.session.map;
    const pending = this.pendingFit;
    if (!map || !pending) return;
    this.pendingFit = undefined;
    // A camera assigned a different value after the call is the newer intent. Compared by value, so
    // an equal array rebuilt by a re-render does not count as one.
    if (!sameCenterValue(this.host.center, pending.center) || !Object.is(this.host.zoom, pending.zoom)) return;
    this.#applyFit(map, pending.fit, false);
  }

  /** Writes the peer's settled camera into `center`/`zoom`, then reports it. */
  reflectCamera(map: MapLibreMapCapability, source: LyraMapViewChangeSource): void {
    const host = this.host;
    const generation = this.session.connection, document = host.ownerDocument;
    const current = (): boolean => host.isConnected && this.session.map === map &&
      this.session.connection === generation && host.ownerDocument === document;
    if (!current()) return;
    const camera = readPeerCamera(map);
    if (!current() || !camera) return;
    const center = Object.freeze(camera.center);
    const { zoom } = camera;
    this.reflected = { center, zoom };
    // Past the collection boundary, so a host re-committing its own array stays a no-op.
    const previousCenter = this._center;
    this.reflecting = true;
    try {
      this._center = center;
      host.requestUpdate('center', previousCenter);
      host.zoom = zoom;
    } finally {
      this.reflecting = false;
    }
    if (!current()) return;
    const bounds = this.readVisibleBounds(map);
    if (!current()) return;
    this.session.view.emit('lr-map-view-change', bounds ? { center, zoom, source, bounds } : { center, zoom, source });
  }

  /** A redundant jump stops gestures and animations, even for a late camera echo. Skip matching axes.
   * When interrupting motion, apply both declared axes so the other one does not freeze midway. */
  pushCamera(changed: PropertyValues): void {
    const reflected = this.reflected;
    this.reflected = undefined;
    const map = this.session.map;
    if (!map || (!changed.has('center') && !changed.has('zoom'))) return;
    const center = this.safeCenter;
    const zoom = this.session.view.safeZoom;
    const shown = readPeerCamera(map);
    const showsCenter = (camera: MapCamera | undefined): boolean =>
      camera !== undefined && center[0] === camera.center[0] && center[1] === camera.center[1];
    let pushCenter = changed.has('center') && !showsCenter(reflected) && !showsCenter(shown);
    let pushZoom = changed.has('zoom') && zoom !== reflected?.zoom && zoom !== shown?.zoom;
    if (!pushCenter && !pushZoom) return;
    let interrupting = false;
    try {
      interrupting = map.isMoving?.() === true;
    } catch {
      // A peer that cannot say is treated as idle: only the assigned axis moves, as before.
    }
    if (interrupting) {
      pushCenter = !showsCenter(shown);
      pushZoom = zoom !== shown?.zoom;
    }
    this.writeCamera(() => {
      if (pushCenter) map.setCenter(center);
      if (pushZoom) map.setZoom(zoom);
    });
  }

  /** Runs a camera move this element makes on its own behalf, which it never reports. */
  writeCamera(write: () => void): void {
    const previous = this.writing;
    this.session.readiness.invalidate();
    this.writing = true;
    try {
      write();
    } finally {
      this.writing = previous;
    }
  }

  /** Whether either zoom limit is set to a usable value, so construction forwards them. */
  get zoomLimitsRequested(): boolean {
    return [this.host.minZoom, this.host.maxZoom].some((value) => typeof value === 'number' && Number.isFinite(value));
  }

  /** `[min, max]` zoom limits, normalized into `[0, 24]`; an inverted explicit pair is ignored. */
  get zoomLimits(): readonly [number, number] {
    const explicit = (value: unknown): number | undefined =>
      typeof value === 'number' && Number.isFinite(value) ? finiteRange(value, 0, 0, 24) : undefined;
    const min = explicit(this.host.minZoom);
    const max = explicit(this.host.maxZoom);
    if (min !== undefined && max !== undefined && min > max) {
      if (DEV_DIAGNOSTICS) {
        devWarnOnce(
          'lyra-map-zoom-limits-inverted',
          `<${this.host.localName}>: minZoom ${min} exceeds maxZoom ${max}; both limits are ignored.`,
        );
      }
      return DEFAULT_ZOOM_LIMITS;
    }
    const lower = min ?? 0;
    return [lower, max ?? Math.max(22, lower)];
  }

  /** `zoom` normalized into the active zoom limits. */
  get safeZoom(): number {
    const [min, max] = this.zoomLimits;
    return finiteRange(this.host.zoom, 2, min, max);
  }

  /** Synchronously reads the current visible box as frozen `[[west, south], [east, north]]`. */
  getVisibleBounds(options?: LyraMapVisibleBoundsOptions): LyraMapBounds | null {
    const map = this.session.map;
    let padded = true;
    try {
      padded = options?.padded !== false;
    } catch {
      /* An unreadable option keeps the default. */
    }
    return map ? this.readVisibleBounds(map, padded) ?? null : null;
  }
}
