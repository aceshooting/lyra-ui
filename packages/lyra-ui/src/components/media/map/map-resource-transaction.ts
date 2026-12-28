import type { MapExternalSourceEffects } from './map-external-source-effects.js';
import { DEV_DIAGNOSTICS, devWarnOnce } from '../../../internal/dev-mode-attribute-warning.js';
import { loadMapOwnedFeatureRuntime } from './map-feature-loader.js';
import type { MapHost, MapServices } from './map-session-context.js';
import { EMPTY_CANONICAL_MAP_DATA_LAYERS, listRequested, loadedLayerEngine, ownedFeaturesRequested, UNPROJECTED_MAP_VALUE } from './map-layer-inputs.js';

type MapOwnedFeatures = InstanceType<NonNullable<typeof loadMapOwnedFeatureRuntime.loaded>['MapOwnedFeatures']>;

declare module './map-session-context.js' {
  interface MapServices { readonly resources: MapResourceTransaction; }
}

type Session = Pick<MapServices, 'connection' | 'map' | 'pendingLoads' | 'styleGeneration' | 'styleLoaded'
  | 'drawing' | 'engine' | 'fill' | 'layers' | 'model' | 'paint' | 'pointer' | 'readiness' | 'resources'
  | 'state' | 'symbols' | 'trackFeatureLoad' | 'view'>;

export class MapResourceTransaction {
  constructor(private readonly session: Session, private readonly host: MapHost) {}

  /** Native resource owners, created once their runtime has loaded for requested resources. */
  ownedFeatures?: MapOwnedFeatures;
  externalFeatures?: MapOwnedFeatures;
  externalStarted = false;
  optionalStarted = false;

  featureWork: Promise<void> = Promise.resolve();
  finishWork?: () => void;
  generation = 0;
  abort?: AbortController;
  preparingFeatures = false;
  retainedOverlayInteractions = false;
  committedInputs?: readonly unknown[];
  preparedSignature?: string;
  rebuildLayers = false;
  externalSourceEffects?: MapExternalSourceEffects;

  /** Installs the current `imageProvider` on the live engine, loading the owned-resource runtime
   *  once a provider is first assigned; a map that never sets one never loads it. */
  syncImageProvider(): void {
    const host = this.host;
    const map = this.session.map, provider = host.imageProvider;
    if (!map) return;
    const { view } = this.session;
    const apply = (runtime: NonNullable<typeof loadMapOwnedFeatureRuntime.loaded>): void => {
      if (this.session.map !== map || !host.isConnected || host.imageProvider !== provider) return;
      if (typeof provider !== 'function' && !this.ownedFeatures) return;
      (this.ownedFeatures ??= new runtime.MapOwnedFeatures()).configureImageProvider(map, provider, host, () => {
        if (this.session.map !== map || !host.isConnected || host.imageProvider !== provider || view.imageBudgetIssue) return;
        view.imageBudgetIssue = true;
        view.announcements.announcePolite(view.localize('imageViewerFailedToLoad'));
      });
    };
    const runtime = loadMapOwnedFeatureRuntime.loaded;
    if (runtime) { apply(runtime); return; }
    if (typeof provider !== 'function') { this.ownedFeatures?.configureImageProvider(map, undefined, host); return; }
    this.session.trackFeatureLoad(this.session.pendingLoads.observeSettled(
      loadMapOwnedFeatureRuntime(),
      apply,
      () => {
        if (DEV_DIAGNOSTICS) devWarnOnce('lyra-map-image-provider-runtime', `<${host.localName}>: the imageProvider runtime could not be loaded; missing images stay missing.`);
      },
    ));
  }

  cancelPreparation(): void {
    const { pointer } = this.session;
    pointer.dismissCoordinateMenu();
    this.session.view.hoverReadout?.clear();
    this.retainedOverlayInteractions = false;
    pointer.generation++; this.session.state.routes?.cancel(); pointer.clearMapHover();
    this.ownedFeatures?.cancel();
    this.externalFeatures?.cancel();
    this.finishWork?.();
    this.finishWork = undefined;
    this.generation += 1;
    this.abort?.abort();
    this.abort = undefined;
    this.preparingFeatures = false;
  }

  reconcileGeneratedLayers(): Promise<void> {
    const { host, session } = this;
    const { model, view, readiness, state, paint, drawing, engine } = session;
    const map = session.map;
    if (!map || !session.styleLoaded) return Promise.resolve();
    if (model.runtimePending()) return Promise.resolve();
    const layerEngine = loadedLayerEngine();
    if (layerEngine) return layerEngine.reconcileGeneratedLayers(this, session, host);
    if (view.dataLayerIssue || model.pendingDataLayerIssue) model.dataLayersSource = UNPROJECTED_MAP_VALUE;
    const geojson = model.canonicalDataLayers;
    const { overlays, images, styleOverrides } = model.ownedOverlayInput();
    const needsOwned = model.externalLayers.length > 0 || session.layers.groupOrderActive ||
      this.optionalStarted || this.externalStarted ||
      model.overlayGroups.size > 0 ||
      ownedFeaturesRequested(overlays, images, styleOverrides) ||
      listRequested(host.interactiveBasemapLayers);
    const hasFailure = model.invalidModel || model.runtimeUnavailable() || geojson.length > 0 || model.canonicalChoropleth !== undefined;
    if (!needsOwned && !hasFailure) {
      // Bare-map synchronous fast path: no data layers, choropleth, overlays, images, overrides,
      // or interactive basemap layers exist, so neither engine chunk is needed.
      this.cancelPreparation();
      if (session.map !== map || !host.isConnected) return Promise.resolve();
      session.layers.committedDataLayers = EMPTY_CANONICAL_MAP_DATA_LAYERS;
      session.layers.committedExternalLayers = [];
      model.setDataLayerIssue(false);
      state.clearEmptyInteractions();
      const generation = this.generation, connection = session.connection, styleGeneration = session.styleGeneration, style = view.activeMapStyle;
      const current = (): boolean => host.isConnected && session.map === map && generation === this.generation &&
        connection === session.connection && styleGeneration === session.styleGeneration && style === view.activeMapStyle;
      state.replayFeatureStates(map, current);
      if (!current()) return Promise.resolve();
      drawing.sync();
      session.pointer.syncCursor();
      if (paint.drawingThemePending && current()) {
        paint.drawingThemePending = false;
        drawing.controller?.repaint();
      }
      if (!current()) return Promise.resolve();
      engine.flushMapLoad(map);
      readiness.check();
      return Promise.resolve();
    }
    this.cancelPreparation();
    if (session.map !== map || !host.isConnected) return Promise.resolve();
    readiness.invalidate();
    let finish!: () => void;
    const work = new Promise<void>(resolve => { finish = resolve; });
    this.featureWork = work;
    this.finishWork = finish;
    const generation = this.generation, connection = session.connection, styleGeneration = session.styleGeneration, style = view.activeMapStyle;
    const current = (): boolean => host.isConnected && session.map === map && generation === this.generation &&
      connection === session.connection && styleGeneration === session.styleGeneration && style === view.activeMapStyle;
    const fail = (): void => {
      if (!current()) return;
      this.preparingFeatures = false;
      this.retainedOverlayInteractions = false;
      finish();
      if (engine.mapLoadEmitted && !engine.pendingMapLoad) {
        model.dataLayers = session.layers.committedDataLayers;
        model.externalLayers = session.layers.committedExternalLayers;
        model.setDataLayerIssue(true);
        readiness.check();
        return;
      }
      readiness.fail();
      engine.failInitialization('initialization-failed');
    };
    if (hasFailure && !needsOwned) {
      fail();
      return work;
    }
    this.preparingFeatures = true;
    session.pendingLoads.observe(
      loadMapOwnedFeatureRuntime(),
      (loaded) => {
        if (!current()) { finish(); return; }
        this.finishWork = undefined;
        void loaded.layerEngine.reconcileGeneratedLayers(this, session, host).finally(finish);
      },
      () => { fail(); },
      () => { finish(); },
    );
    return work;
  }
}
