import { loadLazyChildren } from '../../../internal/lazy-children.js';
import { writeAcceptedClipboardText } from '../../../internal/clipboard.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import { VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { OwnedMutationObserver } from '../../../internal/owned-observer.js';
import type { Feature } from 'geojson';
import {
  getOwnDataDescriptor,
  MISSING_OWN_DATA_DESCRIPTOR,
  readOwnArrayLength,
  UNSAFE_OWN_DATA_DESCRIPTOR,
} from '../../../internal/data-descriptors.js';
import { isKeyboardFocusEvent } from '../../../internal/focus-modality.js';
import { shouldIgnoreNavigationKey } from '../../../internal/list-navigation.js';
import type { MapLibreMapCapability } from './map-loader.js';
import { mapLayerHittable, queryMapHit, type MapHitRule } from './map-hit-test.js';
import { flattenedParentElement } from '../../../internal/composed-tree.js';
import { shadowFocusTarget } from '../../../internal/active-element.js';
import type { LyraMapFeatureOrigin } from './map-feature-state-router.js';
import { MapCursorOwner } from './map-cursor.js';
import { mapCoordinates, mapOwnValue } from './map-readers.js';
import type { CanonicalMapExternalLayer } from './map-data-layer-model.js';
import type { CanonicalMapDataLayer } from './map-data-layer-runtime.js';
import { isRuntimeArray } from './map-descriptor-values.js';
import { isFiniteCoordinate, wrapLongitude } from './map-fit.js';
import { ownerWindow } from './map-paint-color.js';
import type {
  LyraMapFeatureHit,
  LyraMapInteractionPosition,
  LyraMapInteractionDetail,
  LyraMapFeature,
  LyraMapPointerDetail,
  LyraMapPickDetail,
} from './map-types.js';
import type { MapHost, MapServices } from './map-session-context.js';

const MAX_FEATURE_COORDINATES = 100_000;

const GEOMETRY_TYPES = new Set(['Point', 'MultiPoint', 'LineString', 'MultiLineString', 'Polygon', 'MultiPolygon']);

/** A frozen copy of a peer geometry, or `null` when it is not usable GeoJSON or too large. */
function detachedGeometry(geometry: unknown): Feature['geometry'] | null {
  let budget = MAX_FEATURE_COORDINATES;
  // Containers are charged separately, so empty rings or members cannot allocate without bound
  // while a geometry of exactly the documented coordinate count still detaches.
  let containers = MAX_FEATURE_COORDINATES;
  /** Dense own elements: a hole, accessor or trap rejects the geometry instead of leaking `undefined`. */
  const elements = (value: unknown, map: (entry: unknown) => unknown, limit?: number): readonly unknown[] => {
    if (!isRuntimeArray(value) || --containers < 0) throw new TypeError('geometry');
    const length = readOwnArrayLength(value);
    if (length === undefined || (limit !== undefined && length > limit)) throw new TypeError('geometry');
    const copy: unknown[] = [];
    for (let index = 0; index < length; index += 1) {
      const descriptor = getOwnDataDescriptor(value, String(index));
      if (descriptor === MISSING_OWN_DATA_DESCRIPTOR || descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) throw new TypeError('geometry');
      copy.push(map(descriptor.value));
    }
    return Object.freeze(copy);
  };
  const positions = (value: unknown, depth: number): unknown => {
    if (depth === 0) {
      const length = isRuntimeArray(value) ? readOwnArrayLength(value) : undefined;
      if (length === undefined || length < 2 || length > 4 || (budget -= length) < 0) throw new TypeError('geometry');
      return elements(value, entry => {
        if (typeof entry !== 'number' || !Number.isFinite(entry)) throw new TypeError('geometry');
        return entry;
      });
    }
    return elements(value, entry => positions(entry, depth - 1));
  };
  const one = (value: unknown, nested: boolean): Feature['geometry'] => {
    const type = mapOwnValue(value, 'type') ?? (value as { type?: unknown } | null)?.type;
    if (type === 'GeometryCollection' && !nested) {
      const members = (value as { geometries?: unknown }).geometries;
      return Object.freeze({ type, geometries: elements(members, member => one(member, true)) }) as Feature['geometry'];
    }
    if (typeof type !== 'string' || !GEOMETRY_TYPES.has(type)) throw new TypeError('geometry');
    const depth = type === 'Point' ? 0 : type === 'MultiPoint' || type === 'LineString' ? 1
      : type === 'MultiPolygon' ? 3 : 2;
    return Object.freeze({ type, coordinates: positions((value as { coordinates?: unknown }).coordinates, depth) }) as Feature['geometry'];
  };
  try { return one(geometry, false); } catch { return null; }
}

function detachedMapFeature(raw: unknown, hit: LyraMapFeatureHit): LyraMapFeature {
  let geometry: unknown;
  try { geometry = (raw as { geometry?: unknown } | null)?.geometry; } catch { geometry = undefined; }
  return Object.freeze({ type: 'Feature', ...(hit.id === undefined ? {} : { id: hit.id }), properties: hit.properties,
    geometry: detachedGeometry(geometry) }) as LyraMapFeature;
}

export interface AppliedMapInteraction extends MapHitRule {
  readonly origin: LyraMapFeatureOrigin;
  readonly source: string;
  readonly sourceLayer?: string;
  readonly cluster?: boolean;
}

interface MapInteractionLookup {
  readonly rules: readonly AppliedMapInteraction[];
  readonly dataLayers: readonly CanonicalMapDataLayer[];
  readonly externalLayers: readonly CanonicalMapExternalLayer[];
  readonly byLayer: ReadonlyMap<string, AppliedMapInteraction>;
  readonly hitRules: readonly MapHitRule[];
  readonly zoomBySource: ReadonlyMap<string, { readonly minZoom: number; readonly maxZoom: number }>;
}

declare module './map-session-context.js' {
  interface MapServices { readonly pointer: MapPointerInteraction; }
}

type Session = Pick<MapServices, 'connection' | 'map' | 'styleLoaded' | 'anchors' | 'camera'
  | 'drawing' | 'layers' | 'model' | 'resources' | 'state' | 'view'>;

export class MapPointerInteraction {
  constructor(private readonly session: Session, private readonly host: MapHost) {}

  keyboardReadoutCanvas?: HTMLCanvasElement;
  hoverReadoutDescribed = false;
  #coordinateWriting = false;
  readonly pickGuard = new VetoWriteGuard();
  interactions: readonly AppliedMapInteraction[] = [];
  /** Per-layer lookups derived from the current `interactions` and committed data layers, rebuilt
   *  only when one of those arrays is replaced, so a pointer move does no linear scans. */
  #lookupCache?: MapInteractionLookup;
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

  /** Releases cached references to committed layer collections during map disposal. */
  clearLookupCache(): void {
    this.#lookupCache = undefined;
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
      this.dismissCoordinateMenu(); view.hoverReadout.clear();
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
    const cancel = (): void => { if (current()) { view.hoverReadout.clear(); drawing.cancel('pointercancel'); if (!drawing.controller?.active) { this.clearMapHover(); this.cursor.clear(); } } };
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
      if (!current() || !this.host.hoverReadoutFormatter || !isKeyboardFocusEvent(event)) return;
      this.keyboardReadoutCanvas = canvas;
      this.refreshKeyboardReadout(map!);
    };
    const blur = (): void => { this.keyboardReadoutCanvas = undefined; view.hoverReadout.clear(); };
    const dismiss = (event: KeyboardEvent): void => { if (event.key === 'Escape' && !shouldIgnoreNavigationKey(event)) blur(); };
    canvas.addEventListener('focus', inspect);
    canvas.addEventListener('blur', blur);
    canvas.addEventListener('keydown', dismiss);
    this.cleanup = () => { canvas.removeEventListener('pointercancel', cancel, true); canvas.removeEventListener('pointerdown', down, true);
      canvas.removeEventListener('click', click, true); canvas.removeEventListener('keydown', key);
      canvas.removeEventListener('focus', inspect); canvas.removeEventListener('blur', blur);
      canvas.removeEventListener('keydown', dismiss); blur(); };
  }

  refreshKeyboardReadout(map: MapLibreMapCapability): void {
    const host = this.host;
    const { view } = this.session;
    const canvas = this.keyboardReadoutCanvas;
    const formatter = this.host.hoverReadoutFormatter;
    if (!canvas || !formatter) return;
    view.hoverReadout.clear();
    void host.updateComplete.then(() => {
      if (this.session.map !== map || this.host.hoverReadoutFormatter !== formatter || this.keyboardReadoutCanvas !== canvas ||
        host.shadowRoot !== null && view.renderRoot === host.shadowRoot && shadowFocusTarget(host) !== canvas) return;
      try {
        const lngLat = mapCoordinates(map.getCenter());
        const point = lngLat && host.project(lngLat);
        if (point && lngLat) this.handleMapInteraction('inspect', {
          point: { x: point[0], y: point[1] }, lngLat: { lng: lngLat[0], lat: lngLat[1] },
        });
      } catch { /* The peer could not report a view center. */ }
    });
  }

  readonly #pointerFrame = new OwnedFrame(this.host);
  #pendingPointer?: LyraMapPointerDetail;
  /** An `lr-map-pointer-move` was reported since the last `lr-map-pointer-leave`. */
  #pointerInside = false;

  /** Queues one `lr-map-pointer-move` per animation frame, carrying the latest position. */
  schedulePointerReport(map: MapLibreMapCapability, event: unknown): void {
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

  /** Drops a queued pointer report and reports the leave of a pointer that was reported inside. */
  endPointerReports(emit = true): void {
    const { view } = this.session;
    view.hoverReadout.clear();
    this.#pointerFrame.cancel(); this.#pendingPointer = undefined;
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
    return { point: Object.freeze([px, py] as const), clientX: rect.left + container.clientLeft + px, clientY: rect.top + container.clientTop + py };
  }

  dismissCoordinateMenu(): void {
    const { view } = this.session;
    if (!view.coordinateTarget) return;
    view.coordinateTarget = undefined;
    this.#coordinateWriting = false;
    view.coordinateFeedback = '';
  }

  async #openCoordinateMenu(target: LyraMapInteractionDetail): Promise<void> {
    const { view } = this.session;
    let shown = false;
    try {
      await this.host.updateComplete;
      await loadLazyChildren('map', view.renderRoot);
      const menu = view.renderRoot.querySelector<HTMLElement & {
        updateComplete: Promise<boolean>;
        showAt(point: { x: number; y: number; contextElement: HTMLElement }, options: { returnFocusTo: HTMLElement }): void;
      }>('[data-coordinate-menu]');
      await menu?.updateComplete;
      if (view.coordinateTarget !== target || !this.host.coordinateMenu || !this.allowed() || typeof menu?.showAt !== 'function') return;
      const canvas = this.session.map?.getCanvas();
      if (!canvas) return;
      menu.showAt({ x: target.clientX, y: target.clientY, contextElement: canvas }, { returnFocusTo: canvas });
      shown = true;
    } catch {
      // A menu that could not load or open is dismissed below like one that was superseded.
    } finally {
      // Never strand an unopened menu target: its `lr-after-hide` would never arrive.
      if (!shown && view.coordinateTarget === target) this.dismissCoordinateMenu();
    }
  }

  async copyMapCoordinates(target: LyraMapInteractionDetail): Promise<void> {
    const { view } = this.session;
    if (this.#coordinateWriting) return;
    this.#coordinateWriting = true;
    const menu = view.renderRoot.querySelector<HTMLElement & { open: boolean }>('[data-coordinate-menu]');
    const accepted = (): boolean => !!menu?.open && this.host.coordinateMenu && this.host.isConnected &&
      view.coordinateTarget === target && !this.blocked();
    // The copied text stays locale-neutral (dot decimals) so it pastes into any coordinate field;
    // longitude is wrapped into [-180, 180] after the camera has crossed a world copy.
    const lngLat = Object.freeze([wrapLongitude(target.lngLat[0]), target.lngLat[1]] as const);
    const text = `${lngLat[1].toFixed(6)}, ${lngLat[0].toFixed(6)}`;
    const outcome = await writeAcceptedClipboardText(this.host.ownerDocument.defaultView, text, accepted);
    if (!outcome || !accepted()) return;
    this.#coordinateWriting = false;
    view.coordinateFeedback = view.localize(outcome.ok ? 'copiedToClipboard' : 'copyFailed');
    view.announcements.announcePolite(view.coordinateFeedback);
    view.emit('lr-map-coordinate-copy', Object.freeze({ lngLat, text, success: outcome.ok }));
  }

  handleMapInteraction(kind: 'click' | 'contextmenu' | 'mousemove' | 'inspect', event: { readonly point: unknown; readonly lngLat: unknown; readonly originalEvent?: unknown },
    trigger: 'pointer' | 'keyboard' = 'pointer'): void {
    const { view } = this.session;
    const previous = view.coordinateTarget;
    try {
      this.#dispatchMapInteraction(kind, event, trigger);
    } finally {
      if (previous && previous === view.coordinateTarget && (kind === 'click' || kind === 'contextmenu')) this.dismissCoordinateMenu();
    }
  }

  #interactionLookup(): MapInteractionLookup {
    const { layers } = this.session;
    const rules = this.interactions, dataLayers = layers.committedDataLayers, externalLayers = layers.committedExternalLayers;
    const cached = this.#lookupCache;
    if (cached && cached.rules === rules && cached.dataLayers === dataLayers && cached.externalLayers === externalLayers) return cached;
    const byLayer = new Map<string, AppliedMapInteraction>();
    for (const rule of rules) if (!byLayer.has(rule.layerId)) byLayer.set(rule.layerId, rule);
    // Data layers win over external layers for one source, matching their lookup order.
    const zoomBySource = new Map<string, { readonly minZoom: number; readonly maxZoom: number }>();
    for (const row of [...dataLayers, ...externalLayers]) if (!zoomBySource.has(row.sourceId)) zoomBySource.set(row.sourceId, row);
    const hitRules = Object.freeze(rules.map(({ layerId, owner, interactive, priority }) => ({ layerId, owner, interactive, priority })));
    return this.#lookupCache = Object.freeze({ rules, dataLayers, externalLayers, byLayer, hitRules, zoomBySource });
  }

  #dispatchMapInteraction(kind: 'click' | 'contextmenu' | 'mousemove' | 'inspect',
    event: { readonly point: unknown; readonly lngLat: unknown; readonly originalEvent?: unknown }, trigger: 'pointer' | 'keyboard'): void {
    const session = this.session;
    const { view, camera } = session;
    const drawing = session.drawing.controller;
    if (kind === 'click' && trigger === 'pointer' && (session.drawing.suppressDrawingClick || drawing?.consumeClick())) { session.drawing.suppressDrawingClick = false; return; }
    if (drawing?.dispatching) return;
    if (this.#queryingMap) { this.query++; return; }
    if (!this.allowed()) { view.hoverReadout.clear(); this.clearMapHover(); return; }
    const map = session.map!;
    const generation = this.generation, query = ++this.query, style = view.activeMapStyle;
    const current = (): boolean => session.map === map && generation === this.generation && query === this.query && style === view.activeMapStyle && this.allowed();
    let lngLat: readonly [number, number] | undefined;
    let hit: LyraMapFeatureHit | undefined, rule: AppliedMapInteraction | undefined, raw: Feature | undefined;
    this.#queryingMap = true;
    try {
      lngLat = mapCoordinates(mapOwnValue(event, 'lngLat'));
      if (!lngLat || !current()) { if (kind === 'mousemove') view.hoverReadout.clear(); return; }
      if (kind === 'click' && drawing?.active && !this.host.pickMode) { if (!drawing.editing) drawing.add(lngLat); return; }
      let features: unknown;
      const rules = this.interactions;
      const lookup = this.#interactionLookup();
      // A layer outside its zoom range, hidden or fully transparent cannot shadow a visible one.
      let zoom = Number.NaN;
      try { zoom = map.getZoom(); } catch { /* An unknown zoom keeps every layer eligible. */ }
      const result = queryMapHit({ getLayer: id => {
        const layer = map.getLayer(id);
        // Generated data-layer hit footprints are transparent by design; author layers are not.
        const rule = lookup.byLayer.get(id);
        const origin = rule?.origin;
        if (origin === 'data-layer' && Number.isFinite(zoom) && rule) {
          const row = lookup.zoomBySource.get(rule.source);
          if (row && (zoom < row.minZoom || zoom >= row.maxZoom)) return undefined;
        }
        return layer && mapLayerHittable(map, id, layer, zoom, origin === 'overlay' || origin === 'basemap') ? layer : undefined;
      }, queryRenderedFeatures: (point, options) => {
        features = map.queryRenderedFeatures([point.x, point.y], { layers: [...options.layers] }); return features;
      } }, mapOwnValue(event, 'point') as { readonly x: number; readonly y: number }, lookup.hitRules, { current });
      if (!current()) return;
      if (result.status !== 'hit' && result.status !== 'none') { if (kind === 'mousemove') view.hoverReadout.clear(); return; }
      if (result.status === 'hit') {
        rule = rules === lookup.rules ? lookup.byLayer.get(result.hit.layerId) : rules.find(row => row.layerId === result.hit.layerId); if (!rule) return;
        const native = result.hit;
        const target = native.id === undefined ? undefined : session.state.router.resolve({ origin: rule.origin, source: rule.source, id: native.id, ...(rule.sourceLayer ? { sourceLayer: rule.sourceLayer } : {}) });
        hit = Object.freeze({ layerId: native.layerId, origin: rule.origin, source: rule.source, properties: native.properties,
          ...(native.id === undefined ? {} : { id: native.id }), ...(rule.sourceLayer ? { sourceLayer: rule.sourceLayer } : {}), ...(target ? { target } : {}) });
        raw = mapOwnValue(features, String(result.featureIndex)) as Feature | undefined;
      }
      if (!current()) return;
    } finally { this.#queryingMap = false; }
    if (!lngLat) return;
    if (kind === 'mousemove' || kind === 'inspect') {
      const formatter = this.host.hoverReadoutFormatter, container = view.containerEl;
      if (formatter && container) {
        const point = mapOwnValue(event, 'point'), x = mapOwnValue(point, 'x'), y = mapOwnValue(point, 'y');
        if (!isFiniteCoordinate(x) || !isFiniteCoordinate(y)) view.hoverReadout.clear();
        else {
          const detail = Object.freeze({ lngLat: Object.freeze([wrapLongitude(lngLat[0]), lngLat[1]] as const),
            point: Object.freeze([x, y] as const), ...(hit ? { hit } : {}) });
          const readingCurrent = (): boolean => current() && this.host.hoverReadoutFormatter === formatter && view.containerEl === container;
          if (kind === 'inspect') view.hoverReadout.sample(container, formatter, detail, readingCurrent, true);
          else view.hoverReadout.queue(container, formatter, detail, readingCurrent);
        }
      }
      if (kind === 'inspect') return;
    }
    // The detached feature is built only for a detail that is dispatched, never per pointer move.
    const interaction = (): LyraMapInteractionDetail => Object.freeze({ lngLat, ...this.#interactionPosition(mapOwnValue(event, 'point')),
      ...(hit ? { hit, feature: detachedMapFeature(raw, hit) } : {}) });
    if (kind === 'mousemove') {
      const key = hit ? JSON.stringify([hit.origin, hit.source, hit.sourceLayer ?? null, hit.layerId, hit.id === undefined ? ['anonymous', query] : ['id', hit.id]]) : undefined;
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
        this.#coordinateWriting = false;
        view.coordinateTarget = detail;
        void this.#openCoordinateMenu(detail);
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
