import { readCanvasRgba, resolveCanvasColor } from '../../../internal/canvas-color.js';
import { observeReducedMotion } from '../../../internal/motion-observer.js';
import { prefersReducedMotion } from '../../../internal/motion.js';
import type { MapLibreMapCapability } from './map-loader.js';
import { isMapSceneLayerHandle, loadMapSceneLayerRuntime } from '../../../internal/map-scene-layer-runtime.js';
import type { MapSceneLayerHandle, MapSceneLayerRuntime } from '../../../internal/map-scene-layer-runtime.js';
import type { ElevatedSceneLine } from './map-scene-elevated-lines.js';
import { createMapSceneLineLayer } from './map-scene-line-layer.js';
import type { SceneLineRequest } from './map-scene-line-layer.js';
import { sceneLineDataFrom, sceneLineGrounded, traceSceneLines } from './map-scene-lines.js';
import type { SceneLineObject } from './map-scene-lines.js';
import type { createMapSceneOwner, SceneAcceptedSnapshot } from './map-scene-owner.js';
import {
  buildSceneRenderInput,
  snapshotScenePresentation,
  snapshotSceneViewport,
} from './map-scene-render-input.js';
import type { SceneRenderInputHelpers } from './map-scene-owner-core.js';
import type { SceneRenderInput, SceneRenderPublication, SceneResolvedPresentation, SceneViewportInput } from './map-scene-render-contract.js';
import type { SceneDrawOutcome } from './map-scene-status.js';

export const sceneRenderInputHelpers: SceneRenderInputHelpers = {
  buildSceneRenderInput,
  snapshotScenePresentation,
  snapshotSceneViewport,
};

type SceneOwner = ReturnType<typeof createMapSceneOwner>;
type Rgba = readonly [number, number, number, number];

export interface MapSceneRenderBridge {
  dispose(): void;
  invalidateStyle(): void;
  setVisible(visible: boolean): void;
  requestFrame(): void;
}
export interface MapSceneBridgeRuntime {
  createSceneBridge(map: MapLibreMapCapability, host: {
    readonly signal: AbortSignal;
    isCurrent(): boolean;
    captureRenderInput(): SceneRenderInput;
    subscribeRenderInput(listener: () => void): () => void;
    onState(value: unknown): void;
    onError(code: unknown): void;
  }): MapSceneRenderBridge;
}
export interface MapSceneRenderController {
  sync(): void;
  refreshPresentation(): void;
  refreshAllocation(): void;
  invalidateStyle(): void;
  /** The current native style finished loading, including after a replacement. */
  styleReady(): void;
  /** What each renderer established for the current accepted revision. */
  captureOutcomes(): { readonly markers: SceneDrawOutcome; readonly lines: SceneDrawOutcome };
  dispose(): void;
}
type BridgeReport = { readonly revision: number; readonly outcome: SceneDrawOutcome };
interface ElevatedRuntime {
  readonly layers: MapSceneLayerRuntime;
  readonly lines: typeof import('./map-scene-elevated-lines.js');
}
interface ElevatedInstallation {
  readonly revision: number;
  readonly controller: AbortController;
  handle: MapSceneLayerHandle | undefined;
  outcome: SceneDrawOutcome;
}
/** Native layer identifier of the built-in elevated line renderer. */
export const SCENE_ELEVATED_LINE_LAYER = 'lr-scene-elevated-lines';
/** Marker glyphs render above elevated lines; see `@aceshooting/lyra-map/scene`. */
const MARKER_LAYER = /^scene-markers-\d+$/;

const isLine = (row: { readonly kind: string }): row is SceneLineObject => row.kind === 'path' || row.kind === 'arc';
function channel(value: number): number { return Math.round(Math.min(1, Math.max(0, value)) * 255); }
function terrainActive(map: MapLibreMapCapability): boolean {
  try { const terrain = map.getTerrain?.(); return terrain !== null && terrain !== undefined; } catch { return false; }
}
/** Both line renderers settle before the combined outcome does; a drawn approximation stays approximate. */
function combineLineOutcomes(flat: SceneDrawOutcome, elevated: SceneDrawOutcome): SceneDrawOutcome {
  if (flat.state === 'none') return elevated;
  if (elevated.state === 'none') return flat;
  if (flat.state === 'pending' || elevated.state === 'pending') return { state: 'pending' };
  if (flat.state === 'failed') return flat;
  if (elevated.state === 'failed') return elevated;
  return { state: 'drawn', approximate: Boolean(flat.approximate || elevated.approximate) };
}

/**
 * The device pixel ratio the native canvas actually allocates. The engine may uniformly lower the
 * requested ratio so the canvas fits its maximum size, or retain a higher backing store briefly
 * after a display DPR drop before resizing; a uniform backing ratio on both axes is accepted.
 */
function backingPixelRatio(width: number, height: number, backingWidth: number, backingHeight: number,
  requested: number): number | undefined {
  if (backingWidth === Math.round(width * requested) && backingHeight === Math.round(height * requested)) return requested;
  // Every ratio that rounds to each backing dimension, intersected across both axes.
  const low = Math.max((backingWidth - 0.5) / width, (backingHeight - 0.5) / height);
  const high = Math.min((backingWidth + 0.5) / width, (backingHeight + 0.5) / height);
  if (!(low < high) || high <= 0) return undefined;
  const direct = backingWidth / width;
  const ratio = direct >= low && direct < high ? direct : (low + high) / 2;
  return ratio > 0 && Number.isFinite(ratio) ? ratio : undefined;
}

/** Interprets a renderer-owned marker state report without trusting its shape. */
function bridgeReport(value: unknown): BridgeReport | undefined {
  try {
    if (value === null || typeof value !== 'object') return undefined;
    const state: unknown = Reflect.get(value, 'state'), revision: unknown = Reflect.get(value, 'acceptedSceneRevision');
    const code: unknown = Reflect.get(value, 'code');
    if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0) return undefined;
    if (state === 'installed') return { revision, outcome: { state: 'drawn' } };
    if (state === 'pending') return { revision, outcome: { state: 'pending' } };
    if (state === 'unavailable') return { revision, outcome: { state: 'failed',
      code: code === 'limit' ? 'limit' : code === 'context-lost' ? 'context-lost' : 'engine' } };
  } catch { /* A hostile report establishes nothing. */ }
  return undefined;
}

function resolvedColor(element: Element, expression: string): Rgba | undefined {
  const color = resolveCanvasColor(element, expression, '');
  if (!color) return undefined;
  const match = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)$/.exec(color);
  if (match) {
    const channels: Rgba = [Number(match[1]) / 255, Number(match[2]) / 255, Number(match[3]) / 255,
      match[4] === undefined ? 1 : Number(match[4])];
    if (channels.every(value => Number.isFinite(value) && value >= 0 && value <= 1)) return channels;
  }
  const pixel = readCanvasRgba(element.ownerDocument, color);
  return pixel && [pixel[0] / 255, pixel[1] / 255, pixel[2] / 255, pixel[3]];
}

/** One native installation; accepted intent and revision counters remain on the connection owner. */
export function createMapSceneRenderController(options: {
  readonly element: HTMLElement;
  readonly map: MapLibreMapCapability;
  readonly container: HTMLElement;
  readonly owner: SceneOwner;
  readonly accentToken: string;
  readonly loadBridge: () => Promise<MapSceneBridgeRuntime>;
  readonly isCurrent: () => boolean;
  /** Whether the native style currently accepts source and layer mutations. */
  readonly styleLoaded?: () => boolean;
  /** Called after an outcome from `captureOutcomes()` may have changed. */
  readonly onStatusChange?: () => void;
}): MapSceneRenderController {
  const { element, map, container, owner } = options;
  const document = element.ownerDocument, view = document.defaultView;
  const abort = new (view?.AbortController ?? AbortController)(), releases: (() => void)[] = [];
  let closed = false, intersecting = false, visibilityObserved = false, intersectionObserved = false;
  let allocationRead: object = {};
  let measured: SceneViewportInput | undefined;
  let bridge: MapSceneRenderBridge | undefined, visible: boolean | undefined;
  let loading = false, attemptedRevision: number | undefined;
  let preparing = false;
  let bridgeFailure: number | undefined, report: BridgeReport | undefined, markerContextLost = false;
  /** A renderer error other than context loss, for the accepted revision it was reported against. */
  let markerError: BridgeReport | undefined;
  /** Whether the last synchronization had marker demand; a new demand re-measures the allocation. */
  let markersDemanded = false, presentationUnavailable = false;
  /** A failed elevated installation is falling back to ground tracks on the next microtask. */
  let elevatedFallbackPending = false;
  /** Style replacements so far, and the one an elevated failure happened under. */
  let styleEpoch = 0, elevatedFailedEpoch = 0;
  let linesFor: SceneAcceptedSnapshot | undefined, lineColorsStale = true;
  let elevatedRuntime: ElevatedRuntime | undefined, elevatedLoading = false, elevatedWanted = false;
  let elevated: ElevatedInstallation | undefined, elevatedFailed: number | undefined, linesTerrain: boolean | undefined;

  function current(): boolean {
    return !closed && view !== null && element.isConnected && element.ownerDocument === document && options.isCurrent();
  }
  function demand(): boolean { return owner.captureAccepted().objects.some(row => row.kind === 'marker'); }
  function statusChanged(): void {
    if (!current()) return;
    try { options.onStatusChange?.(); } catch { /* Status observers cannot retire native rendering. */ }
  }
  const lines = createMapSceneLineLayer({ map, isCurrent: () => current(),
    styleLoaded: () => { try { return options.styleLoaded?.() ?? map.isStyleLoaded?.() === true; } catch { return false; } },
    changed: statusChanged });
  function retireElevated(): void {
    const previous = elevated;
    elevated = undefined;
    if (!previous) return;
    previous.controller.abort();
    try { previous.handle?.dispose(); } catch { /* Optional cleanup cannot retire flat lines. */ }
  }
  function linesInvalidated(): void {
    if (!current()) return;
    lineColorsStale = true; sync(); statusChanged();
  }
  function startElevatedRuntime(revision: number): void {
    if (elevatedLoading || elevatedRuntime !== undefined) return;
    elevatedLoading = true;
    void Promise.all([loadMapSceneLayerRuntime(), import('./map-scene-elevated-lines.js')]).then(
      ([layers, lines]) => { elevatedRuntime = { layers, lines }; },
      () => { elevatedFailed = revision; elevatedFailedEpoch = styleEpoch; },
    ).finally(() => { elevatedLoading = false; linesInvalidated(); });
  }
  function installElevated(runtime: ElevatedRuntime, revision: number, data: readonly ElevatedSceneLine[]): void {
    retireElevated();
    const installation: ElevatedInstallation = { revision, controller: new (view?.AbortController ?? AbortController)(),
      handle: undefined, outcome: { state: 'pending' } };
    elevated = installation;
    const fail = (): void => {
      if (elevated !== installation) return;
      elevatedFailed = revision; elevatedFailedEpoch = styleEpoch; retireElevated();
      // Fall back to ground tracks outside the native callback that reported the failure. Until
      // then the elevated lines stay pending rather than briefly reading as undrawn.
      elevatedFallbackPending = true;
      queueMicrotask(() => { elevatedFallbackPending = false; linesInvalidated(); });
    };
    let unclaimed: unknown;
    try {
      const styleLayers = map.getStyle?.()?.layers;
      const markerLayer = Array.isArray(styleLayers)
        ? styleLayers.find(layer => typeof layer?.id === 'string' && MARKER_LAYER.test(layer.id))?.id
        : undefined;
      const before = markerLayer && map.getLayer(markerLayer) ? markerLayer : undefined;
      const handle: unknown = unclaimed = runtime.layers.createSceneLayer(map,
        runtime.lines.createElevatedSceneLineLayer(SCENE_ELEVATED_LINE_LAYER, data, before), {
          signal: installation.controller.signal, reducedMotion: () => prefersReducedMotion(element),
          onState: (state, code) => {
            if (elevated !== installation || !current()) return;
            if (state === 'ready') installation.outcome = { state: 'drawn' };
            else if (state === 'loading') installation.outcome = { state: 'pending' };
            else if (code === 'context-lost') installation.outcome = { state: 'failed', code: 'context-lost' };
            else { fail(); return; }
            statusChanged();
          },
        });
      if (!isMapSceneLayerHandle(handle)) throw new TypeError('Map custom layers are unavailable');
      unclaimed = undefined;
      if (elevated !== installation) { handle.dispose(); return; }
      installation.handle = handle;
    } catch {
      if (typeof unclaimed === 'object' && unclaimed !== null) {
        try {
          const dispose: unknown = Reflect.get(unclaimed, 'dispose');
          if (typeof dispose === 'function') Reflect.apply(dispose, unclaimed, []);
        } catch { /* Failed cleanup must not prevent the ground-track fallback. */ }
      }
      fail();
    }
  }
  function syncLines(): void {
    if (!current()) return;
    const accepted = owner.captureAccepted();
    if (accepted === linesFor && !lineColorsStale) return;
    const objects = accepted.objects.filter(isLine), revision = accepted.acceptedSceneRevision;
    if (objects.length === 0) {
      linesFor = accepted; lineColorsStale = false; elevatedWanted = false; retireElevated(); lines.update(undefined); return;
    }
    const colors = new Map<string, string>(), rgbas = new Map<string, Rgba>(), resolved = new Map<string, Rgba | undefined>();
    let request: SceneLineRequest | undefined, exact: ElevatedSceneLine[] = [];
    const terrain = terrainActive(map);
    // Recomputed for every revision: a failure below leaves no elevated intent behind.
    elevatedWanted = false;
    try {
      for (const row of objects) {
        const expression = row.color ?? `var(${options.accentToken})`;
        if (!resolved.has(expression)) resolved.set(expression, resolvedColor(element, expression));
        if (!current() || owner.captureAccepted() !== accepted) return;
        const rgba = resolved.get(expression);
        if (!rgba) { request = { revision, failure: 'engine' }; break; }
        colors.set(row.id, `rgba(${channel(rgba[0])}, ${channel(rgba[1])}, ${channel(rgba[2])}, ${rgba[3]})`);
        rgbas.set(row.id, rgba);
      }
      const geometry = request ? undefined : traceSceneLines(objects);
      if (!request && !geometry) request = { revision, failure: 'limit' };
      if (!request && geometry) {
        // The flat layer drapes grounded lines exactly; everything else needs the custom 3D layer.
        const raised = objects.map(row => !sceneLineGrounded(row, terrain));
        elevatedWanted = raised.some(Boolean);
        const runtime = elevatedWanted && elevatedFailed !== revision ? elevatedRuntime : undefined;
        if (elevatedWanted && elevatedRuntime === undefined && elevatedFailed !== revision) startElevatedRuntime(revision);
        const flat: SceneLineObject[] = [], flatGeometry: typeof geometry[number][] = [];
        objects.forEach((row, index) => {
          if (runtime && raised[index]) {
            const rgba = rgbas.get(row.id)!;
            exact.push({ id: row.id, coordinates: geometry[index]!.coordinates, terrain: geometry[index]!.terrain,
              rgba: [rgba[0], rgba[1], rgba[2], rgba[3] * row.opacity], width: row.width });
          } else { flat.push(row); flatGeometry.push(geometry[index]!); }
        });
        if (flat.length) {
          const data = sceneLineDataFrom(flat, flatGeometry, colors);
          request = data ? { revision, objects: flat, data } : { revision, failure: 'engine' };
        }
      }
    } catch { request = { revision, failure: 'engine' }; exact = []; }
    if (!current() || owner.captureAccepted() !== accepted) return;
    linesFor = accepted; lineColorsStale = false; linesTerrain = terrain;
    if (request && 'failure' in request) { exact = []; elevatedWanted = false; }
    if (exact.length && elevatedRuntime) installElevated(elevatedRuntime, revision, exact);
    else retireElevated();
    lines.update(request);
  }
  function elevatedOutcome(revision: number): SceneDrawOutcome {
    if (!elevatedWanted) return { state: 'none' };
    if (elevatedFallbackPending) return { state: 'pending' };
    if (elevated) return elevated.revision === revision ? elevated.outcome : { state: 'pending' };
    // Unloaded runtime keeps the scene loading; an unavailable or failed renderer leaves ground tracks.
    return elevatedRuntime === undefined && elevatedFailed !== revision ? { state: 'pending' } : { state: 'none' };
  }
  function markerOutcome(revision: number): SceneDrawOutcome {
    if (!demand()) return { state: 'none' };
    if (bridgeFailure === revision) return { state: 'failed', code: 'engine' };
    // Unresolvable marker colors make the presentation unavailable; no renderer can draw it.
    const publication = owner.captureRenderPublication();
    if (publication.phase === 'unavailable' && publication.accepted.acceptedSceneRevision === revision) {
      return { state: 'failed', code: 'engine' };
    }
    if (markerContextLost) return { state: 'failed', code: 'context-lost' };
    const reported: SceneDrawOutcome = report?.revision === revision ? report.outcome : { state: 'pending' };
    // A drawn installation survives a later transient error; only pending markers settle on one.
    return reported.state === 'pending' && markerError?.revision === revision ? markerError.outcome : reported;
  }
  function keep(release: () => void): void {
    if (!current()) { try { release(); } catch { /* Retire an observer acquired during reentry. */ } }
    else releases.push(release);
  }
  function syncVisibility(): void {
    if (!current() || !bridge) return;
    const publication = owner.captureRenderPublication();
    const next = visibilityObserved && intersectionObserved && intersecting && document.visibilityState !== 'hidden' && !document.hidden &&
      publication.phase === 'resolved' && publication.input.allocation !== undefined && demand();
    if (visible === next) return;
    visible = next;
    try { bridge.setVisible(next); } catch { /* A failed optional renderer does not retire the basemap. */ }
  }
  function preparePublication(expected: SceneRenderPublication): void {
    try {
      const colors = new Map<string, Rgba>();
      const markers: { id: string; rgba: Rgba }[] = [];
      for (const row of expected.accepted.objects) {
        if (row.kind !== 'marker') continue;
        const expression = row.color ?? `var(${options.accentToken})`;
        let rgba = colors.get(expression);
        if (!rgba) {
          rgba = resolvedColor(element, expression);
          if (!rgba) { if (current()) owner.failPresentation(expected); return; }
          colors.set(expression, rgba);
        }
        if (!current() || owner.captureRenderPublication() !== expected) return;
        markers.push({ id: row.id, rgba });
      }
      const presentation: SceneResolvedPresentation = { markers, reducedMotion: prefersReducedMotion(element) };
      if (current()) owner.commitPresentation(expected, presentation);
    } catch {
      if (current()) owner.failPresentation(expected);
    }
  }
  function prepare(): void {
    if (!current() || preparing) return;
    preparing = true;
    try {
      // Reentrant reads can consume a subscriber's newer baseline before this preparation exits.
      // Drain that pending publication synchronously, with a bound against hostile read loops.
      for (let pass = 0; pass < 32 && current(); pass++) {
        const expected = owner.captureRenderPublication();
        if (expected.phase !== 'pending') return;
        preparePublication(expected);
        if (owner.captureRenderPublication() === expected) return;
      }
      if (current()) owner.failPresentation(owner.captureRenderPublication());
    } finally { preparing = false; }
  }
  function refreshAllocation(): void {
    if (!current() || !demand()) return;
    markersDemanded = true;
    const attempt = {}; allocationRead = attempt;
    const active = () => current() && allocationRead === attempt;
    let allocation: SceneViewportInput | undefined;
    try {
      const getContainer = map.getContainer; if (!active()) return;
      const getCanvas = map.getCanvas; if (!active()) return;
      const getPixelRatio = map.getPixelRatio; if (!active()) return;
      const getPadding = map.getPadding; if (!active()) return;
      if (typeof getContainer === 'function' && typeof getCanvas === 'function' &&
        typeof getPixelRatio === 'function' && typeof getPadding === 'function') {
        const nativeContainer = getContainer.call(map); if (!active()) return;
        const canvas = getCanvas.call(map); if (!active()) return;
        const width = nativeContainer.clientWidth; if (!active()) return;
        const height = nativeContainer.clientHeight; if (!active()) return;
        const pixelRatio = getPixelRatio.call(map); if (!active()) return;
        const padding = getPadding.call(map); if (!active()) return;
        const top = padding.top; if (!active()) return;
        const right = padding.right; if (!active()) return;
        const bottom = padding.bottom; if (!active()) return;
        const left = padding.left; if (!active()) return;
        const backingWidth = canvas.width; if (!active()) return;
        const backingHeight = canvas.height; if (!active()) return;
        const sameContainer = map.getContainer?.() === nativeContainer; if (!active()) return;
        const sameCanvas = map.getCanvas() === canvas; if (!active()) return;
        const sameWidth = nativeContainer.clientWidth === width; if (!active()) return;
        const sameHeight = nativeContainer.clientHeight === height; if (!active()) return;
        const sameBackingWidth = canvas.width === backingWidth; if (!active()) return;
        const sameBackingHeight = canvas.height === backingHeight; if (!active()) return;
        if (sameContainer && sameCanvas && sameWidth && sameHeight && sameBackingWidth && sameBackingHeight &&
          nativeContainer === container && nativeContainer.ownerDocument === document && canvas.ownerDocument === document &&
          Number.isSafeInteger(width) && width > 0 && Number.isSafeInteger(height) && height > 0 &&
          Number.isFinite(pixelRatio) && pixelRatio > 0 && Number.isSafeInteger(backingWidth) && backingWidth > 0 &&
          Number.isSafeInteger(backingHeight) && backingHeight > 0 &&
          [top, right, bottom, left].every(value => Number.isFinite(value) && value >= 0)) {
          const effective = backingPixelRatio(width, height, backingWidth, backingHeight, pixelRatio);
          if (effective !== undefined) allocation = { width, height, pixelRatio: effective, padding: { top, right, bottom, left } };
        }
      }
    } catch { /* Missing or failed public capabilities do not authorize an allocation. */ }
    if (!active()) return;
    measured = allocation;
    owner.setViewport(allocation);
    if (active()) syncVisibility();
  }
  /**
   * Camera movement changes the allocation only through animated padding; size and pixel ratio
   * change through resize events and the element's own observers. A move whose padding matches the last
   * measurement therefore skips the container and canvas layout reads.
   */
  function refreshMovedAllocation(): void {
    const previous = measured;
    if (previous && current()) {
      try {
        const padding = map.getPadding?.();
        if (padding && padding.top === previous.padding.top && padding.right === previous.padding.right &&
          padding.bottom === previous.padding.bottom && padding.left === previous.padding.left) return;
      } catch { /* A failed padding read falls back to the full measurement. */ }
    }
    refreshAllocation();
  }
  function startBridge(): void {
    if (!current() || !demand() || bridge || loading) return;
    const revision = owner.captureAccepted().acceptedSceneRevision;
    if (attemptedRevision === revision) return;
    attemptedRevision = revision; loading = true;
    void options.loadBridge().then(runtime => {
      if (!current() || !demand()) return;
      let candidate: MapSceneRenderBridge | undefined;
      try {
        const created = runtime.createSceneBridge(map, {
          signal: abort.signal, isCurrent: current,
          captureRenderInput: () => owner.captureRenderPublication().input,
          subscribeRenderInput: listener => owner.subscribeRenderPublication(listener),
          // Revisioned installation reports establish installed markers, never visible pixels.
          onState: value => {
            const next = current() && bridge === created ? bridgeReport(value) : undefined;
            if (!next || !current() || bridge !== created ||
              next.revision !== owner.captureAccepted().acceptedSceneRevision) return;
            report = next;
            // Any settled report other than a context loss ends the loss and earlier errors.
            if (!(next.outcome.state === 'failed' && next.outcome.code === 'context-lost')) markerContextLost = false;
            // A report postdates any error raised before it.
            markerError = undefined;
            statusChanged();
          },
          onError: code => {
            if (!current() || bridge !== created) return;
            if (code === 'context-lost') markerContextLost = true;
            // An installation that fails after reporting pending publishes no further state, so its
            // limit or engine error settles the pending markers. Cleanup ('render') errors do not.
            else if (code === 'limit' || code === 'engine') {
              markerError = { revision: owner.captureAccepted().acceptedSceneRevision,
                outcome: { state: 'failed', code } };
            } else return;
            statusChanged();
          },
        });
        candidate = created;
        if (!created || !['dispose', 'invalidateStyle', 'setVisible', 'requestFrame'].every(name =>
          typeof Reflect.get(created, name) === 'function')) throw new TypeError('Map scene renderer unavailable');
        if (!current() || !demand()) { created.dispose(); return; }
        bridge = created; visible = undefined; syncVisibility();
      } catch {
        try { candidate?.dispose(); } catch { /* Best-effort cleanup of a failed optional factory. */ }
        if (current()) { bridgeFailure = revision; statusChanged(); }
      }
    }, () => { if (current()) { bridgeFailure = revision; statusChanged(); } }).finally(() => {
      loading = false;
      if (current() && owner.captureAccepted().acceptedSceneRevision !== attemptedRevision) startBridge();
    });
  }
  /** Line-only intent keeps this installation but retires marker rendering. */
  function retireBridge(): void {
    const previous = bridge;
    if (!previous || demand()) return;
    bridge = undefined; visible = undefined; report = undefined; markerContextLost = false; markerError = undefined;
    attemptedRevision = undefined;
    try { previous.dispose(); } catch { /* Optional cleanup cannot retire line rendering. */ }
  }
  function sync(): void {
    if (!current()) return;
    retireBridge();
    // Markers arriving after a line-only scene need the allocation the line-only state never read.
    if (!demand()) markersDemanded = false;
    else if (!markersDemanded) { markersDemanded = true; refreshAllocation(); if (!current()) return; }
    prepare();
    const unavailable = owner.captureRenderPublication().phase === 'unavailable';
    if (unavailable !== presentationUnavailable) { presentationUnavailable = unavailable; statusChanged(); if (!current()) return; }
    syncVisibility(); startBridge(); syncLines();
  }
  function refreshPresentation(): void {
    if (!current()) return;
    lineColorsStale = true;
    if (demand()) owner.invalidatePresentation();
    sync();
  }
  function dispose(): void {
    if (closed) return;
    closed = true; allocationRead = {};
    const previous = bridge; bridge = undefined;
    for (const release of releases.splice(0)) {
      try { release(); } catch { /* Release independent observations even if one peer refuses. */ }
    }
    abort.abort();
    try { previous?.dispose(); } catch { /* Optional cleanup cannot prevent native map removal. */ }
    retireElevated();
    lines.dispose();
  }

  keep(owner.subscribeRenderPublication(sync));
  for (const [event, listener] of [['move', refreshMovedAllocation], ['resize', refreshAllocation]] as const) {
    try { keep(() => { map.off?.(event, listener); }); if (current()) {
      Reflect.apply(map.on, map, [event, listener]);
      if (!current()) map.off?.(event, listener);
    } }
    catch { /* Other allocation notifications may still establish current dimensions. */ }
  }
  try {
    const Observer = view?.IntersectionObserver;
    if (Observer) {
      const observer = new Observer(entries => {
        if (!current()) return;
        for (const entry of entries) if (entry.target === container) intersecting = entry.isIntersecting;
        syncVisibility();
      });
      keep(() => observer.disconnect());
      if (current()) { observer.observe(container); intersectionObserved = current(); }
    }
  } catch { intersecting = false; }
  keep(() => document.removeEventListener('visibilitychange', syncVisibility));
  try { if (current()) {
    document.addEventListener('visibilitychange', syncVisibility); visibilityObserved = current();
  } }
  catch { intersecting = false; }
  try { keep(observeReducedMotion(element, refreshPresentation)); } catch { /* Motion is also read on presentation refresh. */ }
  const terrainChanged = (): void => { if (current() && linesTerrain !== undefined && terrainActive(map) !== linesTerrain) linesInvalidated(); };
  try {
    keep(() => { map.off?.('terrain' as never, terrainChanged); });
    if (current()) {
      Reflect.apply(map.on, map, ['terrain', terrainChanged]);
      // A subscription that reentered disposal was attached after its release already ran.
      if (!current()) map.off?.('terrain' as never, terrainChanged);
    }
  } catch { /* Terrain is also read on every line synchronization. */ }
  refreshAllocation(); sync();
  return { sync, refreshPresentation, refreshAllocation,
    invalidateStyle() {
      if (!current()) return;
      styleEpoch++;
      try { bridge?.invalidateStyle(); } catch { /* The native owner remains authoritative. */ }
      try { elevated?.handle?.invalidateStyle(); } catch { /* The elevated renderer reinstalls on its own style load. */ }
      // The replaced style removed the elevated layer; it is drawn again only once it reports ready.
      const elevatedWasDrawn = elevated?.outcome.state === 'drawn';
      if (elevated && elevatedWasDrawn) elevated.outcome = { state: 'pending' };
      lines.invalidateStyle();
      if (elevatedWasDrawn) statusChanged();
    },
    styleReady() {
      if (!current()) return;
      try { elevated?.handle?.styleReady(); } catch { /* The elevated renderer reinstalls on its own style load. */ }
      lines.styleReady();
      // A replacement style is a fresh chance for an elevated renderer that failed under an earlier one.
      if (elevatedFailed !== undefined && elevatedFailedEpoch < styleEpoch && current()) {
        elevatedFailed = undefined; linesInvalidated();
      }
    },
    captureOutcomes() {
      const revision = owner.captureAccepted().acceptedSceneRevision, captured = lines.capture();
      const flat = captured.revision === revision || captured.outcome.state === 'none' ? captured.outcome : { state: 'pending' } as const;
      return { markers: markerOutcome(revision), lines: combineLineOutcomes(flat, elevatedOutcome(revision)) };
    },
    dispose };
}
