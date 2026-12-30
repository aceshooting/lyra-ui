import { adoptStyles } from '../../../internal/adopted-styles.js';
import { mapFeatureLoader } from '../../../internal/map-feature-loader-core.js';
import { DeferredTeardown } from '../../../internal/deferred-teardown.js';
import { OwnedTimeout } from '../../../internal/owned-timer.js';
import { SEED_FIRST_RENDER_STATE } from '../../../internal/lyra-element.js';
import { finiteDuration, finiteRange } from '../../../internal/numbers.js';
import { registerMapCameraSession } from '../../../internal/map-camera-session.js';
import { registerMapCustomLayers } from '../../../internal/map-custom-layer-attachment.js';
import { notifyMapCanvasReady, setMapFailureReader } from '../../../internal/map-canvas-ready.js';
import type { loadMaplibre, MapLibreMapCapability } from './map-loader.js';
import { flattenedParentElement } from '../../../internal/composed-tree.js';
import { mapCoordinates, mapOwnValue, ownerWindow, renderedSizeKey } from './map-readers.js';
import type { MapHashCamera } from './map-hash.js';
import {
  createMapConstructionScheduler,
  type MapConstructionScheduler,
  type LyraMapInitialization,
} from './map-construction-scheduler.js';
import type { LyraMapStyleSpecification } from './map-empty-style.js';
import { activeElementIn } from '../../../internal/active-element.js';
import { readPeerCamera } from './map-fit.js';
import type { LyraMapReadinessDetail, LyraMapViewChangeSource } from './map-types.js';
import type { MapHost, MapServices } from './map-session-context.js';
import type { MapFailureReason } from './map-view-state.js';
import { FIT_EVENT_KEY, COMMAND_EVENT_KEY, ZERO_CAMERA_PADDING } from './map-camera-controller.js';
import { SESSION_COMMAND_EVENT_KEY } from './map-camera-ownership.js';
import { EMPTY_STYLE_LAYERS, EMPTY_STYLE_SOURCES } from './map-feature-bindings.js';

/** @internal Loads a sheet that construction waits for; exported for tests. */
export const loadMapMarkerRuntimeStyles = /* @__PURE__ */ mapFeatureLoader(() => import('./map-marker-runtime.styles.js'));
/** @internal Loads a sheet that construction waits for; exported for tests. */
export const loadMapEngineChromeStyles = /* @__PURE__ */ mapFeatureLoader(() => import('./map-engine-chrome.styles.js'));

/** Probes for a real WebGL2 context without ever touching maplibre-gl's own (unreliable) failure
 *  path -- see the call site in `tryConstructMap()`. */
export function supportsWebGL2(host: Element): boolean {
  try {
    const context = host.ownerDocument.createElement('canvas').getContext('webgl2');
    if (!context) return false;
    try {
      context.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      // Capability detection succeeded; explicit release is best-effort on partial implementations.
    }
    return true;
  } catch {
    return false;
  }
}

export type { MapFailureReason };

export function hasMapStyle(style: LyraMapStyleSpecification | string | undefined): boolean {
  return typeof style === 'string' ? style.trim().length > 0 : style !== undefined;
}

declare module './map-session-context.js' {
  interface MapServices { readonly engine: MapEngineConnection; }
}

type Session = Pick<MapServices, 'connection' | 'map' | 'library' | 'pendingLoads' | 'styleGeneration'
  | 'styleLoaded' | 'anchors' | 'camera' | 'chrome' | 'controls' | 'controlsReadiness' | 'drawing'
  | 'featureLoads' | 'image' | 'layers' | 'lease' | 'updating' | 'markers' | 'model'
  | 'paint' | 'peerEvents' | 'playback' | 'pointer' | 'readiness' | 'resources' | 'scene' | 'state'
  | 'symbols' | 'view'>;

export class MapEngineConnection {
  readonly #lossNotice: OwnedTimeout;
  #lostContext?: { failed: boolean };
  #hasCommittedStyle = false;
  #pendingStyle?: 'queued' | ((replace: boolean) => void);

  constructor(private readonly session: Session, private readonly host: MapHost) {
    this.#lossNotice = new OwnedTimeout(host);
    setMapFailureReader(host, () => !session.map && (this.initializationFailedControls || session.view.failure !== undefined));
  }

  get engineStylesReady(): boolean {
    return this.engineStylesSettled || Boolean(
      (this.#loadedEngineChromeStyles ?? loadMapEngineChromeStyles.loaded) &&
      (this.#loadedMarkerStyles ?? loadMapMarkerRuntimeStyles.loaded),
    );
  }

  get initializationMode(): LyraMapInitialization {
    const mode = this.host.initialization;
    return mode === 'idle' || mode === 'eager' || mode === 'interaction' ? mode : 'visible';
  }
  get safeInitializationDelay(): number | undefined {
    const delay = this.host.initializationDelay;
    return typeof delay === 'number' && Number.isFinite(delay) && delay >= 0 ? finiteDuration(delay, 0) : undefined;
  }
  /** Whether the base and mirrored host report `aria-busy="true"`: from connection until the map
   * is built or fails, except while construction waits on an open-ended trigger (off-screen
   * `visible`, `interaction` before input). Deferral is not loading, even while the peer prefetches. */
  get constructionBusy(): boolean {
    const { view } = this.session;
    if (this.constructionScheduler?.deferred === true && !this.session.map) return false;
    return view.loading || (!this.session.map && !view.failure && !this.awaitingActivation);
  }
  /** An `interaction` map waiting for its first input, with its activation button rendered. */
  get awaitingActivation(): boolean {
    const { view } = this.session;
    return this.initializationMode === 'interaction' && !this.session.map && !view.failure && !view.loading &&
      this.constructionScheduler?.constructed !== true;
  }

  private usesDarkBasemap(): boolean {
    const view = ownerWindow(this.host);
    const schemes = view?.getComputedStyle(this.host).colorScheme.split(/\s+/) ?? [];
    const light = schemes.includes('light'), dark = schemes.includes('dark');
    if (light !== dark) return dark;
    // Without the theme stylesheet the style API still publishes its resolved mode on the scope.
    for (let scope: Element | null = this.host; scope; scope = flattenedParentElement(scope)) {
      const mode = scope.getAttribute('data-lr-theme') ?? scope.getAttribute('data-lr-mode');
      if (mode === 'light' || mode === 'dark') return mode === 'dark';
      if (mode === 'system') break;
    }
    return !!view?.matchMedia?.('(prefers-color-scheme: dark)').matches;
  }

  selectBasemap(): void {
    const { view } = this.session;
    const selected = this.host.mapStyleDark !== undefined && this.host.isConnected && this.usesDarkBasemap()
      ? this.host.mapStyleDark : this.host.mapStyle;
    if (selected !== view.activeMapStyle) view.activeMapStyle = selected;
  }

  // Scheduler admission is connection-owned and does not construct while detached.
  private visible = false;
  constructionScheduler?: MapConstructionScheduler;
  constructionMode: LyraMapInitialization = 'visible';
  constructionDelay?: number;
  /** True only after WebGL2 has been proved in the current owner-document realm. */
  webglReady = false;
  engineStylesSettled = false;
  #mapResizeObserver?: ResizeObserver;
  #observedMapContainer?: HTMLElement;
  #loadedMarkerStyles?: { readonly mapMarkerRuntimeStyles: { readonly cssText: string } };
  #loadedEngineChromeStyles?: { readonly mapEngineChromeStyles: { readonly cssText: string } };
  pendingMapLoad = false;
  mapLoadEmitted = false;

  // Lit restores a property written before registration during the first update. Only that
  // replay can replace the connection's choice; later writes belong to the next connection.
  #initialEngine?: { selected: MapHost['engine']; replayed: boolean };

  restoreInitialEngine(): void {
    const pending = this.#initialEngine;
    if (pending && !pending.replayed && this.session.updating) {
      pending.selected = this.host.engine;
      pending.replayed = true;
    }
  }

  loadInitialEngine(): void {
    const pending = this.#initialEngine;
    if (!pending || !this.host.isConnected) return;
    this.#initialEngine = undefined;
    this.#loadEngine(pending.selected, this.session.connection);
  }

  connect(): void {
    const { host, session } = this;
    const { playback, anchors, lease, scene, view, camera } = session;
    this.selectBasemap();
    if (!playback.player && playback.points.length) playback.resetPlayback();
    // A same-task DOM move keeps the native map, its camera, markers and custom layers.
    if (this.detached.cancel()) { this.resumeAfterMove(); return; }
    session.pendingLoads.cancelAll();
    session.drawing.bindTimerHost();
    const generation = ++session.connection;
    // A reconnect retries an anchor runtime whose import failed.
    if (anchors.load === 'failed') anchors.load = undefined;
    session.pointer.observeState();
    anchors.syncAnchorAvoidance();
    anchors.syncControlsAvoidance();
    anchors.syncLegendAvoidance();
    lease.unregister?.();
    lease.unregister = registerMapCameraSession(host, { acquire: callbacks => lease.acquire(callbacks) });
    scene.unregisterCustomLayers?.();
    scene.unregisterCustomLayers = registerMapCustomLayers(host, { acquire: callbacks => scene.acquireCustomLayer(callbacks) });
    // A reconnect is a new, owner-realm initialization transaction: the scene it connects next
    // must not report the previous connection's failure.
    view.failure = undefined;
    view.loading = true;
    this.webglReady = false;
    this.engineStylesSettled = false;
    scene.connect();
    session.readiness.reset();
    session.controlsReadiness.reset();
    this.initializationFailedControls = false;
    camera.hashRuntimeFailed = false;
    session.model.loadFailed = false;
    camera.syncHash();
    this.visible = false;
    this.constructionScheduler?.disconnect();
    const scheduler = createMapConstructionScheduler(host, () => {
      if (!host.isConnected || session.connection !== generation || this.constructionScheduler !== scheduler) return;
      this.visible = true;
      const activator = activeElementIn(host.shadowRoot)?.matches?.('[part="initialization-activate"]') === true;
      this.tryConstructMap();
      // The activation button is about to disappear; hand its focus to the map region it started.
      if (activator && session.map) { try { session.map.getCanvas()?.focus?.({ preventScroll: true }); } catch { /* Focus stays put. */ } }
      view.scheduleAfterUpdate(() => {
        if (host.isConnected && session.connection === generation && this.constructionScheduler === scheduler) host.requestUpdate('constructionRevision', null);
      }, `map-construction-${generation}`);
    }, () => {
      // Deferral only changes the busy state; the next render reports it. A reconfiguration from
      // updated() reports it after that update rather than scheduling one inside it.
      const refresh = (): void => {
        if (host.isConnected && session.connection === generation && this.constructionScheduler === scheduler) host.requestUpdate('constructionRevision', null);
      };
      if (session.updating) view.scheduleAfterUpdate(refresh, `map-construction-deferral-${generation}`);
      else refresh();
    });
    this.constructionScheduler = scheduler;
    this.constructionMode = this.initializationMode;
    this.constructionDelay = view.safeInitializationDelay;
    scheduler.connect(this.constructionMode, this.constructionDelay);
    if (host.hasUpdated) this.#loadEngine(host.engine, generation);
    else this.#initialEngine = { selected: host.engine, replayed: false };
  }

  #loadEngine(selected: MapHost['engine'], generation: number): void {
    const { host, session } = this;
    const { view } = session;
    // The server renders the loading state, and the engine can settle before the update that adopts
    // that markup, so its result waits for it. A client render applies the result at once.
    const settle = (apply: () => void): void => {
      host[SEED_FIRST_RENDER_STATE](() => {
        if (generation === session.connection && host.isConnected) apply();
      });
    };
    const failMissingPeer = (): void => { settle(() => { this.failInitialization('missing-peer'); }); };
    let libraryLoad: ReturnType<typeof loadMaplibre>;
    try {
      libraryLoad = view.loadLibrary(selected);
    } catch {
      // The first update still has to advance the style generation. Report a synchronous
      // failure against that generation just like a rejected import.
      if (session.updating) queueMicrotask(failMissingPeer);
      else failMissingPeer();
      return;
    }
    void loadMapMarkerRuntimeStyles().catch(() => undefined);
    void loadMapEngineChromeStyles().catch(() => undefined);
    session.pendingLoads.observe(
      libraryLoad,
      (mod) => settle(() => {
        view.loading = false;
        // Check WebGL2 alongside the library load so failure and loading settle in one render, even when
        // construction is deferred.
        if (!mod) {
          this.failInitialization('missing-peer');
          return;
        }
        // Retain the successfully-loaded peer even when configuration is not ready yet, so assigning
        // `mapStyle` later can retry without a second import or reconnect.
        session.library = mod;
        if (!hasMapStyle(view.activeMapStyle)) {
          this.failInitialization('style-required');
          return;
        }
        if (!supportsWebGL2(host)) {
          this.failInitialization('webgl-unavailable');
          return;
        }
        this.webglReady = true;
        this.admitConstruction();
      }),
      failMissingPeer,
    );
  }

  /** Admits construction once the container is rendered and both stylesheets have settled. Without the
   *  engine sheet the canvas and its controls have no layout, so its failure fails the map; a new style
   *  or a reconnect tries again. Markers have their own fallback for theirs. */
  admitConstruction(): void {
    const { host, session } = this;
    const { view } = session;
    const generation = session.connection;
    const finishReady = (
      markerStyles?: { readonly mapMarkerRuntimeStyles: { readonly cssText: string } },
      engineChromeStyles?: { readonly mapEngineChromeStyles: { readonly cssText: string } },
    ): void => {
      if (
        generation !== session.connection ||
        !view.containerEl ||
        !host.isConnected ||
        session.map ||
        view.failure ||
        this.initializationFailedControls
      ) return;
      if (!engineChromeStyles) {
        this.failInitialization('initialization-failed');
        return;
      }
      this.#loadedMarkerStyles = markerStyles;
      this.#loadedEngineChromeStyles = engineChromeStyles;
      this.engineStylesSettled = true;
      this.constructionScheduler?.setReady(
        !!view.containerEl && this.webglReady && !!session.library && hasMapStyle(view.activeMapStyle),
      );
      if (this.visible && !session.map && !view.failure && !this.initializationFailedControls) this.tryConstructMap();
    };
    // `[part="container"]` only exists once `loading` flips to `false` and
    // Lit re-renders — wait for that render to land before querying it.
    session.pendingLoads.observe(host.updateComplete, () => {
      if (generation !== session.connection || !view.containerEl || !host.isConnected) return;
      const loadedMarker = loadMapMarkerRuntimeStyles.loaded;
      const loadedChrome = loadMapEngineChromeStyles.loaded;
      if (loadedMarker && loadedChrome) {
        finishReady(loadedMarker, loadedChrome);
        return;
      }
      session.pendingLoads.observe(
        Promise.all([
          loadedMarker ? Promise.resolve(loadedMarker) : loadMapMarkerRuntimeStyles().catch(() => undefined),
          loadedChrome ? Promise.resolve(loadedChrome) : loadMapEngineChromeStyles().catch(() => undefined),
        ]),
        ([marker, chrome]) => finishReady(marker, chrome),
        () => finishReady(undefined, undefined),
      );
    });
  }

  readonly detached = new DeferredTeardown(() => this.#releaseConnection());

  /** A same-task move keeps the connection; only state derived from the new ancestry is re-read. */
  private resumeAfterMove(): void {
    const { view, pointer, camera, anchors, controls } = this.session;
    if (this.host.hasUpdated) this.loadInitialEngine();
    const blocked = view.interactionBlocked;
    pointer.observeState();
    const observer = pointer.observer;
    if (view.interactionBlocked !== blocked) pointer.applyState(() => this.host.isConnected && pointer.observer === observer);
    if (camera.canvasAllocationController) { camera.releaseCanvasAllocation(); camera.syncCanvasAllocation(); }
    controls.resumeAfterMove();
    anchors.anchorAvoidance?.refresh();
    anchors.controlsAvoidance?.refresh();
    anchors.legendAvoidance?.refresh();
  }

  /** A genuine disconnect's teardown; a same-task DOM move cancels it. */
  #releaseConnection(): void {
    this.#initialEngine = undefined;
    const { camera, playback, anchors, drawing, lease, scene } = this.session;
    this.session.pendingLoads.cancelAll();
    camera.deferredEpoch += 1;
    camera.deferredWork = [];
    playback.player?.dispose();
    playback.player = undefined;
    anchors.anchorAvoidance?.disconnect();
    anchors.controlsAvoidance?.disconnect();
    anchors.legendAvoidance?.disconnect();
    drawing.releaseTimerHost();
    drawing.progressState = [undefined, undefined];
    camera.releaseCanvasAllocation();
    this.session.pointer.stopObservingState();
    lease.release('disconnect');
    lease.unregister?.(); lease.unregister = undefined;
    scene.unregisterCustomLayers?.(); scene.unregisterCustomLayers = undefined;
    // Disconnection removes custom layers permanently, before the native map is disposed.
    scene.notifyCustomLayers(callbacks => callbacks.released());
    scene.customLayerCallbacks.clear();
    scene.close();
    camera.hashOwner?.dispose();
    this.disposeMap();
    this.constructionScheduler?.disconnect();
    this.constructionScheduler = undefined;
    // A reconnect loads the engine for the then-current `engine` again; a module retained from
    // this connection must not construct a map before that load settles.
    this.session.library = undefined;
    this.initializationFailedControls = false;
  }

  failureMessage(reason: MapFailureReason = this.session.view.failure ?? 'initialization-failed'): string {
    switch (reason) {
      case 'missing-peer': return this.session.view.localize('mapMissingLibrary', undefined, {
        package: this.host.engine === 'maplibre' ? 'maplibre-gl' : '@aceshooting/lyra-map',
      });
      case 'style-required': return this.session.view.localize('mapStyleRequired');
      case 'webgl-unavailable': return this.session.view.localize('mapWebglUnavailable');
      case 'initialization-failed': return this.session.view.localize('mapInitializationFailed');
    }
  }

  /** Whether the controls barrier was failed by initialization rather than by a control itself. */
  initializationFailedControls = false;

  failInitialization(reason: MapFailureReason, partialMap?: MapLibreMapCapability): void {
    const session = this.session;
    const { view } = session;
    const connection = session.connection, generation = session.styleGeneration, style = view.activeMapStyle;
    session.readiness.fail();
    session.controlsReadiness.fail();
    this.initializationFailedControls = true;
    try {
      if (partialMap) session.peerEvents.clear(partialMap);
      partialMap?.remove();
    } catch {
      // A partially-created peer instance may not have completed enough setup to remove cleanly.
    }
    this.disposeMap(false);
    if (session.connection === connection && view.activeMapStyle !== style && !session.map) {
      // The style was replaced while the failed renderer was still attached, so its update kept this
      // failure; the replacement is a fresh attempt.
      this.initializationFailedControls = false;
      session.controlsReadiness.reset();
    }
    const publish = (): void => {
      if (!this.host.isConnected || session.connection !== connection || session.styleGeneration !== generation || view.activeMapStyle !== style || session.map) return;
      view.loading = false;
      view.failure = reason;
      view.announcements.announceAssertive(this.failureMessage(reason));
    };
    if (session.updating) view.scheduleAfterUpdate(publish, `map-initialization-failure-${connection}-${generation}`);
    else publish();
  }

  scheduleStyleRequiredFailure(): void {
    const session = this.session;
    const { view } = session;
    const generation = session.connection;
    const module = session.library;
    view.scheduleAfterUpdate(() => {
      if (!this.host.isConnected || generation !== session.connection || module !== session.library || hasMapStyle(view.activeMapStyle)) return;
      this.failInitialization('style-required');
    }, 'map-style-required');
  }

  private disposeMap(cancelReadiness = true): void {
    this.#lossNotice.cancel();
    this.#lostContext = undefined;
    this.#hasCommittedStyle = false;
    this.#pendingStyle = undefined;
    const { scene, lease, controls, image, view, drawing, resources, pointer, state, chrome,
      symbols, layers, anchors, camera } = this.session;
    scene.stopRender();
    scene.notifyCustomLayers(callbacks => callbacks.mapRemoved());
    lease.release('engine');
    controls.sceneConfiguration?.cancel();
    controls.sceneControlsRequestPending = false;
    controls.setSceneControlIssue(false);
    image.cancelImageExport();
    image.pendingExportIssue = false;
    if (!this.host.isConnected) view.exportIssue = false;
    else image.publishExportIssue(false);
    drawing.cancel('disconnect');
    drawing.controller?.cancelResources();
    if (cancelReadiness) { this.session.readiness.cancel(); this.session.controlsReadiness.cancel(); }
    resources.cancelPreparation();
    pointer.cleanup?.(); pointer.cleanup = undefined;
    resources.committedInputs = undefined;
    pointer.cursor.clear(); pointer.hovered = undefined; pointer.endPointerReports(false);
    pointer.clearLookupCache();
    state.routes?.dispose(); state.routes = undefined; state.router?.configure([]);
    if (state.load === 'failed') state.load = undefined;
    state.requested = false; state.stateRoutes = []; pointer.interactions = []; state.sourceIdentities.clear(); view.featureStateIssue = false;
    resources.preparedSignature = undefined;
    this.pendingMapLoad = false;
    this.mapLoadEmitted = false;
    resources.rebuildLayers = false;
    this.#stopObservingMapAllocation();
    chrome.stopObservingPeerChrome();
    resources.optionalStarted = false;
    controls.controlLifecycle?.dispose();
    controls.removeLayersControl();
    controls.layersConfig = undefined;
    controls.controlPeer = undefined;
    chrome.attributionState = undefined;
    controls.setControlOutlines([]);
    symbols.pointImages?.clear();
    symbols.pointImages = undefined;
    if (this.session.map) {
      this.session.peerEvents.clear(this.session.map);
      try {
        (this.session.map.getCanvas?.() as HTMLElement | undefined)?.removeAttribute('aria-describedby');
      } catch {
        // Best-effort cleanup before peer disposal.
      }
    }
    try {
      this.session.map?.remove();
    } catch {
      // Teardown is best-effort for a peer instance that failed partway through initialization.
    }
    this.session.map = undefined;
    this.session.markers.clear();
    view.drawingIssue = undefined;
    drawing.controller?.disposeResources();
    resources.ownedFeatures?.dispose();
    view.imageBudgetIssue = false;
    resources.externalFeatures?.dispose();
    resources.externalSourceEffects?.dispose(); resources.externalSourceEffects = undefined;
    resources.externalStarted = false;
    layers.externalSourceIds.clear();
    layers.plannedDataLayerIds.clear(); layers.appliedRowRanges.clear(); view.dataLayerIssue = false; this.session.model.pendingDataLayerIssue = false; view.styleIssue = false; layers.groupOrderActive = false; layers.basemapOrder?.reset(); this.session.paint.drawingThemePending = false;
    controls.setControlIssue(undefined);
    anchors.controller?.dispose(); anchors.childAnchors?.dispose();
    camera.cancelMoveReport();
    camera.appliedPadding = ZERO_CAMERA_PADDING;
    this.session.styleLoaded = false;
    state.styleLayers = EMPTY_STYLE_LAYERS; state.styleSources = EMPTY_STYLE_SOURCES;
    camera.boxZoomSettling = false;
    camera.reflected = undefined;
    symbols.appliedPointIcons.clear();
    layers.forgetApplied();
  }

  /** Runs after `detached.flush()`: the native map and the scene connection are already released. */
  adopted(): void {
    const host = this.host;
    const { camera, view } = this.session;
    camera.releaseCanvasAllocation();
    if (host.isConnected) camera.syncCanvasAllocation();
    this.session.pointer.observeState();
    view.hostDescription.adopted();
    this.#stopObservingMapAllocation();
    this.session.chrome.stopObservingPeerChrome();
    view.announcements.adopted();
    this.session.drawing.bindTimerHost();
  }

  /** Construct once when both the library and the configured initialization trigger are ready. */
  tryConstructMap(): void {
    const host = this.host;
    const { view, camera, controls, peerEvents, pointer, drawing, lease, anchors, chrome } = this.session;
    if (this.session.updating) {
      const connection = this.session.connection;
      view.scheduleAfterUpdate(() => {
        if (host.isConnected && this.session.connection === connection) this.tryConstructMap();
      }, `map-construct-${connection}`);
      return;
    }
    if (
      this.session.map ||
      view.failure ||
      this.initializationFailedControls ||
      !this.session.library ||
      !this.webglReady ||
      !this.engineStylesReady ||
      !view.containerEl ||
      !this.visible ||
      !host.isConnected
    ) return;
    if (!hasMapStyle(view.activeMapStyle)) {
      this.scheduleStyleRequiredFailure();
      return;
    }
    // Require WebGL2 before construction. MapLibre can emit a GPU error and return a map without a
    // painter, which then crashes on removal.
    // Adopt the lazy engine-chrome and marker stylesheets right before constructing the map so
    // deferred-init maps never adopt `.maplibregl-*` rules until activated, and ThemeWatcher never
    // observes a mid-flight stylesheet mutation after scene layers are installed.
    if (host.shadowRoot) {
      const engineChrome = this.#loadedEngineChromeStyles ?? loadMapEngineChromeStyles.loaded;
      if (engineChrome) adoptStyles(host.shadowRoot, engineChrome.mapEngineChromeStyles.cssText);
      const markerStyles = this.#loadedMarkerStyles ?? loadMapMarkerRuntimeStyles.loaded;
      if (markerStyles) adoptStyles(host.shadowRoot, markerStyles.mapMarkerRuntimeStyles.cssText);
    }
    camera.syncCanvasAllocation();
    const mod = this.session.library;
    const authoredCenter = host.center, authoredZoom = host.zoom, option = camera.hashOption;
    camera.syncHash();
    // A requested URL field is read before construction, so wait for its ownership runtime.
    if (!camera.hashOwner && camera.hashRequested() && !camera.hashRuntimeFailed) return;
    // Rows and the choropleth project before construction, so the first style load and the
    // initial fit see them; their runtime's arrival retries construction.
    if (this.session.model.runtimePending()) return;
    const initialHash = camera.hashOwner?.read() ?? { status: 'disabled' as const };
    const hashCamera: MapHashCamera | undefined = initialHash.status === 'camera' ? initialHash.camera : undefined;
    let candidate: MapLibreMapCapability | undefined;
    try {
      candidate = new mod.Map({
        container: view.containerEl,
        style: view.activeMapStyle as never,
        center: hashCamera ? [...hashCamera.center] : camera.safeCenter,
        zoom: hashCamera ? finiteRange(hashCamera.zoom, view.safeZoom, ...view.zoomLimits) : view.safeZoom,
        ...(view.zoomLimitsRequested ? { minZoom: view.zoomLimits[0], maxZoom: view.zoomLimits[1] } : {}),
        ...(hashCamera ? { bearing: hashCamera.bearing, pitch: hashCamera.pitch } : {}),
        attributionControl: false,
        ...(typeof host.renderWorldCopies === 'boolean'
          ? { renderWorldCopies: host.renderWorldCopies }
          : {}),
        ...(host.refreshExpiredTiles === false ? { refreshExpiredTiles: false } : {}),
        locale: {
          'Map.Title': this.session.markers.effectiveMapLabel,
          'Marker.Title': view.localize('mapMarker'),
          'Popup.Close': view.localize('close'),
          'AttributionControl.ToggleAttribution': view.localize('mapToggleAttribution'),
          'AttributionControl.MapFeedback': view.localize('mapFeedback'),
          'NavigationControl.ZoomIn': view.localize('zoomIn'),
          'NavigationControl.ZoomOut': view.localize('zoomOut'),
          'NavigationControl.ResetBearing': view.localize('mapResetNorth'),
          ...controls.controlLocale(),
        },
      });
      // Install every component-owned handler before publishing the instance. A constructor or
      // setup failure therefore leaves no half-live map reachable through the public getter.
      const peer = candidate;
      peerEvents.subscribe(peer, 'webglcontextlost', () => this.#contextLost(peer));
      peerEvents.subscribe(peer, 'webglcontextrestored', () => this.#contextRestored(peer));
      peerEvents.subscribe(candidate, 'error', event => {
        if (this.session.map !== candidate || this.#lostContext) return;
        // Only an engine that never loaded a style fails initialization. Once this instance has
        // loaded, a style, sprite, glyph or tile failure during a basemap swap keeps the map.
        if (!this.session.styleLoaded && !this.mapLoadEmitted) { this.failInitialization('initialization-failed'); return; }
        console.error('lr-map:', event?.error ?? event);
      });
      peerEvents.subscribe(candidate, 'load', () => {
        if (this.session.map !== candidate || this.mapLoadEmitted) return;
        // The peer emits load only once. Keep it pending until this map can draw again.
        this.pendingMapLoad = true;
        if (this.#lostContext) return;
        this.flushMapLoad(candidate);
        void this.session.readiness.whenStyleReady().then(() => {
          this.flushMapLoad(candidate);
        }, () => undefined);
      });
      peerEvents.subscribe(candidate, 'click', event => { if (this.session.map === candidate) pointer.handleMapInteraction('click', event); });
      peerEvents.subscribe(candidate, 'contextmenu', event => { if (this.session.map === candidate) pointer.handleMapInteraction('contextmenu', event); });
      peerEvents.subscribe(candidate, 'mousemove', event => {
        if (this.session.map !== candidate) return;
        pointer.keyboardReadoutCanvas = undefined;
        pointer.schedulePointerReport(candidate!, event);
        drawing.controller?.preview(mapCoordinates(mapOwnValue(event, 'lngLat')));
        pointer.handleMapInteraction('mousemove', event);
      });
      peerEvents.subscribe(candidate, 'mouseout', () => {
        if (this.session.map === candidate) { pointer.clearMapHover(); pointer.endPointerReports(); drawing.controller?.preview(undefined); }
      });
      peerEvents.subscribe(candidate, 'movestart', (event: Readonly<Record<string, unknown>> | undefined) => {
        if (this.session.map !== candidate) return;
        pointer.dismissCoordinateMenu(); view.hoverReadout?.clear();
        if (event?.['originalEvent']) camera.clusterZoomToken += 1;
        lease.movement(event);
      });
      peerEvents.subscribe(candidate, 'boxzoomstart', event => {
        if (this.session.map !== candidate) return;
        camera.clusterZoomToken += 1; lease.movement(event);
      });
      for (const eventName of ['dragstart', 'zoomstart', 'rotatestart', 'pitchstart'] as const) {
        peerEvents.subscribe(candidate, eventName, event => { if (this.session.map === candidate) { pointer.dismissCoordinateMenu(); lease.movement(event); } });
      }
      peerEvents.subscribe(candidate, 'boxzoomend', () => {
        if (this.session.map === candidate) camera.boxZoomSettling = true;
      });
      peerEvents.subscribe(candidate, 'move', () => {
        if (this.session.map === candidate) { pointer.dismissCoordinateMenu(); anchors.controller?.invalidate(); anchors.childAnchors?.invalidate(); camera.scheduleMoveReport(candidate!); drawing.controller?.scheduleHandles(); }
      });
      peerEvents.subscribe(candidate, 'moveend', (event) => {
        if (this.session.map !== candidate) return;
        camera.flushMoveReport(candidate!);
        camera.writeHash(candidate!);
        if (this.session.map !== candidate) return;
        if (pointer.keyboardReadoutCanvas) pointer.refreshKeyboardReadout(candidate!);
        // Report tagged fits and gestures. Box zoom tags only boxzoomend, so its next untagged moveend
        // settles the animation. Ignore host writes, resizes and direct peer moves.
        const fit = event?.[FIT_EVENT_KEY] === camera.fitToken;
        const session = lease.owner;
        const sessionMarker = event?.[SESSION_COMMAND_EVENT_KEY];
        const sessionAction = session?.active && session.active.marker === sessionMarker ? session.active : undefined;
        const sessionStopping = sessionMarker !== undefined && session?.stopping === sessionMarker;
        const command = event?.[COMMAND_EVENT_KEY] === camera.commandToken || sessionAction !== undefined || sessionStopping;
        const afterBoxZoom = !fit && !command && camera.boxZoomSettling;
        if (!fit && !command) camera.boxZoomSettling = false;
        if (camera.writing) return;
        const source: LyraMapViewChangeSource | undefined =
          fit ? 'fit' : command ? 'command' : event?.['originalEvent'] || afterBoxZoom ? 'user' : undefined;
        if (source) camera.reflectCamera(candidate!, source);
        if (session && sessionAction && lease.owner === session && session.active === sessionAction && !session.released) {
          if (sessionAction.invoking) sessionAction.completionPending = true;
          else { session.active = undefined; session.callbacks.complete(sessionAction.action); }
        }
      });
      const canvas = candidate.getCanvas?.() as HTMLCanvasElement | undefined;
      if (canvas) notifyMapCanvasReady(host, canvas);
      this.session.map = candidate;
      // The placeholder and the limit notices read the instance, which is no reactive property. A map
      // can also come long after the scheduler ran: with a new style, or once a late runtime loads.
      view.scheduleAfterUpdate(() => {
        if (host.isConnected && this.session.map === candidate) host.requestUpdate('constructionRevision', null);
      }, `map-construction-${this.session.connection}`);
      if (canvas) pointer.observeMapInteractions(canvas);
      this.beginStyleReadiness(candidate, true);
      if (!host.isConnected || this.session.map !== candidate) return;
      chrome.syncMapSemantics();
      this.observeMapAllocation(candidate, view.containerEl);
      this.session.scene.syncRender();
      if (!host.isConnected || this.session.map !== candidate) return;
      chrome.observePeerChrome();
      view.failure = undefined;
    } catch {
      this.failInitialization('initialization-failed', candidate);
      return;
    }
    // Apply the initially bound maxBounds here. Its first update may precede asynchronous
    // construction, and later updates only handle reassignment.
    camera.applyMaxBounds();
    if (!host.isConnected || this.session.map !== candidate) return;
    if (hashCamera) {
      camera.pendingFit = undefined;
      camera.pendingCommand = undefined;
      camera.deferredEpoch += 1;
      camera.deferredWork = [];
      // Retain the constrained initial camera immediately, then publish after the current update.
      // A newer authored camera wins; construction does not synthesize a view-change event.
      const connection = this.session.connection;
      const shown = readPeerCamera(this.session.map!);
      if (!host.isConnected || this.session.map !== candidate || this.session.connection !== connection) return;
      if (shown && camera.hashOption === option && host.center === authoredCenter && host.zoom === authoredZoom) {
        camera.reflected = { center: shown.center, zoom: shown.zoom };
        view.scheduleAfterUpdate(() => {
          if (!host.isConnected || this.session.map !== candidate || this.session.connection !== connection ||
            camera.hashOption !== option || host.center !== authoredCenter || host.zoom !== authoredZoom) return;
          // Past the collection boundary, like any reflected camera: the hash position is the
          // engine's state, not a host assignment, so re-committing the authored array stays a no-op.
          const previousCenter = camera._center;
          camera.reflecting = true;
          try { camera._center = Object.freeze(shown.center); host.requestUpdate('center', previousCenter); host.zoom = shown.zoom; }
          finally { camera.reflecting = false; }
        }, `map-initial-hash-${connection}`);
      }
    }
    camera.applyPadding();
    controls.syncControls();
    anchors.sync();
    this.session.resources.syncImageProvider();
    // Deferred rather than applied here: this can run inside `updated()`, and the fit settles
    // synchronously, writing `center`/`zoom` -- a property write the update cycle must not see.
    const initialized = this.session.map;
    if (camera.pendingFit) view.scheduleAfterUpdate(() => {
      if (this.session.map !== initialized) return;
      camera.applyPendingFit(); if (initialized) camera.writeHash(initialized);
    }, 'map-pending-fit');
    else if (camera.pendingCommand) view.scheduleAfterUpdate(() => {
      if (this.session.map !== initialized) return;
      camera.applyPendingCommand(); if (initialized) camera.writeHash(initialized);
    }, 'map-pending-command');
    else if (initialized) camera.writeHash(initialized);
  }

  flushMapLoad(map: MapLibreMapCapability | undefined = this.session.map): void {
    if (!map || this.session.map !== map || !this.host.isConnected || !this.pendingMapLoad ||
      !this.session.styleLoaded || this.session.resources.preparingFeatures || this.session.controls.sceneConfiguration?.pending || this.host.isUpdatePending) return;
    this.pendingMapLoad = false;
    this.mapLoadEmitted = true;
    this.session.view.emit('lr-map-load');
  }

  get contextUnavailable(): boolean { return this.#lostContext?.failed === true; }

  /** A restore can fire between the basemap assignment and its Lit update. */
  requestStyleChange(): void {
    if (this.session.map) this.#pendingStyle = 'queued';
    this.session.readiness.reset();
    if (this.contextUnavailable) this.session.readiness.fail();
  }

  #contextLost(map: MapLibreMapCapability): void {
    const session = this.session;
    if (session.map !== map || this.#lostContext) return;
    // Both engines discard the style and rebuild it from a snapshot. Keep the canvas and our
    // ownership of its layers, but stop applying writes to a style that no longer exists.
    const loss = { failed: false };
    this.#lostContext = loss;
    session.styleLoaded = false;
    session.readiness.reset('context');
    session.controls.sceneConfiguration?.cancel('context');
    session.resources.cancelPreparation();
    session.resources.preparedSignature = undefined;
    session.state.routes?.forgetNativeState();
    session.image.cancelImageExport();
    this.#lossNotice.schedule(3000, () => {
      if (this.#lostContext !== loss || session.map !== map) return;
      loss.failed = true;
      session.readiness.fail();
      this.host.requestUpdate('contextUnavailable', false);
      session.view.announcements.announceAssertive(this.failureMessage('webgl-unavailable'));
    });
  }

  #contextRestored(map: MapLibreMapCapability): void {
    const loss = this.#lostContext;
    if (!loss || this.session.map !== map) return;
    this.#lossNotice.cancel();
    this.#lostContext = undefined;
    if (loss.failed) {
      this.session.readiness.reset();
      this.host.requestUpdate('contextUnavailable', true);
    }
    // A replacement may have lost its preparation job before it ever reached style.load.
    const pending = this.#pendingStyle;
    if (pending === 'queued') return;
    // A replacement cannot diff a rebuilding snapshot. Without one, even a second loss
    // before style.load still belongs to the last committed style.
    if (pending) this.beginStyleReadiness(map, false, pending, true);
    else this.beginStyleReadiness(map, !this.#hasCommittedStyle);
  }

  /** Bind readiness to this exact style before its mutation can synchronously emit events. */
  beginStyleReadiness(map: MapLibreMapCapability, initial: boolean, mutate?: (replace: boolean) => void, replace = false): void {
    const session = this.session;
    if (mutate) this.#pendingStyle = mutate;
    if (this.#lostContext) return;
    const snapshot = !initial && !mutate;
    const { view, scene, controls, layers, symbols, resources, readiness, peerEvents, model,
      drawing } = session;
    const connection = session.connection;
    const styleGeneration = session.styleGeneration;
    const style = view.activeMapStyle;
    const current = (): boolean => this.host.isConnected && session.map === map && !this.#lostContext &&
      connection === session.connection && styleGeneration === session.styleGeneration && style === view.activeMapStyle;
    let started = false, published = false, swapFailed = false;
    const startRestoration = (): void => {
      if (started || !current()) return;
      started = true;
      this.#pendingStyle = undefined;
      this.#hasCommittedStyle = true;
      session.styleLoaded = true;
      view.followTrackHead();
      if (!current()) return;
      if (!snapshot) session.state.captureStyleCatalog(map);
      scene.renderer?.styleReady();
      if (!current()) return;
      scene.notifyCustomLayers(callbacks => callbacks.styleReady(map));
      if (!current()) return;
      controls.syncSceneConfiguration();
      controls.controlLifecycle?.refreshSceneControls();
      if (!current()) return;
      if (!snapshot) {
        layers.plannedDataLayerIds.clear();
        layers.appliedRowRanges.clear();
        layers.forgetApplied();
        resources.rebuildLayers = true;
      }
      if (initial) session.markers.apply();
      void resources.reconcileGeneratedLayers();
      // An anchor requested before the style loaded is placed once its point can be projected.
      session.anchors.scheduleSync();
    };
    readiness.bind({
      subscribe: (event, listener) => {
        const types = event === 'style-ready' ? ['load', 'style.load'] as const
          : event === 'busy' ? ['movestart', 'move', 'dataloading'] as const : [event] as const;
        let active = true;
        const removers: (() => void)[] = [];
        const dispose = (): void => {
          active = false;
          for (const remove of removers) { try { remove(); } catch { /* Release remaining listeners. */ } }
        };
        try {
          for (const type of types) removers.push(peerEvents.subscribe(map, type, (payload: unknown) => {
            if (!active || !current()) return;
            // A replacement on an engine that has already loaded never retires it. A style that
            // fails before it loads rejects this style's readiness and keeps the engine for the
            // next assignment; a sprite, glyph or tile failure lets the style load and restore.
            // Errors after publication reject idle waits as before.
            if (event === 'error' && !initial && !published && this.mapLoadEmitted) {
              model.setStyleIssue(true);
              if (started || mapOwnValue(payload, 'sourceId') !== undefined) return;
              swapFailed = true;
            }
            try {
              if (event === 'style-ready') startRestoration();
              // Thumbnails are decorative: a peer failure while scanning keeps the fallback circles
              // instead of failing the map's readiness.
              if (event === 'idle') {
                try { symbols.pointImages?.refresh(); } catch { /* Keep the current markers. */ }
              }
              if (active && current()) listener();
            } catch { if (current()) readiness.fail(); }
          }));
        } catch (error) { dispose(); throw error; }
        return dispose;
      },
      mutate: initial ? undefined : () => { peerEvents.rotate(map); if (current()) mutate?.(replace); },
      isStyleReady: () => {
        // Asynchronous replacements retain the old ready style while fetching or preparing.
        // Their full-replacement style.load event is the actual commit boundary.
        if (replace) return false;
        const ready = typeof map.isStyleLoaded === 'function' ? map.isStyleLoaded() === true
          : typeof map.loaded === 'function' && map.loaded() === true;
        if (ready) startRestoration();
        return ready;
      },
      isIdle: () => {
        if (typeof map.isMoving === 'function' && map.isMoving()) return false;
        return typeof map.loaded === 'function' ? map.loaded() === true : undefined;
      },
      ownerPending: () => this.host.isUpdatePending || resources.preparingFeatures || drawing.pending || controls.sceneConfiguration?.pending === true || session.featureLoads > 0 || !current(),
      restore: async signal => {
        if (!current() || signal.aborted) return;
        startRestoration();
        let work = resources.featureWork, pendingWork = drawing.pendingWork, sceneWork = controls.sceneConfiguration?.work;
        // A same-style property update may supersede preparation while the old peer promise is
        // pending. Cancellation releases that wait, and restoration follows the newest work.
        for (;;) {
          await Promise.all([work, pendingWork, sceneWork]);
          if (!current() || signal.aborted) return;
          if (this.host.isUpdatePending) {
            await this.host.updateComplete;
            if (!current() || signal.aborted) return;
          }
          if (work === resources.featureWork && pendingWork === drawing.pendingWork && sceneWork === controls.sceneConfiguration?.work) return;
          work = resources.featureWork; pendingWork = drawing.pendingWork; sceneWork = controls.sceneConfiguration?.work;
        }
      },
      onStyleReady: generation => {
        published = true;
        model.setStyleIssue(false);
        view.emit('lr-map-style-load', { generation } satisfies LyraMapReadinessDetail);
        if (current() && this.pendingMapLoad) this.flushMapLoad(map);
      },
      onIdle: generation => { view.emit('lr-map-idle', { generation } satisfies LyraMapReadinessDetail); },
      onError: styleWasReady => {
        // A late tile/network failure rejects idle waits without destroying an already rendered
        // map. A new style or reconnect starts a fresh readiness transaction.
        if (styleWasReady || swapFailed || (session.styleLoaded && !resources.preparingFeatures && this.mapLoadEmitted)) return;
        view.scheduleAfterUpdate(() => {
          if (current()) this.failInitialization('initialization-failed');
        }, `map-readiness-failure-${styleGeneration}`);
      },
    });
  }

  #stopObservingMapAllocation(): void {
    this.#mapResizeObserver?.disconnect();
    this.#mapResizeObserver = undefined;
    this.#observedMapContainer = undefined;
  }

  /** Keeps MapLibre's canvas allocation synchronized with this component's live container. */
  private observeMapAllocation(
    map: MapLibreMapCapability,
    container: HTMLElement,
  ): void {
    const session = this.session;
    this.#stopObservingMapAllocation();
    const ResizeObserverCtor = container.ownerDocument.defaultView?.ResizeObserver;
    if (!ResizeObserverCtor) return;
    let observer: ResizeObserver;
    // The first delivery reports the allocation the map and anchor were just laid out with.
    let size = renderedSizeKey(container);
    observer = new ResizeObserverCtor(() => {
      if (
        this.#mapResizeObserver !== observer ||
        this.#observedMapContainer !== container ||
        session.view.containerEl !== container ||
        session.map !== map ||
        !this.host.isConnected
      ) return;
      try {
        if (session.lease.owner) session.camera.writeCamera(() => map.resize());
        else map.resize();
        session.drawing.controller?.scheduleHandles();
      } catch {
        // A peer can be disposing in the same delivery turn; the next live allocation retries.
      }
      session.scene.renderer?.refreshAllocation();
      const next = renderedSizeKey(container);
      if (next === size) return;
      size = next;
      // Never placed inside this delivery: placing observes the anchor's own size, and starting a
      // new observation while another is being delivered trips the browser's loop error.
      session.anchors.scheduleSync();
    });
    this.#mapResizeObserver = observer;
    this.#observedMapContainer = container;
    try {
      observer.observe(container);
    } catch {
      this.#stopObservingMapAllocation();
    }
  }
}
