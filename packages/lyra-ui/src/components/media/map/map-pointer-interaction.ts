import { requestThenCommit } from '../../../internal/request-commit.js';
import { VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { OwnedMutationObserver } from '../../../internal/owned-observer.js';
import type { Feature } from 'geojson';
import type { MapLibreMapCapability } from './map-loader.js';
import type { MapHitRule } from './map-hit-test.js';
import { flattenedParentElement } from '../../../internal/composed-tree.js';
import { layoutScale } from '../../../internal/layout-scale.js';
import type { LyraMapFeatureOrigin } from './map-feature-state-router.js';
import { MapCursorOwner } from './map-cursor.js';
import { mapCoordinates, mapOwnValue, ownerWindow } from './map-readers.js';
import { isFiniteCoordinate, wrapLongitude } from './map-fit.js';
import { loadedLayerEngine } from './map-layer-inputs.js';
import { loadCoordinateMenuModule, loadedHoverReadoutModule } from './map-presentation.js';
import type {
  LyraMapFeatureHit,
  LyraMapInteractionPosition,
  LyraMapInteractionDetail,
  LyraMapPointerDetail,
  LyraMapPickDetail,
} from './map-types.js';
import type { MapHost, MapServices } from './map-session-context.js';

export interface AppliedMapInteraction extends MapHitRule {
  readonly origin: LyraMapFeatureOrigin;
  readonly source: string;
  readonly sourceLayer?: string;
  readonly cluster?: boolean;
}

declare module './map-session-context.js' {
  interface MapServices { readonly pointer: MapPointerInteraction; }
}

type Session = Pick<MapServices, 'connection' | 'map' | 'pendingLoads' | 'styleGeneration' | 'styleLoaded'
  | 'anchors' | 'camera' | 'drawing' | 'engine' | 'fill' | 'layers' | 'model' | 'paint' | 'pointer'
  | 'readiness' | 'resources' | 'state' | 'symbols' | 'trackFeatureLoad' | 'trackUiLoad' | 'view'>;

export class MapPointerInteraction {
  constructor(private readonly session: Session, private readonly host: MapHost) {}

  keyboardReadoutCanvas?: HTMLCanvasElement;
  hoverReadoutDescribed = false;
  coordinateWriting = false;
  #coordinateMenuGeneration = 0;
  #pendingCoordinateTarget?: LyraMapInteractionDetail;
  #releaseCoordinateMenuLoad?: () => void;
  readonly pickGuard = new VetoWriteGuard();
  #interactions: readonly AppliedMapInteraction[] = [];
  get interactions(): readonly AppliedMapInteraction[] { return this.#interactions; }
  set interactions(rules: readonly AppliedMapInteraction[]) {
    this.#interactions = rules;
    this.clearLookupCache();
  }
  /** Cached per-layer lookup owned by the lazy hit-test engine. */
  lookupCache?: unknown;
  generation = 0;
  private query = 0;
  #queryingMap = false;
  hovered?: { readonly key: string; readonly detail: LyraMapInteractionDetail };
  readonly cursor = new MapCursorOwner();
  cleanup?: () => void;
  observer?: OwnedMutationObserver;

  allowed(): boolean {
    const { resources } = this.session;
    if (!this.host.isConnected || !this.session.map || !this.session.styleLoaded ||
      (resources.preparingFeatures && !resources.retainedOverlayInteractions) || this.host.isUpdatePending) return false;
    return !this.blocked();
  }

  blocked(): boolean {
    for (let node: Element | null = this.host; node; node = flattenedParentElement(node)) if (node.hasAttribute('inert') || node === this.host && node.hasAttribute('disabled')) return true;
    return false;
  }

  syncCursor(): void {
    const map = this.session.map, generation = this.generation;
    if (!map || !this.allowed()) { this.cursor.clear(); return; }
    try {
      const canvas = map.getCanvas();
      if (this.session.map !== map || generation !== this.generation || !this.allowed()) return;
      this.cursor.set(canvas, this.host.pickMode ? 'pick' : this.session.drawing.controller?.active ? 'drawing' : this.hovered ? 'hover' : undefined);
    } catch { if (this.session.map === map && generation === this.generation) this.cursor.clear(); }
  }

  /** Releases cached references to committed layer collections on rule replacement and map disposal. */
  clearLookupCache(): void {
    this.lookupCache = undefined;
  }

  stopObservingState(): void {
    const observer = this.observer;
    this.observer = undefined;
    observer?.disconnect();
  }

  /** Applies a changed `inert`/`disabled` ancestry: blocking retires drawing, hover and anchors. */
  applyState(current: () => boolean): void {
    const { view, anchors } = this.session;
    const blocked = this.blocked(), map = this.session.map;
    view.interactionBlocked = blocked;
    const unchanged = (): boolean => current() && this.session.map === map && this.blocked() === blocked;
    if (blocked) {
      this.dismissCoordinateMenu(); this.#discardPointerSample();
      this.session.drawing.cancel('disabled');
      if (!unchanged()) return;
      this.clearMapHover();
      if (!unchanged()) return;
      anchors.controller?.hide();
      if (!unchanged()) return;
      anchors.childAnchors?.hide();
    } else {
      this.syncCursor();
      if (unchanged()) anchors.scheduleSync();
    }
  }

  observeState(): void {
    this.stopObservingState();
    if (!this.host.isConnected) return;
    this.session.view.interactionBlocked = this.blocked();
    const current = (): boolean => this.host.isConnected && this.observer === observer;
    const observer = new OwnedMutationObserver(this.host, () => this.applyState(current));
    this.observer = observer;
    for (let node: Element | null = this.host; node; node = flattenedParentElement(node)) {
      observer.observe(node, { attributes: true, attributeFilter: ['inert', 'disabled'] });
    }
  }

  observeMapInteractions(canvas: HTMLCanvasElement): void {
    const host = this.host;
    const { view, drawing } = this.session;
    const map = this.session.map;
    const current = (): boolean => this.session.map === map && host.isConnected;
    const cancel = (): void => { if (current()) { this.#discardPointerSample(); drawing.cancel('pointercancel'); if (!drawing.controller?.active) { this.clearMapHover(); this.cursor.clear(); } } };
    const down = (): void => { drawing.suppressDrawingClick = false; };
    const click = (event: MouseEvent): void => { if (drawing.suppressDrawingClick) { drawing.suppressDrawingClick = false; event.preventDefault(); event.stopImmediatePropagation(); } };
    const key = (event: KeyboardEvent): void => {
      if (current() && host.coordinateMenu && !event.repeat && !event.isComposing && !event.defaultPrevented &&
        !event.ctrlKey && !event.altKey && !event.metaKey && (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))) {
        this.activateMapCenter('contextmenu', event);
        return;
      }
      if (!current() || !host.keyboardActivation || (event.key !== 'Enter' && event.key !== ' ') || event.repeat || event.isComposing || event.keyCode === 229 ||
        event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (host.pickMode || host.drawMode !== 'none' || drawing.controller?.active || !this.allowed()) return;
      event.preventDefault();
      this.activateMapCenter();
    };
    canvas.addEventListener('pointercancel', cancel, true);
    canvas.addEventListener('pointerdown', down, true); canvas.addEventListener('click', click, true);
    canvas.addEventListener('keydown', key);
    const inspect = (event: FocusEvent): void => {
      if (!current() || !this.host.hoverReadoutFormatter) return;
      loadedHoverReadoutModule()?.handleHoverReadoutFocus(this, this.session, this.host, map!, canvas, event);
    };
    const blur = (): void => { this.keyboardReadoutCanvas = undefined; view.hoverReadout?.clear(); };
    const dismiss = (event: KeyboardEvent): void => {
      loadedHoverReadoutModule()?.handleHoverReadoutKeydown(event, blur);
    };
    canvas.addEventListener('focus', inspect);
    canvas.addEventListener('blur', blur);
    canvas.addEventListener('keydown', dismiss);
    this.cleanup = () => { canvas.removeEventListener('pointercancel', cancel, true); canvas.removeEventListener('pointerdown', down, true);
      canvas.removeEventListener('click', click, true); canvas.removeEventListener('keydown', key);
      canvas.removeEventListener('focus', inspect); canvas.removeEventListener('blur', blur);
      canvas.removeEventListener('keydown', dismiss); blur(); };
  }

  refreshKeyboardReadout(map: MapLibreMapCapability): void {
    loadedHoverReadoutModule()?.refreshKeyboardReadout(this, this.session, this.host, map);
  }

  readonly #pointerFrame = new OwnedFrame(this.host);
  #pendingPointer?: LyraMapPointerDetail;
  /** An `lr-map-pointer-move` was reported since the last `lr-map-pointer-leave`. */
  #pointerInside = false;

  /** Queues one `lr-map-pointer-move` per animation frame, carrying the latest position. */
  schedulePointerReport(map: MapLibreMapCapability, event: unknown): void {
    if (this.blocked()) return;
    const lngLat = mapCoordinates(mapOwnValue(event, 'lngLat'));
    const point = mapOwnValue(event, 'point');
    const x = mapOwnValue(point, 'x'), y = mapOwnValue(point, 'y');
    if (!lngLat || !isFiniteCoordinate(x) || !isFiniteCoordinate(y)) return;
    this.#pendingPointer = Object.freeze({ lngLat: Object.freeze([wrapLongitude(lngLat[0]), lngLat[1]] as const), point: Object.freeze([x, y] as const) });
    if (this.#pointerFrame.pending) return;
    const report = (): void => {
      const detail = this.#pendingPointer; this.#pendingPointer = undefined;
      if (!detail || this.session.map !== map || !this.host.isConnected || this.blocked()) return;
      this.#pointerInside = true;
      this.session.view.emit('lr-map-pointer-move', detail);
    };
    const view = ownerWindow(this.host);
    if (!view || typeof view.requestAnimationFrame !== 'function') { report(); return; }
    this.#pointerFrame.schedule(report);
  }

  /** A cancelled sample must not reach the next frame, even if input resumes before paint. */
  #discardPointerSample(): void {
    this.#pointerFrame.cancel(); this.#pendingPointer = undefined;
    this.session.view.hoverReadout?.clear();
  }

  /** Drops a queued pointer report and reports the leave of a pointer that was reported inside. */
  endPointerReports(emit = true): void {
    const { view } = this.session;
    this.#discardPointerSample();
    const inside = this.#pointerInside; this.#pointerInside = false;
    if (inside && emit && this.host.isConnected) view.emit('lr-map-pointer-leave');
  }

  clearMapHover(): void {
    const previous = this.hovered; this.hovered = undefined; this.cursor.clear();
    if (previous && this.host.isConnected) this.session.view.emit('lr-map-feature-leave', previous.detail);
  }
  cancelMapPick = (): void => {
    if (!this.host.pickMode || this.blocked()) return;
    const map = this.session.map, generation = this.session.connection;
    const detail = Object.freeze({ source: 'control' } as const);
    requestThenCommit({
      guard: this.pickGuard, requestDetail: detail,
      emitRequest: (proposal, init: { cancelable: true }) => this.session.view.emit('lr-map-pick-cancel-request', proposal, init),
      commit: () => {
        if (!this.host.isConnected || this.session.connection !== generation || this.session.map !== map || this.blocked()) return;
        this.host.pickMode = false;
        this.clearMapHover();
        this.session.view.emit('lr-map-pick-cancel', detail);
      },
    });
  };
  pickMapCenter = (): void => {
    const map = this.session.map, generation = this.generation;
    if (!map || !this.host.pickMode || !this.allowed()) return;
    try {
      const lngLat = mapCoordinates(map.getCenter());
      if (!lngLat || this.session.map !== map || generation !== this.generation || !this.allowed()) return;
      const [x, y] = this.host.project(lngLat) ?? [];
      if (this.session.map !== map || generation !== this.generation || !this.host.pickMode || !this.allowed()) return;
      this.session.view.emit('lr-map-pick', Object.freeze({ lngLat, ...this.#interactionPosition({ x, y }), trigger: 'keyboard' } satisfies LyraMapPickDetail));
    } catch { /* An unavailable center does not produce a pick. */ }
  };

  /** A keyboard click at the camera centre, through the same hit query and dispatch as a pointer click. */
  private activateMapCenter(kind: 'click' | 'contextmenu' = 'click', originalEvent?: KeyboardEvent): void {
    const { view } = this.session;
    const map = this.session.map;
    if (!map) return;
    try {
      const lngLat = mapCoordinates(map.getCenter());
      if (!lngLat || this.session.map !== map) return;
      const point = map.project?.([lngLat[0], lngLat[1]]) as { readonly x?: unknown; readonly y?: unknown } | undefined;
      const x = point?.x, y = point?.y;
      if (this.session.map !== map || (kind === 'click' && (!isFiniteCoordinate(x) || !isFiniteCoordinate(y)))) return;
      const position = isFiniteCoordinate(x) && isFiniteCoordinate(y) ? { x, y } :
        { x: view.containerEl!.clientWidth / 2, y: view.containerEl!.clientHeight / 2 };
      this.handleMapInteraction(kind, { point: position, lngLat: { lng: lngLat[0], lat: lngLat[1] }, originalEvent }, 'keyboard');
    } catch { /* An unavailable centre does not produce a click. */ }
  }

  /** Container point and client coordinates of a native interaction point; the container centre
   *  stands in for a point the engine could not report. */
  #interactionPosition(point: unknown): LyraMapInteractionPosition {
    // Interactions only arrive from a constructed engine, which always has its container.
    const container = this.session.view.containerEl!, rect = container.getBoundingClientRect();
    let x = mapOwnValue(point, 'x'), y = mapOwnValue(point, 'y');
    if (!isFiniteCoordinate(x) || !isFiniteCoordinate(y)) { x = container.clientWidth / 2; y = container.clientHeight / 2; }
    const px = x as number, py = y as number;
    const { x: scaleX, y: scaleY } = layoutScale(container);
    return {
      point: Object.freeze([px, py] as const),
      clientX: rect.left + (container.clientLeft + px) * scaleX,
      clientY: rect.top + (container.clientTop + py) * scaleY,
    };
  }

  dismissCoordinateMenu(): void {
    const { view } = this.session;
    this.#coordinateMenuGeneration += 1;
    this.#pendingCoordinateTarget = undefined;
    const release = this.#releaseCoordinateMenuLoad;
    this.#releaseCoordinateMenuLoad = undefined;
    release?.();
    if (!view.coordinateTarget) return;
    view.coordinateTarget = undefined;
    this.coordinateWriting = false;
    view.coordinateFeedback = '';
  }

  async #openCoordinateMenu(target: LyraMapInteractionDetail, generation: number): Promise<void> {
    const isCurrent = (): boolean =>
      this.#coordinateMenuGeneration === generation && this.host.coordinateMenu && this.allowed();
    const prevRelease = this.#releaseCoordinateMenuLoad;
    let release!: () => void;
    const tracked = new Promise<void>((resolve) => { release = resolve; });
    this.#releaseCoordinateMenuLoad = release;
    prevRelease?.();
    this.session.trackUiLoad(tracked);
    let mod: Awaited<ReturnType<typeof loadCoordinateMenuModule>> | undefined;
    try {
      const loadedMod = await this.session.view.lazyPart('coordinate-menu', loadCoordinateMenuModule(), () => this.host.coordinateMenu, true);
      if (loadedMod && isCurrent()) {
        const prepared = await loadedMod.prepareCoordinateMenuElements(this.session, this.host, target, isCurrent);
        if (prepared) mod = loadedMod;
      }
    } finally {
      if (this.#releaseCoordinateMenuLoad === release) this.#releaseCoordinateMenuLoad = undefined;
      release();
    }
    if (!mod || !isCurrent()) {
      if (this.#pendingCoordinateTarget === target) this.#pendingCoordinateTarget = undefined;
      if (this.session.view.coordinateTarget === target) this.dismissCoordinateMenu();
      return;
    }
    this.#pendingCoordinateTarget = undefined;
    await mod.openCoordinateMenu(this.session, this.host, target);
  }

  handleMapInteraction(kind: 'click' | 'contextmenu' | 'mousemove' | 'inspect', event: { readonly point: unknown; readonly lngLat: unknown; readonly originalEvent?: unknown },
    trigger: 'pointer' | 'keyboard' = 'pointer'): void {
    const { view } = this.session;
    const previous = view.coordinateTarget;
    const previousPending = this.#pendingCoordinateTarget;
    const generation = this.#coordinateMenuGeneration;
    try {
      this.#dispatchMapInteraction(kind, event, trigger);
    } finally {
      if (
        (kind === 'click' || kind === 'contextmenu')
        && this.#coordinateMenuGeneration === generation
        && (previous !== undefined || previousPending !== undefined)
      ) {
        this.dismissCoordinateMenu();
      }
    }
  }

  #dispatchMapInteraction(kind: 'click' | 'contextmenu' | 'mousemove' | 'inspect',
    event: { readonly point: unknown; readonly lngLat: unknown; readonly originalEvent?: unknown }, trigger: 'pointer' | 'keyboard'): void {
    const session = this.session;
    const { view, camera } = session;
    const drawing = session.drawing.controller;
    if (kind === 'click' && trigger === 'pointer' && (session.drawing.suppressDrawingClick || drawing?.consumeClick())) { session.drawing.suppressDrawingClick = false; return; }
    if (drawing?.dispatching) return;
    if (this.#queryingMap) { this.query++; return; }
    if (!this.allowed()) { view.hoverReadout?.clear(); this.clearMapHover(); return; }
    const map = session.map!;
    const generation = this.generation, query = ++this.query, style = view.activeMapStyle;
    const current = (): boolean => session.map === map && generation === this.generation && query === this.query && style === view.activeMapStyle && this.allowed();
    let lngLat: readonly [number, number] | undefined;
    let hit: LyraMapFeatureHit | undefined, rule: AppliedMapInteraction | undefined, raw: Feature | undefined;
    const engine = this.interactions.length > 0 ? loadedLayerEngine() : undefined;
    this.#queryingMap = true;
    try {
      lngLat = mapCoordinates(mapOwnValue(event, 'lngLat'));
      if (!lngLat || !current()) { if (kind === 'mousemove') view.hoverReadout?.clear(); return; }
      if (kind === 'click' && drawing?.active && !this.host.pickMode) { if (!drawing.editing) drawing.add(lngLat); return; }
      if (engine && this.interactions.length > 0) {
        const outcome = engine.queryInteractionHit(session, map, this, mapOwnValue(event, 'point'), current);
        if (!current()) return;
        if (outcome.status === 'aborted') { if (kind === 'mousemove') view.hoverReadout?.clear(); return; }
        if (outcome.status === 'hit') {
          hit = outcome.hit;
          rule = outcome.rule;
          raw = outcome.raw;
        }
      }
      if (!current()) return;
    } finally { this.#queryingMap = false; }
    if (kind === 'mousemove' || kind === 'inspect') {
      if (this.host.hoverReadoutFormatter) {
        loadedHoverReadoutModule()?.sampleHoverReadout(session, this.host, kind, mapOwnValue(event, 'point'), lngLat, hit, current);
      }
      if (kind === 'inspect') return;
    }
    // The detached feature is built only for a detail that is dispatched, never per pointer move.
    const interaction = (): LyraMapInteractionDetail => Object.freeze({ lngLat, ...this.#interactionPosition(mapOwnValue(event, 'point')),
      ...(hit && engine ? { hit, feature: engine.detachedMapFeature(raw, hit) } : {}) });
    if (kind === 'mousemove') {
      const key = hit
        ? `${hit.origin}\x1f${hit.source}\x1f${hit.sourceLayer ?? ''}\x1f${hit.layerId}\x1f${
          hit.id === undefined ? `a:${query}` : typeof hit.id === 'number' ? `n:${hit.id}` : `s:${hit.id}`
        }`
        : undefined;
      if (key !== this.hovered?.key) {
        this.clearMapHover(); if (!current()) return;
        if (hit && key) { const detail = interaction(); this.hovered = { key, detail }; view.emit('lr-map-feature-enter', detail); }
      }
      if (current()) this.syncCursor(); return;
    }
    if (kind === 'contextmenu') {
      const detail = interaction();
      const request = view.emit('lr-map-contextmenu', detail, { cancelable: true });
      if (this.host.coordinateMenu && !request.defaultPrevented && current()) {
        const original = event.originalEvent as Event | undefined;
        original?.preventDefault?.();
        view.coordinateFeedback = '';
        this.coordinateWriting = false;
        view.coordinateTarget = undefined;
        const generation = ++this.#coordinateMenuGeneration;
        this.#pendingCoordinateTarget = detail;
        void this.#openCoordinateMenu(detail, generation);
      }
      return;
    }
    if (this.host.pickMode) { view.emit('lr-map-pick', Object.freeze({ ...interaction(), trigger: 'pointer' } satisfies LyraMapPickDetail)); return; }
    const clickToken = ++camera.clusterZoomToken;
    const origin = rule?.cluster ? 'cluster' : rule?.origin;
    const choropleth = session.model.canonicalChoropleth;
    const noData = origin === 'choropleth' && choropleth?.noData !== undefined && typeof hit?.properties[choropleth.field] !== 'number';
    view.emit('lr-map-click', { lngLat, ...this.#interactionPosition(mapOwnValue(event, 'point')), feature: raw, origin, sourceId: origin === 'choropleth' ? undefined : rule?.source,
      ...(rule?.sourceLayer ? { sourceLayer: rule.sourceLayer } : {}), ...(hit ? { hit, ...(hit.target ? { target: hit.target } : {}) } : {}), ...(noData ? { noData: true } : {}),
      ...(trigger === 'keyboard' ? { trigger } : {}) });
    if (origin === 'cluster' && rule && clickToken === camera.clusterZoomToken && current()) camera.zoomIntoCluster(rule.source, raw);
  }
}
