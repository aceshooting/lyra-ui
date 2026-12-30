import type { PropertyValues } from 'lit';
import type { LyraElement } from '../../../internal/lyra-element.js';
import { LYRA_CONTEXT_UPDATE } from '../../../internal/context-update.js';
import { activeFocusFromHost, activeElementIn, shadowFocusTarget } from '../../../internal/active-element.js';
import { isHtmlElement } from '../../../internal/dom-guards.js';
import { readPeerCamera } from './map-fit.js';
import type { MapHost, MapServices } from './map-session-context.js';
import { sameCenterValue } from './map-camera-controller.js';
import { EMPTY_STYLE_LAYERS, EMPTY_STYLE_SOURCES } from './map-feature-bindings.js';
import { layerRuntime, loadedLayerEngine } from './map-layer-inputs.js';
import { supportsWebGL2, hasMapStyle } from './map-engine-connection.js';
import { EMPTY_DERIVED_LEGEND } from './map-legend-panel.js';

declare module './map-session-context.js' {
  interface MapServices { readonly updates: MapUpdates; }
}

type Session = Pick<MapServices, 'map' | 'library' | 'styleGeneration' | 'styleLoaded'
  | 'anchors' | 'camera' | 'chrome' | 'controls' | 'controlsReadiness' | 'drawing' | 'engine' | 'image'
  | 'layers' | 'lease' | 'legend' | 'markers' | 'model' | 'paint' | 'pointer' | 'readiness'
  | 'playback' | 'resources' | 'scene' | 'state' | 'symbols' | 'view'>;

const STYLE = ['activeMapStyle', 'projection', 'terrain'];
const LIMITS = ['minZoom', 'maxZoom', 'maxBounds', 'cameraPadding'];
const DATA = ['dataLayers', 'choropleth', 'overlays', 'playbackFrame', 'images', 'styleOverrides', 'interactiveBasemapLayers'];
const ANCHOR = ['anchorLngLat', 'anchorBoundary', 'anchorSafeArea', 'anchorClosable', 'anchorCloseAppearance', 'activeMapStyle', 'dir'];
const LABELS = ['label', 'lang', 'locale', 'strings'];
const LEGEND = ['legend', 'legendGradient', 'choropleth', 'choroplethLegend'];

export class MapUpdates {
  constructor(private readonly session: Session, private readonly host: MapHost) {}

  request([property, previous]: Parameters<LyraElement['requestUpdate']>): void {
    const { host, session } = this;
    const { lease, camera, view, controls, anchors, pointer, controlsReadiness, readiness, engine,
      chrome } = session;
    if (property === 'engine') engine.restoreInitialEngine();
    const currentValue = property === undefined ? undefined : (property in host ? Reflect.get(host, property) : Reflect.get(view, property));
    const valueChanged = property === undefined || !Object.is(previous, currentValue);
    const name = String(property);
    const style = STYLE.includes(name);
    const limits = LIMITS.includes(name);
    if (host.isConnected && valueChanged && (style || limits)) lease.configurationRevision += 1;
    if (lease.owner && valueChanged && !camera.reflecting) {
      if (style) lease.interrupt('style', true);
      else if (limits) lease.interrupt('external', true);
      else if (property === 'center' || property === 'zoom') {
        const shown = session.map && readPeerCamera(session.map);
        const equal = property === 'center' ? shown && sameCenterValue(camera.safeCenter, shown.center) : shown?.zoom === view.safeZoom;
        if (!equal) { camera.updatePending = true; lease.interrupt('external', true); }
      }
    }
    if ((property === 'projection' || property === 'terrain') && host.isUpdatePending) {
      controls.sceneRequest += 1;
      controls.sceneControlsRequestPending = true;
      controls.controlLifecycle?.refreshSceneControls();
    }
    if (valueChanged && property === 'activeMapStyle' && host.isUpdatePending) {
      controls.sceneControlsRequestPending = true; controls.controlLifecycle?.refreshSceneControls();
    }
    const data = property === undefined || property === 'activeMapStyle' || DATA.includes(name);
    if (valueChanged && data) session.drawing.configRevision += 1;
    // A library context update (host aria/dir, inherited locale or direction) re-derives presentation only.
    const context = property === undefined || property === LYRA_CONTEXT_UPDATE;
    if (valueChanged && (context || ANCHOR.includes(name))) {
      anchors.syncRequested = true;
      // A new coordinate retries an anchor runtime whose import failed.
      if (property === 'anchorLngLat' && anchors.load === 'failed') anchors.load = undefined;
      const anchor = anchors.controller;
      if (anchor && !anchor.closing && (property === 'activeMapStyle' || property === 'anchorLngLat' && !host.anchorLngLat)) anchor.hide(true, true);
      else anchor?.stop();
    }
    const drawing = session.drawing.controller?.active === true;
    if (valueChanged && !session.drawing.resetting && property === 'drawMode' && (drawing || previous === 'line' || previous === 'polygon')) session.drawing.cancel('mode-change', true, previous === 'polygon' ? 'polygon' : 'line');
    // Arming again retries a drawing runtime whose import failed.
    if (valueChanged && property === 'drawMode' && session.drawing.load === 'failed') session.drawing.load = undefined;
    if (valueChanged && property === 'pickMode' && host.pickMode && (drawing || session.drawing.editRequested || host.drawMode === 'line' || host.drawMode === 'polygon')) session.drawing.cancel('pick-mode');
    if (valueChanged && data && host.isUpdatePending) {
      pointer.generation += 1;
      session.state.routes?.cancel();
    }
    if (valueChanged && property === 'controls' && host.isConnected && host.isUpdatePending) {
      controlsReadiness.reset();
      if (view.failure) controlsReadiness.fail();
    }
    if (valueChanged && host.isConnected && host.isUpdatePending) {
      if (property === 'activeMapStyle' && !Object.is(previous, view.activeMapStyle)) {
        controls.sceneConfiguration?.cancel(); engine.requestStyleChange();
        // A style that recovers a failed initialization opens a new controls barrier too; a
        // controls failure of a live map is not the style's to clear.
        if (!session.map && engine.initializationFailedControls) { engine.initializationFailedControls = false; controlsReadiness.reset(); }
      }
      else if (limits || property === 'projection' || property === 'terrain' || property === 'center' || property === 'zoom' ||
        property === 'markers' || property === 'hiddenCategories' || (data && property !== 'activeMapStyle')) readiness.invalidate();
    }
    if ((property === 'center' || property === 'zoom') && host.isUpdatePending && !camera.reflecting) {
      camera.clusterZoomToken += 1;
      camera.updatePending = true;
      if (valueChanged) camera.authoredRevision += 1;
    }
    // A no-op property write schedules nothing and must not mark the semantics stale.
    if (host.isUpdatePending) {
      const labels = context || LABELS.includes(name);
      if (labels || LEGEND.includes(name)) chrome.semanticsStale = true;
      if (labels) chrome.markerSemanticsStale = true;
    }
  }

  /** Focused shadow button or action-bar control captured before an update may remove or disable it. */
  #focusRepair: { readonly kind: 'action-bar' | 'button'; readonly element: HTMLElement; readonly parent: ParentNode | null } | null = null;

  #captureActionBarFocus(): void {
    const active = activeElementIn(this.host.shadowRoot);
    if (!isHtmlElement(active)) { this.#focusRepair = null; return; }
    const bar = active.closest<HTMLElement>('[part="pick-controls"], [part="drawing-controls"]');
    if (bar) {
      this.#focusRepair = { kind: 'action-bar', element: active, parent: active.parentNode };
      return;
    }
    const target = shadowFocusTarget(this.host);
    this.#focusRepair = isHtmlElement(target) && target.localName === 'button'
      ? { kind: 'button', element: target, parent: target.parentNode }
      : null;
  }

  /** A removed or disabled action-bar or shadow button hands focus to a surviving eligible control. */
  #repairActionBarFocus(): void {
    const { view } = this.session;
    const repair = this.#focusRepair;
    this.#focusRepair = null;
    if (!repair) return;
    const { element, kind, parent } = repair;
    const usable = (node: HTMLElement): boolean =>
      node.isConnected && !node.matches(':disabled') && !node.closest('[inert], [hidden]');
    if (usable(element)) return;
    const current = activeFocusFromHost(this.host);
    if (current && current !== this.host.ownerDocument.body && current !== this.host && current !== element) return;
    const candidates: Array<HTMLElement | null | undefined> = kind === 'action-bar'
      ? [
          ...view.renderRoot.querySelectorAll<HTMLElement>('[part="pick-controls"] button, [part="drawing-controls"] button'),
          this.session.map?.getCanvas?.() as HTMLElement | undefined,
          view.renderRoot.querySelector<HTMLElement>('[part="initialization-activate"]'),
          view.containerEl,
        ]
      : [...parent?.children ?? []].filter((child): child is HTMLElement => isHtmlElement(child) && child.localName === 'button');
    // A pan or an arrow step can take every handle off screen while the canvas still accepts drawing keys.
    if (element.matches('[part="drawing-vertex"]') && this.session.drawing.controller?.active) {
      try { candidates.push(this.session.map?.getCanvas?.() as HTMLElement | undefined); }
      catch { /* The canvas can be unavailable while the map recovers. */ }
    }
    for (const candidate of candidates) {
      if (!candidate || !usable(candidate)) continue;
      candidate.focus({ preventScroll: true });
      if (activeElementIn(this.host.shadowRoot) === candidate || activeFocusFromHost(this.host) === candidate) return;
    }
  }

  updated(changed: PropertyValues): void {
    const { host, session } = this;
    const { view, drawing, scene, camera, engine, resources, state, controls, symbols, pointer,
      chrome, anchors, markers, lease } = session;
    if (view.loading || (!view.failure && !session.map)) void view.lazyParts.children('map');
    else view.lazyParts.forget('children');
    this.#repairActionBarFocus();
    if (changed.has('playbackFollow') || changed.has('playbackFollowDuration') ||
      changed.has('playbackFollowZoom') || changed.has('playbackFollowMinZoom')) {
      view.followTrackHead();
    }
    drawing.announceProgress();
    if (changed.has('failure')) scene.syncStatus();
    if (scene.repairFocus) {
      scene.repairFocus = false;
      host.shadowRoot?.querySelector<HTMLButtonElement>('[part="scene-toggle"]')?.focus({ preventScroll: true });
    }
    camera.updatePending = false;
    const busy = String(engine.constructionBusy);
    if (!this.authoredBusy && host.getAttribute('aria-busy') !== busy) {
      this.writingBusy = true;
      try { host.setAttribute('aria-busy', busy); } finally { this.writingBusy = false; }
    }
    if (session.legend.collapsed && (changed.has('legendOpen') || changed.has('legendCollapsible'))) {
      // Reset before the sticky material measures the collapsed viewport. WebKit can otherwise
      // retain the previous offset as scrollable overflow even after the legend rows disappear.
      const legend = host.shadowRoot?.querySelector<HTMLElement>('[part="legend"]');
      if (legend) legend.scrollTop = 0;
    }
    if (changed.has('choropleth') || changed.has('legendGradient')) {
      session.legend.warnOnLegendChoroplethMismatch();
    }

    if (changed.has('activeMapStyle')) {
      session.image.cancelImageExport();
      drawing.controller?.styleChanging();
      drawing.controller?.cancelResources(true);
      session.styleGeneration += 1;
      session.layers.basemapOrder?.reset();
      resources.cancelPreparation();
      resources.preparedSignature = undefined;
      // A new style retries a feature-state runtime whose import failed.
      if (state.load === 'failed') state.load = undefined;
    }

    if (!changed.has('activeMapStyle') && (changed.has('projection') || changed.has('terrain'))) controls.syncSceneConfiguration();

    // Provider configuration replaces its image reservation; finish it before resource work
    // reserves the same atlas, including when both first load the ownership runtime.
    if (changed.has('imageProvider') && session.map) resources.syncImageProvider();

    if (changed.has('activeMapStyle') && !hasMapStyle(view.activeMapStyle) && session.library) {
      engine.scheduleStyleRequiredFailure();
    } else if (changed.has('activeMapStyle') && !session.map && session.library && hasMapStyle(view.activeMapStyle)) {
      engine.tryConstructMap();
    } else if (changed.has('activeMapStyle') && session.map) {
      const replaceStyle = typeof session.map.prepareFeatures === 'function' || typeof view.activeMapStyle === 'string' || !session.styleLoaded;
      session.styleLoaded = false;
      state.styleLayers = EMPTY_STYLE_LAYERS; state.styleSources = EMPTY_STYLE_SOURCES;
      const map = session.map;
      engine.beginStyleReadiness(map, false, replace => {
        symbols.pointImages?.clear();
        for (const sourceId of symbols.appliedPointIcons.keys()) symbols.removePointIcons(sourceId);
        // Use the live peer's capability: engine changes take effect only after reconnecting.
        // Rebuild modular and URL styles so even unchanged inputs emit a committed style.load.
        // Modular object diffs prepare asynchronously while the old style still reports ready.
        // Any superseding style replaces an unloaded basemap instead of attempting to diff it.
        scene.renderer?.invalidateStyle();
        scene.notifyCustomLayers(callbacks => callbacks.styleInvalidated());
        if (!host.isConnected || session.map !== map) return;
        map.setStyle(view.activeMapStyle as never, replace ? { diff: false } : undefined);
      }, replaceStyle);
    } else if (session.styleLoaded && (session.model.refreshingGeoJson || changed.has('dataLayers') || changed.has('choropleth') ||
      changed.has('overlays') || changed.has('images') || changed.has('styleOverrides') || changed.has('interactiveBasemapLayers') ||
      (changed.has('imageProvider') && resources.preparingFeatures))) {
      void resources.reconcileGeneratedLayers();
    } else if (session.styleLoaded && changed.has('playbackFrame')) {
      const { map, playback, styleGeneration } = session;
      const frame = playback.frameSource;
      // An active state owner must retire its old source identity and replay its routes.
      const live = () => host.isConnected && session.map === map && session.styleLoaded &&
        session.styleGeneration === styleGeneration && playback.frameSource === frame;
      const current = () => live() &&
        !state.routes && !resources.preparingFeatures && !view.dataLayerIssue;
      const updated = map && frame && current() && resources.ownedFeatures?.updateGeometry(
        map, styleGeneration, frame.id, changed.get('playbackFrame'), frame.source['data'], current,
      );
      if (!updated && live()) void resources.reconcileGeneratedLayers();
    }
    controls.sceneControlsRequestPending = false;
    controls.controlLifecycle?.refreshSceneControls();
    const constructionMode = engine.initializationMode, constructionDelay = view.safeInitializationDelay;
    if ((changed.has('initialization') || changed.has('initializationDelay')) &&
      (constructionMode !== engine.constructionMode || (constructionMode === 'interaction' && constructionDelay !== engine.constructionDelay))) {
      engine.constructionMode = constructionMode; engine.constructionDelay = constructionDelay;
      engine.constructionScheduler?.reconfigure(constructionMode, constructionDelay);
    }
    engine.constructionScheduler?.setReady(
      !!view.containerEl && engine.webglReady && engine.engineStylesReady && !!session.library && hasMapStyle(view.activeMapStyle),
    );
    if (changed.has('hiddenCategories') && session.map && session.styleLoaded) session.paint.refreshThemePaint();
    camera.syncCanvasAllocation();
    if (changed.has('cameraPadding') && session.map) {
      camera.applyPadding();
      scene.renderer?.refreshAllocation();
    }
    camera.pushCamera(changed);
    if (changed.has('maxBounds') && session.map) camera.writeCamera(() => camera.applyMaxBounds());
    if ((changed.has('minZoom') || changed.has('maxZoom')) && session.map) camera.applyZoomLimits();
    if (changed.has('controls') && session.map) controls.syncControls();
    else if (session.map) void controls.syncLayersControl();
    if (changed.has('drawingMeasurements')) drawing.controller?.scheduleHandles();
    if (changed.has('pickMode') || changed.has('interactionBlocked')) {
      view.hoverReadout?.clear(); pointer.clearMapHover(); pointer.syncCursor();
    }
    if (changed.has('hoverReadoutRevision') && pointer.hoverReadoutDescribed !== (view.hoverReadout?.keyboardActive === true)) {
      chrome.syncMapCanvasDescription();
    }
    if (changed.has('hash') || changed.has('hashFormat')) { camera.syncHash(); camera.applyHash(); }
    if (session.map && (anchors.syncRequested || ['anchorLngLat', 'anchorBoundary', 'anchorSafeArea', 'anchorClosable', 'anchorCloseAppearance', 'dir', 'strings', 'lang', 'locale'].some(name => changed.has(name)))) { anchors.syncRequested = false; anchors.sync(); }
    if (changed.has('markers') && session.map) markers.apply();
    if (changed.has('selectedMarkerId')) {
      markers.elementById(changed.get('selectedMarkerId'))?.removeAttribute('aria-current');
      markers.elementById(host.selectedMarkerId)?.setAttribute('aria-current', 'location');
    }
    if (changed.has('anchorAvoid') || changed.has('anchorAvoidSides')) anchors.syncAnchorAvoidance();
    // Host `dir` and inherited direction changes arrive as a library context update.
    else if ((changed.has(LYRA_CONTEXT_UPDATE) || changed.has('anchorAvoidGap')) && anchors.anchorAvoidance) anchors.anchorAvoidance.refresh();
    if (changed.has('controlsAvoid')) anchors.syncControlsAvoidance();
    else if (changed.has(LYRA_CONTEXT_UPDATE) && anchors.controlsAvoidance) anchors.controlsAvoidance.refresh();
    if (changed.has('legendAvoidElements')) anchors.syncLegendAvoidance();
    else if (changed.has(LYRA_CONTEXT_UPDATE) && anchors.legendAvoidance) anchors.legendAvoidance.refresh();
    else if (anchors.legendAvoidance?.area) anchors.applyLegendAvoid();
    if (chrome.semanticsStale) {
      chrome.semanticsStale = false;
      chrome.syncMapSemantics(chrome.markerSemanticsStale);
      chrome.markerSemanticsStale = false;
    }
    drawing.configApplied = drawing.configApplying;
    lease.configurationApplied = lease.configurationApplying;
    drawing.sync();
    session.readiness.check();
    const map = session.map;
    if (engine.pendingMapLoad) queueMicrotask(() => { engine.flushMapLoad(map); });
  }
  writingBusy = false;
  authoredBusy = false;

  prepare(changed: PropertyValues): void {
    const session = this.session;
    const { view, anchors, model, legend, engine } = session;
    if (!this.host.hasUpdated) engine.loadInitialEngine();
    // Drop the previous provider's warning in the render that replaces it.
    if (changed.has('imageProvider')) view.imageBudgetIssue = false;
    // A disabled coordinate menu closes in this update, never by scheduling another one.
    if (!this.host.coordinateMenu) {
      if (view.coordinateTarget) session.pointer.dismissCoordinateMenu();
      view.lazyParts.forget('coordinate-menu');
    }
    // Placement reads direction after the DOM commit. Consume it during this update too so the
    // inherited-context observer commits the new baseline before overlay style writes recheck it.
    // Avoidance maps logical inline insets through the same direction, so it subscribes too.
    if (this.host.anchorLngLat != null || anchors.openChildAnchors.size > 0 || anchors.anchorAvoidance || anchors.controlsAvoidance || anchors.legendAvoidance) void view.effectiveDirection;
    model.refreshingGeoJson = model.geoJsonRefreshRequested;
    model.geoJsonRefreshRequested = false;
    this.#captureActionBarFocus();
    if (model.refreshingGeoJson) {
      const choropleth = model.canonicalChoropleth;
      const dataLayers = model.canonicalDataLayers;
      if (choropleth || dataLayers.length) {
        const runtime = layerRuntime();
        if (model.geoJsonCache) runtime.resetGeoJsonProjectionCache(model.geoJsonCache);
        else model.geoJsonCache = runtime.createGeoJsonProjectionCache();
        if (choropleth) model.choropleth = {
          ...choropleth, geojsonProjection: runtime.projectAdmittedGeoJson(choropleth.geojson, true, model.geoJsonCache),
        };
        model.dataLayers = dataLayers.map(layer => ({
          ...layer, geojsonProjection: runtime.projectAdmittedGeoJson(layer.geojson, true, model.geoJsonCache),
        }));
      }
    }
    if (changed.has('legendGradient') || changed.has('dataLayers')) {
      legend.isLine = legend.describesLine();
    }
    const source = this.host.choroplethLegend ? model.canonicalChoropleth : undefined;
    const locale = view.effectiveLocale, noData = source ? view.localize('noData') : '';
    if (source !== legend.source || locale !== legend.locale || noData !== legend.noData) {
      legend.source = source; legend.locale = locale; legend.noData = noData;
      legend.derivedLegend = source
        ? (loadedLayerEngine()?.buildDerivedChoroplethLegend(source, value => view.formatLocaleNumber(value), noData) ?? EMPTY_DERIVED_LEGEND)
        : EMPTY_DERIVED_LEGEND;
    }
    if (
      changed.has('activeMapStyle') &&
      !session.map &&
      session.library &&
      hasMapStyle(view.activeMapStyle)
    ) {
      if (!engine.webglReady) engine.webglReady = supportsWebGL2(this.host);
      view.failure = engine.webglReady ? undefined : 'webgl-unavailable';
      if (!engine.webglReady) {
        // Settle both barriers, as every other initialization failure does, so no caller waits forever.
        session.readiness.fail();
        session.controlsReadiness.fail();
        engine.initializationFailedControls = true;
        view.loading = false;
        view.announcements.announceAssertive(engine.failureMessage('webgl-unavailable'));
      } else {
        // The stylesheets may still be loading, or have failed before, when the style arrives.
        engine.admitConstruction();
      }
    }
  }
}
