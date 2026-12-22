import type { MapExternalSourceEffects } from './map-external-source-effects.js';
import { DEV_DIAGNOSTICS, devWarnOnce } from '../../../internal/dev-mode-attribute-warning.js';
import { projectMapBasemapInteractions } from './map-interaction-options.js';
import { loadMapOwnedFeatureRuntime } from './map-feature-loader.js';
import type { MapOwnedFeatures } from './map-owned-features.js';
import type { MapOwnedFeatureInput } from './map-owned-feature-input.js';
import type { MapOwnedOverlaySnapshot, LyraMapOverlayLayer } from './map-overlay-admission.js';
import type { MapLayerOrderGroup } from './map-layer-order.js';
import type { buildMapExternalLayers } from './map-external-layer-builder.js';
import type { LyraMapStyleOverride } from './map-style-override-admission.js';
import type { MapBasemapOrderDraft } from './map-basemap-order.js';
import type { MapHost, MapServices } from './map-session-context.js';
import { NO_OWNED_FEATURES, ownedFeaturesRequested, UNPROJECTED_MAP_VALUE } from './map-layer-inputs.js';
import { type MapLayerIdentityDraft, DATA_LAYER_SUFFIXES } from './map-generated-layers.js';

declare module './map-session-context.js' {
  interface MapServices { readonly resources: MapResourceTransaction; }
}

type Session = Pick<MapServices, 'connection' | 'map' | 'pendingLoads' | 'styleGeneration' | 'styleLoaded'
  | 'drawing' | 'engine' | 'fill' | 'layers' | 'model' | 'paint' | 'pointer' | 'readiness' | 'state'
  | 'trackFeatureLoad' | 'view'>;

export class MapResourceTransaction {
  constructor(private readonly session: Session, private readonly host: MapHost) {}

  /** Native resource owners, created once their runtime has loaded for requested resources. */
  ownedFeatures?: MapOwnedFeatures;
  externalFeatures?: MapOwnedFeatures;
  externalStarted = false;
  optionalStarted = false;

  featureWork: Promise<void> = Promise.resolve();
  #finishWork?: () => void;
  generation = 0;
  private abort?: AbortController;
  preparingFeatures = false;
  retainedOverlayInteractions = false;
  committedInputs?: readonly unknown[];
  preparedSignature?: string;
  rebuildLayers = false;

  /** Installs the current `imageProvider` on the live engine, loading the owned-resource runtime
   *  once a provider is first assigned; a map that never sets one never loads it. */
  syncImageProvider(): void {
    const host = this.host;
    const map = this.session.map, provider = host.imageProvider;
    if (!map) return;
    const apply = (runtime: NonNullable<typeof loadMapOwnedFeatureRuntime.loaded>): void => {
      if (this.session.map !== map || !host.isConnected || host.imageProvider !== provider) return;
      if (typeof provider !== 'function' && !this.ownedFeatures) return;
      (this.ownedFeatures ??= new runtime.MapOwnedFeatures()).configureImageProvider(map, provider, host);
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
    this.session.view.hoverReadout.clear();
    this.retainedOverlayInteractions = false;
    pointer.generation++; this.session.state.routes?.cancel(); pointer.clearMapHover();
    this.ownedFeatures?.cancel();
    this.externalFeatures?.cancel();
    this.#finishWork?.();
    this.#finishWork = undefined;
    this.generation += 1;
    this.abort?.abort();
    this.abort = undefined;
    this.preparingFeatures = false;
  }

  externalSourceEffects?: MapExternalSourceEffects;

  reconcileGeneratedLayers(): Promise<void> {
    const { host, session } = this;
    const { model, view, readiness, state, fill, paint, drawing, engine } = session;
    const map = session.map;
    if (!map || !session.styleLoaded) return Promise.resolve();
    // Generated rows, the choropleth and owned resources commit together, so all of them wait
    // for a projection runtime still loading; its arrival schedules this reconciliation again.
    if (model.runtimePending()) return Promise.resolve();
    // A corrected sibling input can make a rejected mixed proposal valid without changing rows.
    if (view.dataLayerIssue || model.pendingDataLayerIssue) model.dataLayersSource = UNPROJECTED_MAP_VALUE;
    this.cancelPreparation();
    if (session.map !== map || !host.isConnected) return Promise.resolve();
    readiness.invalidate();
    let finish!: () => void;
    const work = new Promise<void>(resolve => { finish = resolve; });
    this.featureWork = work;
    this.#finishWork = finish;
    const generation = this.generation;
    const connection = session.connection;
    const styleGeneration = session.styleGeneration;
    const style = view.activeMapStyle;
    const dataLayers = host.dataLayers;
    const choropleth = host.choropleth;
    const { overlays, images, styleOverrides } = model.ownedOverlayInput();
    const imageProvider = host.imageProvider;
    const hiddenCategories = host.hiddenCategories;
    const interactiveBasemapLayers = host.interactiveBasemapLayers;
    const interactionInputs = [map, connection, styleGeneration, style, dataLayers, choropleth, images,
      imageProvider, styleOverrides, interactiveBasemapLayers, hiddenCategories];
    let ownedInput!: MapOwnedFeatureInput;
    let externalInput!: ReturnType<typeof buildMapExternalLayers>;
    let orderGroups: readonly MapLayerOrderGroup[] | undefined;
    let basemapOrderDraft: MapBasemapOrderDraft | undefined;
    let retainGroupOrder = false;
    let mutationStarted = false;
    let preparedExternal = false;
    let finishApplication: (() => void) | undefined;
    let settleApplication: (() => void) | undefined;
    let rejectApplication: (() => void) | undefined;
    const identities: MapLayerIdentityDraft = {
      geojson: new Map(session.layers.plannedDataLayerIds), external: new Map(session.layers.externalSourceIds),
      nextGeojson: session.layers.nextId, nextExternal: session.layers.externalIdCounter, externalStyle: session.layers.externalIdStyle,
    };
    const controller = new AbortController();
    this.abort = controller;
    this.preparingFeatures = true;
    const current = (): boolean => host.isConnected && session.map === map &&
      generation === this.generation && connection === session.connection &&
      styleGeneration === session.styleGeneration && style === view.activeMapStyle &&
      dataLayers === host.dataLayers && choropleth === host.choropleth &&
      model.sameOwnedOverlayInput(overlays, images, styleOverrides) && imageProvider === host.imageProvider &&
      interactiveBasemapLayers === host.interactiveBasemapLayers &&
      ((!externalInput?.sources.length && !this.externalStarted) || hiddenCategories === host.hiddenCategories);
    const apply = (): void => {
      if (!current() || controller.signal.aborted) return;
      mutationStarted = true;
      session.layers.plannedDataLayerIds.clear(); for (const [key, value] of identities.geojson) session.layers.plannedDataLayerIds.set(key, value);
      session.layers.externalSourceIds.clear(); for (const [key, value] of identities.external) session.layers.externalSourceIds.set(key, value);
      session.layers.nextId = identities.nextGeojson; session.layers.externalIdCounter = identities.nextExternal; session.layers.externalIdStyle = identities.externalStyle;
      state.prepareStateRetirement(ownedInput.overlays as MapOwnedOverlaySnapshot);
      if (!current() || controller.signal.aborted) return;
      const next = model.canonicalChoropleth;
      const nextId = next ? fill.resolveSourceId(next.sourceId) : undefined;
      if (fill.sourceId && fill.sourceId !== nextId) fill.removeChoropleth();
      // Rebuilds retain the original paint order: generated overlays sit above the choropleth.
      if (!paint.withMapPaintBatch(() => {
        if (this.rebuildLayers) {
          fill.applyChoropleth();
          session.layers.applyDataLayers(current);
          this.rebuildLayers = false;
        } else {
          session.layers.applyDataLayers(current);
          fill.applyChoropleth();
        }
      })) return;
      const complete = (): void => {
        if (!current() || controller.signal.aborted) return;
        if (orderGroups) { session.layers.applyDataLayerOrder(orderGroups, current, basemapOrderDraft); if (!current()) return; session.layers.groupOrderActive = retainGroupOrder; }
        if (!current()) return;
        session.layers.committedDataLayers = model.dataLayers;
        session.layers.committedExternalLayers = model.externalLayers;
        model.setDataLayerIssue(false);
        state.configureMapInteractions(ownedInput.overlays as MapOwnedOverlaySnapshot, externalInput);
        if (!current() || controller.signal.aborted) return;
        state.replayFeatureStates(map, current, controller.signal);
        if (!current() || controller.signal.aborted) return;
        this.abort = undefined;
        this.preparingFeatures = false;
        this.retainedOverlayInteractions = false;
        this.committedInputs = interactionInputs;
        drawing.sync(); session.pointer.syncCursor();
        if (paint.drawingThemePending && current()) {
          paint.drawingThemePending = false;
          drawing.controller?.repaint();
        }
        if (!current()) return;
        engine.flushMapLoad(map);
        finish();
        readiness.check();
      };
      finishApplication = complete;
      const completeResources = (): void => { if (preparedExternal) settleApplication?.(); else complete(); };
      // Default optional inputs preserve the native peer's synchronous generated-layer contract.
      // Once resources have been requested, even an empty snapshot must reconcile their removal.
      const admittedOverlays = ownedInput.overlays as { readonly sources: readonly unknown[]; readonly layers: readonly unknown[] };
      if (!this.optionalStarted && !this.externalStarted && externalInput.sources.length === 0 && admittedOverlays.sources.length === 0 && admittedOverlays.layers.length === 0 &&
        (ownedInput.images as readonly unknown[]).length === 0 && (ownedInput.styleOverrides as readonly unknown[]).length === 0) {
        try { complete(); } catch { fail(); } return;
      }
      this.optionalStarted = true;
      const failure = (): void => {
        if (preparedExternal) rejectApplication?.();
        else if (current() && !controller.signal.aborted) fail();
      };
      const external = this.externalStarted || externalInput.sources.length > 0;
      if (external) this.externalStarted = true;
      // Native resource ownership loads on demand, inside this same feature transaction.
      const reconcileOwned = ({ MapOwnedFeatures }: NonNullable<typeof loadMapOwnedFeatureRuntime.loaded>): void => {
        if (!current() || controller.signal.aborted) return;
        const owned = this.ownedFeatures ??= new MapOwnedFeatures();
        const applyOwned = (): Promise<void> => owned.reconcile(map, styleGeneration, ownedInput, {
          owner: host, signal: controller.signal, isCurrent: current,
          beforeSourceChange: change => { state.routes?.refreshNative('overlay', change.id); },
          isGeneratedLayer: id => this.externalFeatures?.ownsLayer(id) === true || id === fill.fillLayerId || id === fill.noDataOutlineId || [...session.layers.sourceIds.values()]
            .some(sourceId => DATA_LAYER_SUFFIXES.some(suffix => id === `${sourceId}${suffix}`)),
          resolve: (value, property) => paint.resolveStyleOverride(value, property),
          styleLayers: () => state.styleLayers,
        });
        if (external) {
          const applyExternal = (): Promise<void> => (this.externalFeatures ??= new MapOwnedFeatures()).reconcile(map, styleGeneration,
            { overlays: { sources: externalInput.sources, layers: externalInput.layers }, images: [], styleOverrides: [] }, {
            owner: host, signal: controller.signal, isCurrent: current, isGeneratedLayer: () => false,
            beforeSourceChange: change => { state.routes?.refreshNative('data-layer', change.id); },
            resolve: value => value,
          });
          const iconSymbols = model.externalLayers.some(row => Boolean(row.style?.iconIds.length));
          const run = iconSymbols
            ? applyOwned().then(() => current() && !controller.signal.aborted ? applyExternal() : undefined)
            : applyExternal().then(() => current() && !controller.signal.aborted ? applyOwned() : undefined);
          void run.then(completeResources).catch(failure);
        } else void applyOwned().then(completeResources).catch(failure);
      };
      const runtime = loadMapOwnedFeatureRuntime.loaded;
      if (runtime) reconcileOwned(runtime);
      else session.pendingLoads.observe(
        loadMapOwnedFeatureRuntime(),
        (loaded) => { try { reconcileOwned(loaded); } catch { failure(); } },
        () => { failure(); },
        () => { finish(); },
      );
    };
    const fail = (): void => {
      if (!current()) return;
      this.preparingFeatures = false;
      this.retainedOverlayInteractions = false;
      finish();
      if (!mutationStarted && engine.mapLoadEmitted && !engine.pendingMapLoad) {
        model.dataLayers = session.layers.committedDataLayers;
        model.externalLayers = session.layers.committedExternalLayers;
        model.setDataLayerIssue(true);
        readiness.check();
        return;
      }
      readiness.fail();
      if (!engine.mapLoadEmitted || engine.pendingMapLoad) { engine.failInitialization('initialization-failed'); return; }
      view.scheduleAfterUpdate(() => {
        if (current()) engine.failInitialization('initialization-failed');
      }, `map-feature-failure-${generation}`);
    };
    const begin = (input: MapOwnedFeatureInput): void => {
      paint.syncPaintTheme();
      if (!current() || controller.signal.aborted) { finish(); return; }
      const runtime = loadMapOwnedFeatureRuntime.loaded;
      const owned = runtime ? runtime.resolveMapOwnedOverlayPaint(input.overlays as MapOwnedOverlaySnapshot,
        (value, property) => paint.resolveStyleOverride(value, property)) : input.overlays as MapOwnedOverlaySnapshot;
      ownedInput = { ...input, overlays: owned };
      // Allocate namespaces only in this transaction; rejected proposals cannot retarget accepted state.
      const reserved = new Set([...owned.sources.map(source => source.id), ...owned.layers.map(entry => entry.layer.id)]);
      for (const row of model.canonicalDataLayers) {
        const id = session.layers.resolveDataLayerSourceId(row, identities);
        if (reserved.has(id) || DATA_LAYER_SUFFIXES.some(suffix => reserved.has(`${id}${suffix}`))) throw new Error('Map resource identity conflicts.');
      }
      externalInput = session.layers.externalLayerInput(runtime?.buildMapExternalLayers, owned, identities);
      if (!current() || controller.signal.aborted) { finish(); return; }
      const overrideOrders = (ownedInput.styleOverrides as readonly LyraMapStyleOverride[]).some(entry => entry.before !== undefined);
      retainGroupOrder = overrideOrders || model.canonicalDataLayers.some(row => row.before !== undefined) ||
        model.externalLayers.some(row => row.before !== undefined) || owned.layers.some(row => row.before !== undefined);
      if (session.layers.groupOrderActive || retainGroupOrder) {
        if (!runtime || typeof map.getStyle !== 'function' || typeof map.moveLayer !== 'function') throw new Error('Map layer order is unavailable.');
        orderGroups = session.layers.dataLayerOrderGroups(owned, externalInput, identities);
        if (overrideOrders || session.layers.basemapOrder?.active) {
          const owner = session.layers.basemapOrder ??= new runtime.MapBasemapOrder();
          const generated = new Set(orderGroups.flatMap(group => group.layerIds));
          basemapOrderDraft = owner.stage(session.layers.nativeLayerOrder(map), ownedInput.styleOverrides as readonly LyraMapStyleOverride[], state.styleLayers,
            id => generated.has(id) || id === fill.fillLayerId || id === fill.noDataOutlineId || this.ownedFeatures?.ownsLayer(id) === true ||
              this.externalFeatures?.ownsLayer(id) === true || drawing.controller?.ownsLayer(id) === true);
        }
        const planned = basemapOrderDraft ? basemapOrderDraft.plan(session.layers.nativeLayerOrder(map), orderGroups)
          : runtime.planMapLayerOrder(session.layers.nativeLayerOrder(map), orderGroups);
        if (!planned.valid) throw new Error('Map layer order is invalid.');
        if (DEV_DIAGNOSTICS && planned.diagnostics.some(issue => issue.code === 'missing-anchor')) devWarnOnce('lyra-map-missing-layer-anchor', `<${host.localName}>: a missing layer anchor appends its group.`);
        if (!current()) { finish(); return; }
        // Existing registries receive concrete anchors; a final guarded group plan resolves forward cross-owner edges.
        const allGroups = [...orderGroups, ...(basemapOrderDraft?.groups ?? [])];
        const anchors = new Map(allGroups.map(group => [group.id, group.layerIds[0]!]));
        for (const group of allGroups) for (const id of group.layerIds) if (!anchors.has(id)) anchors.set(id, group.layerIds[0]!);
        const translate = (entry: LyraMapOverlayLayer): LyraMapOverlayLayer => entry.before && anchors.has(entry.before)
          ? { ...entry, before: anchors.get(entry.before)! } : entry;
        ownedInput = { ...ownedInput, overlays: { sources: owned.sources, layers: owned.layers.map(translate) } };
        externalInput = { ...externalInput, layers: externalInput.layers.map(translate) };
      }
      const preflight = (): void => {
        // Count actual source URLs, concrete anchors and resolved/compiled paint together.
        const finalOwned = ownedInput.overlays as MapOwnedOverlaySnapshot;
        if (externalInput.sources.length || finalOwned.sources.length || finalOwned.layers.length) {
          if (!runtime) throw new Error('Map resources are unavailable.');
          runtime.snapshotMapOwnedFeatureInput({ overlays: {
            sources: [...finalOwned.sources, ...externalInput.sources], layers: [...finalOwned.layers, ...externalInput.layers],
          }, images: ownedInput.images, styleOverrides: ownedInput.styleOverrides });
        }
        if (model.canonicalDataLayers.some(row => row.placementRequested) && typeof map.setLayerZoomRange !== 'function') {
          throw new Error('Map layer bounds are unavailable.');
        }
        const retainInteractions = this.committedInputs?.every((input, index) => input === interactionInputs[index]) === true &&
          this.ownedFeatures?.canRetainInteractions(map, styleGeneration, ownedInput.overlays as MapOwnedOverlaySnapshot) === true;
        if (!current() || controller.signal.aborted) return;
        this.retainedOverlayInteractions = retainInteractions;
      };
      const prepare = (): Promise<void> | undefined => {
        if (!current() || controller.signal.aborted || typeof map.prepareFeatures !== 'function') return;
        const requirements = session.layers.generatedFeatureRequirements();
        const signature = JSON.stringify([
          Object.values(requirements.sources ?? {}).map(source => (source as { type: string; cluster?: boolean }).type),
          (requirements.layers ?? []).map(layer => (layer as { type: string }).type),
        ]);
        if (signature === this.preparedSignature) return;
        return map.prepareFeatures(requirements, { signal: controller.signal }).then(() => {
          if (current() && !controller.signal.aborted) this.preparedSignature = signature;
        });
      };
      if (externalInput.sources.length || this.externalStarted) {
        if (!runtime) throw new Error('Map resources are unavailable.');
        const effects = this.externalSourceEffects ??= new runtime.MapExternalSourceEffects();
        const revisions = new Map(model.externalLayers.filter(row => row.kind === 'canvas').map(row =>
          [identities.external.get(row.sourceId)!, row.redrawRevision ?? 0] as const));
        const live = () => host.isConnected && session.map === map && session.styleGeneration === styleGeneration &&
          session.connection === connection && view.activeMapStyle === style;
        void effects.reconcile(map, styleGeneration, externalInput.sources, revisions, {
          owner: host, signal: controller.signal, isCurrent: current, isLive: live,
          canPauseCanvas: id => {
            void model.canonicalDataLayers;
            return !model.invalidModel && model.externalLayers.some(row =>
              row.kind === 'canvas' && session.layers.externalSourceIds.get(row.sourceId) === id && row.source['animate'] === false);
          },
          retire: () => { if (live()) engine.failInitialization('initialization-failed'); },
        }, () => new Promise<void>((resolve, reject) => {
          const aborted = (): void => { reject(new Error('Map resource application was superseded.')); };
          const clear = (): void => { controller.signal.removeEventListener('abort', aborted); };
          preparedExternal = true;
          settleApplication = () => { clear(); resolve(); };
          rejectApplication = () => { clear(); reject(new Error('Map resources could not be applied.')); };
          controller.signal.addEventListener('abort', aborted, { once: true });
          if (controller.signal.aborted) { clear(); aborted(); return; }
          try { apply(); } catch (error) { clear(); reject(error); }
        }), async sources => {
          externalInput = { ...externalInput, sources };
          preflight();
          await prepare();
        }).then(() => { if (current() && !controller.signal.aborted) finishApplication?.(); }).catch(() => {
          if (current() && !controller.signal.aborted) fail();
        });
        return;
      }
      preflight();
      if (!current() || controller.signal.aborted) { finish(); return; }
      const preparation = prepare();
      if (preparation) void preparation.then(apply).catch(() => { if (current() && !controller.signal.aborted) fail(); });
      else apply();
    };
    try {
      const geojson = model.canonicalDataLayers;
      if (model.invalidModel || model.runtimeUnavailable() || geojson.some(layer => layer.invalidLabel) ||
        (geojson.some(layer => layer.label !== undefined) && !session.layers.styleProvidesGlyphs())) throw new Error('Map labels or sources are unavailable.');
      // Empty defaults stay synchronous; other resources and basemap opt-ins are admitted by the
      // ownership runtime, loaded once on demand inside this same feature transaction.
      const runtime = loadMapOwnedFeatureRuntime.loaded;
      if (runtime) begin(runtime.snapshotMapOwnedFeatureInput({ overlays, images, styleOverrides }));
      else if (!model.externalLayers.length && !session.layers.groupOrderActive && !geojson.some(layer => layer.before !== undefined) &&
        !ownedFeaturesRequested(overlays, images, styleOverrides) && !projectMapBasemapInteractions(interactiveBasemapLayers)?.length) begin(NO_OWNED_FEATURES);
      else session.pendingLoads.observe(
        loadMapOwnedFeatureRuntime(),
        (loaded) => {
          if (!current() || controller.signal.aborted) { finish(); return; }
          try { begin(loaded.snapshotMapOwnedFeatureInput({ overlays, images, styleOverrides })); }
          catch { fail(); }
        },
        () => { fail(); },
        () => { finish(); },
      );
    } catch { fail(); }
    return work;
  }
}
