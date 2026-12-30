import type { Feature } from 'geojson';
import { SnapshotProperty } from '../../../internal/collection-source-tracker.js';
import { literalSetConverter } from '../../../internal/converters.js';
import { awaitLazyChildren } from '../../../internal/lazy-children.js';
import { LazyPartFailures } from '../../../internal/lazy-part-failures.js';
import { ThemeWatcher } from '../../../internal/theme-watcher.js';
import type { LyraEmitArgs, LyraEmittedEvent } from '../../../internal/lyra-element.js';
import type { AnnouncementSinkController } from '../../../internal/announcer.js';
import type { HostDescriptionController } from '../../../internal/aria-controls.js';
import type { LyraMapStyleSpecification } from './map-empty-style.js';
import type { MapHoverReadout } from './map-hover-readout.js';
import type { LyraMapLayerChangeDetail } from './map-layers-control.js';
import type { loadMaplibre } from './map-loader.js';
import type { NormalizedMapControlOptions } from './map-control-options.js';
import type { LyraMapDrawingMode, MapDrawingError } from './map-drawing.js';
import { EMPTY_LEGEND_GRADIENT_TICKS, EMPTY_MAP_LEGEND } from './map-legend-model.js';
import { loadedHoverReadoutModule, loadHoverReadoutModule } from './map-presentation.js';
import { ownerWindow } from './map-readers.js';
import { snapshotMapStyle } from './map-style-input.js';
import type {
  LyraMapAnchorCloseAppearance,
  LyraMapAnchorCloseDetail,
  LyraMapAnchorDisconnectDetail,
  LyraMapAttributionToggleDetail,
  LyraMapCameraInterruptDetail,
  LyraMapCoordinateCopyDetail,
  LyraMapDrawingCancelDetail,
  LyraMapDrawingCompleteBehavior,
  LyraMapDrawingFinishBehavior,
  LyraMapDrawingSnapshot,
  LyraMapDrawingVertexEndDetail,
  LyraMapEngine,
  LyraMapFeatureHit,
  LyraMapFeatureOrigin,
  LyraMapGeolocateDetail,
  LyraMapGeolocateErrorDetail,
  LyraMapGeolocateOutOfBoundsDetail,
  LyraMapHashFormat,
  LyraMapHoverReadoutDetail,
  LyraMapImageExportErrorDetail,
  LyraMapInteractionDetail,
  LyraMapInteractionPosition,
  LyraMapLegendClearance,
  LyraMapLegendControlRole,
  LyraMapLegendFlow,
  LyraMapLegendPanelToggleDetail,
  LyraMapLegendPlacement,
  LyraMapLegendProjection,
  LyraMapLegendToggleDetail,
  LyraMapMarkerActivationDetail,
  LyraMapMoveDetail,
  LyraMapPickDetail,
  LyraMapPlaybackProgressDetail,
  LyraMapPointerDetail,
  LyraMapProjectionChangeDetail,
  LyraMapReadinessDetail,
  LyraMapResolvedFeatureStateTarget,
  LyraMapSceneActivateDetail,
  LyraMapSceneStateDetail,
  LyraMapTerrainChangeDetail,
  LyraMapViewChangeDetail,
} from './map-types.js';

interface MapViewEventMap {
  'lr-map-scene-state': CustomEvent<LyraMapSceneStateDetail>;
  'lr-map-scene-activate': CustomEvent<LyraMapSceneActivateDetail>;
  'lr-map-projection-change': CustomEvent<LyraMapProjectionChangeDetail>;
  'lr-map-terrain-change': CustomEvent<LyraMapTerrainChangeDetail>;
  'lr-map-camera-interrupt': CustomEvent<LyraMapCameraInterruptDetail>;
  'lr-map-projection-change-request': CustomEvent<LyraMapProjectionChangeDetail>;
  'lr-map-terrain-change-request': CustomEvent<LyraMapTerrainChangeDetail>;
  'lr-map-pick-cancel-request': CustomEvent<Readonly<{ source: 'control' }>>;
  'lr-map-pick-cancel': CustomEvent<Readonly<{ source: 'control' }>>;
  'lr-map-anchor-disconnect': CustomEvent<LyraMapAnchorDisconnectDetail>;
  'lr-map-anchor-close-request': CustomEvent<LyraMapAnchorCloseDetail>;
  'lr-map-anchor-close': CustomEvent<LyraMapAnchorCloseDetail>;
  'lr-map-draw-start': CustomEvent<LyraMapDrawingSnapshot>;
  'lr-map-draw-change': CustomEvent<LyraMapDrawingSnapshot>;
  'lr-map-draw-complete': CustomEvent<LyraMapDrawingSnapshot>;
  'lr-map-draw-cancel': CustomEvent<LyraMapDrawingCancelDetail>;
  'lr-map-draw-vertex-end': CustomEvent<LyraMapDrawingVertexEndDetail>;
  'lr-map-feature-enter': CustomEvent<LyraMapInteractionDetail>;
  'lr-map-feature-leave': CustomEvent<LyraMapInteractionDetail>;
  'lr-map-pointer-move': CustomEvent<LyraMapPointerDetail>;
  'lr-map-pointer-leave': CustomEvent<null>;
  'lr-map-coordinate-copy': CustomEvent<LyraMapCoordinateCopyDetail>;
  'lr-map-contextmenu': CustomEvent<LyraMapInteractionDetail>;
  'lr-map-pick': CustomEvent<LyraMapPickDetail>;
  'lr-map-playback-progress': CustomEvent<LyraMapPlaybackProgressDetail>;
  'lr-map-playback-ended': CustomEvent<LyraMapPlaybackProgressDetail>;
  'lr-map-load': CustomEvent<null>;
  'lr-map-geolocate': CustomEvent<LyraMapGeolocateDetail>;
  'lr-map-geolocate-error': CustomEvent<LyraMapGeolocateErrorDetail>;
  'lr-map-geolocate-out-of-bounds': CustomEvent<LyraMapGeolocateOutOfBoundsDetail>;
  'lr-map-attribution-toggle': CustomEvent<LyraMapAttributionToggleDetail>;
  'lr-map-export-error': CustomEvent<LyraMapImageExportErrorDetail>;
  'lr-map-style-load': CustomEvent<LyraMapReadinessDetail>;
  'lr-map-idle': CustomEvent<LyraMapReadinessDetail>;
  'lr-map-marker-activate': CustomEvent<LyraMapMarkerActivationDetail>;
  'lr-map-legend-toggle-request': CustomEvent<LyraMapLegendToggleDetail>;
  'lr-map-layer-change': CustomEvent<LyraMapLayerChangeDetail>;
  'lr-map-legend-panel-toggle-request': CustomEvent<LyraMapLegendPanelToggleDetail>;
  'lr-map-view-change': CustomEvent<LyraMapViewChangeDetail>;
  'lr-map-move': CustomEvent<LyraMapMoveDetail>;
  'lr-map-click': CustomEvent<LyraMapInteractionPosition & {
    readonly lngLat: readonly [number, number];
    readonly feature: Feature | undefined;
    readonly origin: LyraMapFeatureOrigin | 'cluster' | undefined;
    readonly hit?: LyraMapFeatureHit;
    readonly target?: LyraMapResolvedFeatureStateTarget;
    readonly sourceId: string | undefined;
    readonly sourceLayer?: string;
    readonly noData?: true;
    readonly trigger?: 'keyboard';
  }>;
}

export type MapFailureReason =
  | 'missing-peer'
  | 'style-required'
  | 'webgl-unavailable'
  | 'initialization-failed';

export const DRAW_MODE = literalSetConverter<LyraMapDrawingMode>(['none', 'line', 'polygon'], 'none');
export const DRAWING_COMPLETE_BEHAVIOR = literalSetConverter<LyraMapDrawingCompleteBehavior>(['clear', 'edit'], 'clear');
export const DRAWING_FINISH_BEHAVIOR = literalSetConverter<LyraMapDrawingFinishBehavior>(['clear', 'keep'], 'clear');
export const HASH_FORMAT = literalSetConverter<LyraMapHashFormat>(['named', 'unnamed'], 'named');
export const MAP_ENGINE = literalSetConverter<LyraMapEngine>(['modular', 'maplibre'], 'modular');
export const LEGEND_CLEARANCE = literalSetConverter<LyraMapLegendClearance>(['row', 'corner', 'none'], 'row');
export const ANCHOR_CLOSE_APPEARANCE = literalSetConverter<LyraMapAnchorCloseAppearance>(['text', 'icon'], 'text');
export const LEGEND_FLOW = literalSetConverter<LyraMapLegendFlow>(['row', 'column'], 'row');
export const LEGEND_PLACEMENT = literalSetConverter<LyraMapLegendPlacement>(
  ['top', 'bottom', 'start', 'end', 'top-start', 'top-end', 'bottom-start', 'bottom-end'],
  'bottom-start',
);
export const LEGEND_CONTROL_ROLE = literalSetConverter<LyraMapLegendControlRole>(['button', 'checkbox'], 'button');

const EMPTY_MAP_LEGEND_PROJECTION: LyraMapLegendProjection = Object.freeze({
  inputCount: 0,
  renderedCount: 0,
  omittedCount: 0,
  truncatedLabelCount: 0,
  truncated: false,
});

export const EMPTY_LEGEND_STATE = Object.freeze({
  entries: EMPTY_MAP_LEGEND,
  projection: EMPTY_MAP_LEGEND_PROJECTION,
  grouped: false,
});

export const EMPTY_LEGEND_GRADIENT: readonly (readonly [number, string])[] = Object.freeze([]);

export const EMPTY_GRADIENT_TICKS_STATE = Object.freeze({
  ticks: EMPTY_LEGEND_GRADIENT_TICKS,
  assigned: false,
});

/** The engine's own default zoom limits, used when neither `minZoom` nor `maxZoom` is usable. */
export const DEFAULT_ZOOM_LIMITS: readonly [number, number] = Object.freeze([0, 22] as const);

export type MapHashIssue = 'mapHashConflict' | 'mapHashInvalid' | 'mapControlUnavailable';
export type MapControlIssue =
  | 'mapControlUnavailable'
  | 'mapGeolocatePermissionDenied'
  | 'mapGeolocatePositionUnavailable'
  | 'mapGeolocateTimeout'
  | 'mapGeolocateError'
  | 'mapGeolocateOutOfBounds';

const ALWAYS_CHANGED = Object.freeze({ hasChanged: () => true });

export interface MapViewStateHost {
  requestUpdate(name?: PropertyKey, oldValue?: unknown, options?: { hasChanged?: () => boolean }): void;
}

export type MapViewEmit = <K extends keyof MapViewEventMap>(
  name: K,
  ...args: LyraEmitArgs<MapViewEventMap, K>
) => LyraEmittedEvent<MapViewEventMap, K>;

export interface MapViewCapabilities {
  readonly getAnnouncements: () => AnnouncementSinkController;
  readonly getHostDescription: () => HostDescriptionController;
  readonly getHoverReadout: () => MapHoverReadout<LyraMapHoverReadoutDetail> | undefined;
  readonly getAnchorBoundaryEl: () => HTMLElement | undefined;
  readonly getAnchorEl: () => HTMLElement | undefined;
  readonly getContainerEl: () => HTMLElement | undefined;
  readonly getEffectiveDirection: () => 'ltr' | 'rtl';
  readonly getEffectiveLocale: () => string;
  readonly getLoadLibrary: () => (engine: LyraMapEngine) => ReturnType<typeof loadMaplibre>;
  readonly getRenderRoot: () => HTMLElement | DocumentFragment;
  readonly getSafeAnchorGap: () => number;
  readonly getSafeInitializationDelay: () => number | undefined;
  readonly getSafeZoom: () => number;
  readonly getZoomLimits: () => readonly [number, number];
  readonly getZoomLimitsRequested: () => boolean;
  readonly followTrackHead: () => void;
  readonly emit: MapViewEmit;
  readonly localize: (key: string, fallback?: string, values?: Record<string, string | number>) => string;
  readonly formatLocaleNumber: (value: number, options?: Intl.NumberFormatOptions) => string;
  readonly scheduleAfterUpdate: (callback: () => void, key?: string) => void;
}

/**
 * Reactive UI/status state and host capability bridge owned by one `<lr-map>` session. Mutations
 * notify the Lit host with the same property keys and previous values that `@state()` fields used.
 */
export class MapViewState {
  #activeMapStyle?: Readonly<LyraMapStyleSpecification> | string;
  #controlIssue?: MapControlIssue;
  #controlOutlines: readonly NormalizedMapControlOptions[] = [];
  #coordinateFeedback = '';
  #coordinateTarget?: LyraMapInteractionDetail;
  #dataLayerIssue = false;
  #drawingIssue?: MapDrawingError;
  #exportIssue = false;
  #imageBudgetIssue = false;
  #failure?: MapFailureReason;
  #featureStateIssue = false;
  #hashIssue?: MapHashIssue;
  #interactionBlocked = false;
  #loading = true;
  #sceneControlIssue = false;
  #scenePage = 0;
  #scenePanelOpen = false;
  #styleIssue = false;
  #legendGradientTicksAssigned = false;

  readonly emit: MapViewEmit;
  readonly localize: MapViewCapabilities['localize'];
  readonly formatLocaleNumber: MapViewCapabilities['formatLocaleNumber'];
  readonly scheduleAfterUpdate: MapViewCapabilities['scheduleAfterUpdate'];
  readonly followTrackHead: MapViewCapabilities['followTrackHead'];

  /** Parts of the map whose code could not be loaded. The next use of each tries again. */
  readonly lazyParts: LazyPartFailures;

  constructor(
    private readonly host: MapViewStateHost,
    private readonly capabilities: MapViewCapabilities,
  ) {
    this.lazyParts = new LazyPartFailures(host as HTMLElement & MapViewStateHost, capabilities.getAnnouncements, () => this.localize('mapControlUnavailable'));
    this.emit = capabilities.emit;
    this.localize = capabilities.localize;
    this.formatLocaleNumber = capabilities.formatLocaleNumber;
    this.scheduleAfterUpdate = capabilities.scheduleAfterUpdate;
    this.followTrackHead = capabilities.followTrackHead;
  }

  /** Passes on a loader's result, `undefined` for a failure, and records it for the user unless the
   *  part is not `wanted` any more by then. */
  lazyPart<T>(name: string, work: Promise<T | undefined>, wanted: () => boolean = () => true, requested = false): Promise<T | undefined> {
    return work.then((loaded) => {
      if (loaded === undefined && !wanted()) this.lazyParts.forget(name);
      else this.lazyParts.settle(name, loaded !== undefined, requested, wanted);
      return loaded;
    });
  }

  get announcements(): AnnouncementSinkController { return this.capabilities.getAnnouncements(); }
  get hostDescription(): HostDescriptionController { return this.capabilities.getHostDescription(); }
  get hoverReadout(): MapHoverReadout<LyraMapHoverReadoutDetail> | undefined { return this.capabilities.getHoverReadout(); }
  get anchorBoundaryEl(): HTMLElement | undefined { return this.capabilities.getAnchorBoundaryEl(); }
  get anchorEl(): HTMLElement | undefined { return this.capabilities.getAnchorEl(); }
  get containerEl(): HTMLElement | undefined { return this.capabilities.getContainerEl(); }
  get effectiveDirection(): 'ltr' | 'rtl' { return this.capabilities.getEffectiveDirection(); }
  get effectiveLocale(): string { return this.capabilities.getEffectiveLocale(); }
  get loadLibrary(): (engine: LyraMapEngine) => ReturnType<typeof loadMaplibre> { return this.capabilities.getLoadLibrary(); }
  get renderRoot(): HTMLElement | DocumentFragment { return this.capabilities.getRenderRoot(); }
  get safeAnchorGap(): number { return this.capabilities.getSafeAnchorGap(); }
  get safeInitializationDelay(): number | undefined { return this.capabilities.getSafeInitializationDelay(); }
  get safeZoom(): number { return this.capabilities.getSafeZoom(); }
  get zoomLimits(): readonly [number, number] { return this.capabilities.getZoomLimits(); }
  get zoomLimitsRequested(): boolean { return this.capabilities.getZoomLimitsRequested(); }

  #notify<T>(key: string, previous: T): void {
    this.host.requestUpdate(key, previous, ALWAYS_CHANGED);
  }

  get activeMapStyle(): Readonly<LyraMapStyleSpecification> | string | undefined { return this.#activeMapStyle; }
  set activeMapStyle(value: Readonly<LyraMapStyleSpecification> | string | undefined) {
    const previous = this.#activeMapStyle;
    if (Object.is(previous, value)) return;
    this.#activeMapStyle = value;
    this.#notify('activeMapStyle', previous);
  }

  get controlIssue(): MapControlIssue | undefined { return this.#controlIssue; }
  set controlIssue(value: MapControlIssue | undefined) {
    const previous = this.#controlIssue;
    if (Object.is(previous, value)) return;
    this.#controlIssue = value;
    this.#notify('controlIssue', previous);
  }

  get controlOutlines(): readonly NormalizedMapControlOptions[] { return this.#controlOutlines; }
  set controlOutlines(value: readonly NormalizedMapControlOptions[]) {
    const previous = this.#controlOutlines;
    if (Object.is(previous, value)) return;
    this.#controlOutlines = value;
    this.#notify('controlOutlines', previous);
  }

  get coordinateFeedback(): string { return this.#coordinateFeedback; }
  set coordinateFeedback(value: string) {
    const previous = this.#coordinateFeedback;
    if (Object.is(previous, value)) return;
    this.#coordinateFeedback = value;
    this.#notify('coordinateFeedback', previous);
  }

  get coordinateTarget(): LyraMapInteractionDetail | undefined { return this.#coordinateTarget; }
  set coordinateTarget(value: LyraMapInteractionDetail | undefined) {
    const previous = this.#coordinateTarget;
    if (Object.is(previous, value)) return;
    this.#coordinateTarget = value;
    this.#notify('coordinateTarget', previous);
  }

  get dataLayerIssue(): boolean { return this.#dataLayerIssue; }
  set dataLayerIssue(value: boolean) {
    const previous = this.#dataLayerIssue;
    if (Object.is(previous, value)) return;
    this.#dataLayerIssue = value;
    this.#notify('dataLayerIssue', previous);
  }

  get drawingIssue(): MapDrawingError | undefined { return this.#drawingIssue; }
  set drawingIssue(value: MapDrawingError | undefined) {
    const previous = this.#drawingIssue;
    if (Object.is(previous, value)) return;
    this.#drawingIssue = value;
    this.#notify('drawingIssue', previous);
  }

  get imageBudgetIssue(): boolean { return this.#imageBudgetIssue; }
  set imageBudgetIssue(value: boolean) {
    const previous = this.#imageBudgetIssue;
    if (previous === value) return;
    this.#imageBudgetIssue = value;
    this.#notify('imageBudgetIssue', previous);
  }

  get exportIssue(): boolean { return this.#exportIssue; }
  set exportIssue(value: boolean) {
    const previous = this.#exportIssue;
    if (Object.is(previous, value)) return;
    this.#exportIssue = value;
    this.#notify('exportIssue', previous);
  }

  get failure(): MapFailureReason | undefined { return this.#failure; }
  set failure(value: MapFailureReason | undefined) {
    const previous = this.#failure;
    if (Object.is(previous, value)) return;
    this.#failure = value;
    this.#notify('failure', previous);
  }

  get featureStateIssue(): boolean { return this.#featureStateIssue; }
  set featureStateIssue(value: boolean) {
    const previous = this.#featureStateIssue;
    if (Object.is(previous, value)) return;
    this.#featureStateIssue = value;
    this.#notify('featureStateIssue', previous);
  }

  get hashIssue(): MapHashIssue | undefined { return this.#hashIssue; }
  set hashIssue(value: MapHashIssue | undefined) {
    const previous = this.#hashIssue;
    if (Object.is(previous, value)) return;
    this.#hashIssue = value;
    this.#notify('hashIssue', previous);
  }

  get interactionBlocked(): boolean { return this.#interactionBlocked; }
  set interactionBlocked(value: boolean) {
    const previous = this.#interactionBlocked;
    if (Object.is(previous, value)) return;
    this.#interactionBlocked = value;
    this.#notify('interactionBlocked', previous);
  }

  get loading(): boolean { return this.#loading; }
  set loading(value: boolean) {
    const previous = this.#loading;
    if (Object.is(previous, value)) return;
    this.#loading = value;
    this.#notify('loading', previous);
  }

  get sceneControlIssue(): boolean { return this.#sceneControlIssue; }
  set sceneControlIssue(value: boolean) {
    const previous = this.#sceneControlIssue;
    if (Object.is(previous, value)) return;
    this.#sceneControlIssue = value;
    this.#notify('sceneControlIssue', previous);
  }

  get scenePage(): number { return this.#scenePage; }
  set scenePage(value: number) {
    const previous = this.#scenePage;
    if (Object.is(previous, value)) return;
    this.#scenePage = value;
    this.#notify('scenePage', previous);
  }

  get scenePanelOpen(): boolean { return this.#scenePanelOpen; }
  set scenePanelOpen(value: boolean) {
    const previous = this.#scenePanelOpen;
    if (Object.is(previous, value)) return;
    this.#scenePanelOpen = value;
    this.#notify('scenePanelOpen', previous);
  }

  get styleIssue(): boolean { return this.#styleIssue; }
  set styleIssue(value: boolean) {
    const previous = this.#styleIssue;
    if (Object.is(previous, value)) return;
    this.#styleIssue = value;
    this.#notify('styleIssue', previous);
  }

  get _legendGradientTicksAssigned(): boolean { return this.#legendGradientTicksAssigned; }
  set _legendGradientTicksAssigned(value: boolean) {
    const previous = this.#legendGradientTicksAssigned;
    if (Object.is(previous, value)) return;
    this.#legendGradientTicksAssigned = value;
    this.#notify('_legendGradientTicksAssigned', previous);
  }
}

export function createMapStyleSnapshot(host: Element): SnapshotProperty<Readonly<LyraMapStyleSpecification> | string | undefined> {
  return new SnapshotProperty<Readonly<LyraMapStyleSpecification> | string | undefined>(
    undefined,
    (value) => snapshotMapStyle(value, ownerWindow(host)) as Readonly<LyraMapStyleSpecification> | string | undefined,
  );
}

export function attachMapThemeWatcher(
  host: HTMLElement,
  session: {
    readonly engine: { selectBasemap(): void };
    readonly scene: { readonly renderer?: { refreshPresentation(): void } };
    readonly paint: { syncPaintTheme(): boolean; refreshThemePaint(): boolean };
    readonly legend: { isLine: boolean; describesLine(): boolean };
    readonly drawing: { readonly controller?: { repaint(): void } };
  },
): void {
  new ThemeWatcher(host as never, () => {
    session.engine.selectBasemap();
    session.scene.renderer?.refreshPresentation();
    if (!session.paint.syncPaintTheme()) return;
    const coordinated = session.paint.refreshThemePaint();
    session.legend.isLine = session.legend.describesLine();
    if (!coordinated) session.drawing.controller?.repaint();
  });
}

export interface MapViewSessionRefs {
  readonly anchors: { readonly safeAnchorGap: number };
  readonly engine: { readonly safeInitializationDelay: number | undefined };
  readonly camera: {
    readonly safeZoom: number;
    readonly zoomLimits: readonly [number, number];
    readonly zoomLimitsRequested: boolean;
  };
  readonly playback: { followTrackHead(): void };
}

export interface MapViewPrivateRefs {
  readonly getAnnouncements: () => AnnouncementSinkController;
  readonly getHostDescription: () => HostDescriptionController;
  readonly getHoverReadout: () => MapHoverReadout<LyraMapHoverReadoutDetail> | undefined;
  readonly getAnchorBoundaryEl: () => HTMLElement | undefined;
  readonly getAnchorEl: () => HTMLElement | undefined;
  readonly getContainerEl: () => HTMLElement | undefined;
  readonly getEffectiveDirection: () => 'ltr' | 'rtl';
  readonly getEffectiveLocale: () => string;
  readonly getLoadLibrary: () => (engine: LyraMapEngine) => ReturnType<typeof loadMaplibre>;
  readonly emit: MapViewEmit;
  readonly localize: MapViewCapabilities['localize'];
  readonly formatLocaleNumber: MapViewCapabilities['formatLocaleNumber'];
  readonly scheduleAfterUpdate: MapViewCapabilities['scheduleAfterUpdate'];
}

export interface MapViewHostBridge extends MapViewStateHost {
  readonly renderRoot: HTMLElement | DocumentFragment;
}

export function createMapViewState(
  host: MapViewHostBridge,
  getSession: () => MapViewSessionRefs,
  privates: MapViewPrivateRefs,
): MapViewState {
  return new MapViewState(host, {
    ...privates,
    getRenderRoot: () => host.renderRoot,
    getSafeAnchorGap: () => getSession().anchors.safeAnchorGap,
    getSafeInitializationDelay: () => getSession().engine.safeInitializationDelay,
    getSafeZoom: () => getSession().camera.safeZoom,
    getZoomLimits: () => getSession().camera.zoomLimits,
    getZoomLimitsRequested: () => getSession().camera.zoomLimitsRequested,
    followTrackHead: () => getSession().playback.followTrackHead(),
  });
}

export function attachMapHoverReadout(
  host: HTMLElement,
  session: { hoverReadoutLoading: boolean; trackUiLoad(promise: Promise<unknown>): void; readonly view: Pick<MapViewState, 'lazyPart' | 'lazyParts'> },
  hasFormatter: () => boolean,
  getReadout: () => MapHoverReadout<LyraMapHoverReadoutDetail> | undefined,
  setReadout: (readout: MapHoverReadout<LyraMapHoverReadoutDetail>) => void,
  bumpRevision: () => void,
): void {
  if (getReadout()) return;
  const loaded = loadedHoverReadoutModule();
  if (loaded) {
    session.view.lazyParts.forget('hover-readout');
    setReadout(new loaded.MapHoverReadout<LyraMapHoverReadoutDetail>(host as never, bumpRevision));
    return;
  }
  // Every update asks for a readout that is missing; one load answers them all.
  if (session.hoverReadoutLoading) return;
  session.hoverReadoutLoading = true;
  const load = loadHoverReadoutModule().finally(() => { session.hoverReadoutLoading = false; });
  session.trackUiLoad(session.view.lazyPart('hover-readout', load, hasFormatter).then((mod) => {
    if (!mod || !hasFormatter() || getReadout()) return;
    setReadout(new mod.MapHoverReadout<LyraMapHoverReadoutDetail>(host as never, bumpRevision));
  }));
}

export async function awaitMapUpdateComplete(
  host: HTMLElement,
  session: { readonly model: { readonly load?: Promise<unknown> }; readonly uiLoads: ReadonlySet<Promise<unknown>> },
  getSuperUpdateComplete: () => Promise<boolean>,
): Promise<boolean> {
  const { model, uiLoads } = session;
  let complete = await awaitLazyChildren(host as never, getSuperUpdateComplete());
  while (model.load || uiLoads.size > 0) {
    if (model.load) await model.load;
    if (uiLoads.size > 0) await Promise.all([...uiLoads]);
    complete = await awaitLazyChildren(host as never, getSuperUpdateComplete());
  }
  return complete;
}

export function assignMapSceneValue<T>(
  host: MapViewStateHost,
  scene: { value?: T; geographicSceneOwner?: { assign(v: T | undefined): void }; connection?: unknown; start(): void },
  value: T | undefined,
): void {
  const previous = scene.value;
  if (Object.is(previous, value)) return;
  scene.value = value;
  host.requestUpdate('scene', previous);
  if (scene.geographicSceneOwner) scene.geographicSceneOwner.assign(value);
  else if (scene.connection) scene.start();
}

export function assignMapPlaybackPaint<T>(
  host: MapViewStateHost,
  playback: { paint: T; paintTrack(): void },
  project: (value: T | undefined) => T,
  value: T | undefined,
): void {
  const previous = playback.paint;
  const paint = project(value);
  if (paint === previous) return;
  playback.paint = paint;
  playback.paintTrack();
  host.requestUpdate('playbackPaint', previous);
}
