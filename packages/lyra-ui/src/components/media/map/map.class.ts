import { safeDocumentNavigationUrl } from '../../../internal/safe-url.js';
import { markVetoGuardWrite } from '../../../internal/veto-write-guard.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import { snapshotMapStyle } from './map-style-input.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import type { Feature } from 'geojson';
import { LyraElement } from '../../../internal/lyra-element.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { GlassScrollLayer } from '../../../internal/glass-scroll-layer.js';
import { getOwnDataDescriptor } from '../../../internal/data-descriptors.js';
import { literalSetConverter, trueDefaultBooleanConverter, blankNumberConverter } from '../../../internal/converters.js';
import { DEV_DIAGNOSTICS, devWarnOnce } from '../../../internal/dev-mode-attribute-warning.js';
import { mapPlaybackControlStyles } from './map-playback-control.styles.js';
import { MapHoverReadout, mapHoverReadoutStyles } from './map-hover-readout.js';
import { finiteDuration, finiteNumber, finiteRange } from '../../../internal/numbers.js';
import type { LyraMapScene, LyraMapSceneActivateDetail, LyraMapSceneStateDetail } from './map-scene-types.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { srOnly } from '../../../internal/a11y.js';
import { ThemeWatcher } from '../../../internal/theme-watcher.js';
import type {
  LyraMapAnchorAvoidObstacle,
  LyraMapAnchorBoundary,
  LyraMapAnchorCloseDetail,
  LyraMapAnchorDisconnectDetail,
  LyraMapAnchorSafeArea,
} from './map-anchor-options.js';
import { MAP_ANCHOR_SEAM, type MapAnchorChild, type MapAnchorOwnerOperation } from './map-anchor-seam.js';
import { loadMaplibre, loadModularMap } from './map-loader.js';
import { styles } from './map.styles.js';
import {
  projectTrackPlaybackPaint,
  type LyraMapTrackPoint,
  type LyraMapPlaybackPaint,
  type LyraMapPlaybackProgressDetail,
  type LyraMapPlaybackTrackOptions,
} from './map-track-playback.js';
import type {
  LyraMapFeatureOrigin,
  LyraMapFeatureStateTarget,
  LyraMapResolvedFeatureStateTarget,
} from './map-feature-state-router.js';
import type { LyraMapFeatureState } from './map-feature-state.js';
import type {
  MapDrawingError,
  LyraMapDrawingSnapshot,
  LyraMapDrawingMode,
  LyraMapDrawingCancelDetail,
  LyraMapDrawingVertexEndDetail,
} from './map-drawing.js';
import type { LyraMapBasemapInteraction, LyraMapStyleLayer, LyraMapStyleSource } from './map-interaction-options.js';
import type { NormalizedMapControlOptions } from './map-control-options.js';
import {
  admitMapTerrain,
  normalizeMapProjection,
  type LyraMapProjection,
  type LyraMapTerrain,
} from './map-scene-configuration.js';
import type { LyraMapImageExportOptions } from './map-image-export-error.js';
import type { LyraMapInitialization } from './map-construction-scheduler.js';
import type { LyraMapImage } from './map-image-admission.js';
import type { LyraMapImageProvider } from './map-image-provider.js';
import { MapLayersControl, type LyraMapLayerChangeDetail } from './map-layers-control.js';
import { isRuntimeArray, normalizeMapLegendGradient } from './map-descriptor-values.js';
import type { LyraMapStyleOverride } from './map-style-override-admission.js';
import type { LyraMapCameraOptions } from './map-camera.js';
import type { LyraMapStyleSpecification } from './map-empty-style.js';
import { activeElementIn } from '../../../internal/active-element.js';
import { repairControlFocusOnUpdate } from '../../../internal/control-focus-repair.js';
import {
  EMPTY_LEGEND_GRADIENT_TICKS,
  normalizeMapLegendGradientTicks,
  EMPTY_MAP_LEGEND,
  normalizeMapLegend,
  EMPTY_HIDDEN_CATEGORIES,
  normalizeMapHiddenCategories,
} from './map-legend-model.js';
import { isFiniteCoordinate, wrapLongitude, readPeerCamera } from './map-fit.js';
import { MAX_MAP_MARKERS } from './map-marker-projection.js';
import { ownerWindow } from './map-paint-color.js';
import type {
  LyraMapDrawingCompleteBehavior,
  LyraMapDrawingFinishBehavior,
  LyraMapHashFormat,
  LyraMapImageExportErrorDetail,
  LyraMapDataLayer,
  LyraMapOverlays,
  LyraMapOverlayGroup,
  LyraMapOverlayGroupOptions,
  LyraMapSourceDataDiff,
  LyraMapEngine,
  LyraMapCanvasTarget,
  LyraMapLegendControlRole,
  LyraMapLegendPlacement,
  LyraMapLegendClearance,
  LyraMapAnchorCloseAppearance,
  LyraMapLegendFlow,
  LyraMapLegendEntry,
  LyraMapLegendGradientTick,
  LyraMapLegendProjection,
  LyraMapChoroplethLayer,
  LyraMapMarker,
  LyraMapMarkerActivationDetail,
  LyraMapGeolocateErrorDetail,
  LyraMapGeolocateOutOfBoundsDetail,
  LyraMapAttributionToggleDetail,
  LyraMapGeolocateDetail,
  LyraMapProjectionChangeDetail,
  LyraMapCameraInterruptDetail,
  LyraMapTerrainChangeDetail,
  LyraMapControls,
  LyraMapInstance,
  LyraMapBounds,
  LyraMapVisibleBoundsOptions,
  LyraMapPadding,
  LyraMapReadinessDetail,
  LyraMapFitBoundsOptions,
  LyraMapViewChangeDetail,
  LyraMapMoveDetail,
  LyraMapPoint,
  LyraMapLegendToggleDetail,
  LyraMapLegendPanelToggleDetail,
  LyraMapFeatureHit,
  LyraMapInteractionPosition,
  LyraMapCoordinateCopyDetail,
  LyraMapInteractionDetail,
  LyraMapPointerDetail,
  LyraMapHoverReadoutDetail,
  LyraMapHoverReadoutFormatter,
  LyraMapPickDetail,
} from './map-types.js';
import { MapSession } from './map-engine-session.js';
import type { MapFailureReason } from './map-engine-connection.js';
import { snapshotCenter, sameCenterValue } from './map-camera-controller.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_avPlayerPlaybackRate, LYRA_DEFAULT_avPlayerPosition, LYRA_DEFAULT_avPlayerRateOption, LYRA_DEFAULT_mapActivate, LYRA_DEFAULT_mapBasemap, LYRA_DEFAULT_mapCancelDrawing, LYRA_DEFAULT_mapCancelPick, LYRA_DEFAULT_mapCloseWithLabel, LYRA_DEFAULT_mapCompleteDrawing, LYRA_DEFAULT_mapControlUnavailable, LYRA_DEFAULT_mapCopyCoordinates, LYRA_DEFAULT_mapDrawAtCenter, LYRA_DEFAULT_mapDrawingArea, LYRA_DEFAULT_mapDrawingControls, LYRA_DEFAULT_mapDrawingDuplicateVertex, LYRA_DEFAULT_mapDrawingEditInstructions, LYRA_DEFAULT_mapDrawingInvalidCoordinate, LYRA_DEFAULT_mapDrawingInvalidGeometry, LYRA_DEFAULT_mapDrawingLength, LYRA_DEFAULT_mapDrawingTooFewVertices, LYRA_DEFAULT_mapDrawingUnavailable, LYRA_DEFAULT_mapDrawingVertex, LYRA_DEFAULT_mapDrawingVertexLimit, LYRA_DEFAULT_mapDrawingVertices, LYRA_DEFAULT_mapExportUnavailable, LYRA_DEFAULT_mapFeatureStateUnavailable, LYRA_DEFAULT_mapFeedback, LYRA_DEFAULT_mapGeolocateError, LYRA_DEFAULT_mapGeolocateFindLocation, LYRA_DEFAULT_mapGeolocateOutOfBounds, LYRA_DEFAULT_mapGeolocatePermissionDenied, LYRA_DEFAULT_mapGeolocatePositionUnavailable, LYRA_DEFAULT_mapGeolocateTimeout, LYRA_DEFAULT_mapGeolocateUnavailable, LYRA_DEFAULT_mapGlobe, LYRA_DEFAULT_mapHashConflict, LYRA_DEFAULT_mapHashInvalid, LYRA_DEFAULT_mapInitializationFailed, LYRA_DEFAULT_mapLayers, LYRA_DEFAULT_mapLegend, LYRA_DEFAULT_mapMarker, LYRA_DEFAULT_mapMissingLibrary, LYRA_DEFAULT_mapOpenInMaps, LYRA_DEFAULT_mapPickAtCenter, LYRA_DEFAULT_mapPlaybackControls, LYRA_DEFAULT_mapPlaybackFollow, LYRA_DEFAULT_mapResetNorth, LYRA_DEFAULT_mapScaleFeet, LYRA_DEFAULT_mapScaleKilometers, LYRA_DEFAULT_mapScaleMeters, LYRA_DEFAULT_mapScaleMiles, LYRA_DEFAULT_mapScaleNauticalMiles, LYRA_DEFAULT_mapScene, LYRA_DEFAULT_mapSceneArc, LYRA_DEFAULT_mapSceneEmpty, LYRA_DEFAULT_mapSceneInvalid, LYRA_DEFAULT_mapSceneLimit, LYRA_DEFAULT_mapSceneMarker, LYRA_DEFAULT_mapSceneModel, LYRA_DEFAULT_mapSceneNext, LYRA_DEFAULT_mapScenePage, LYRA_DEFAULT_mapScenePartial, LYRA_DEFAULT_mapScenePath, LYRA_DEFAULT_mapScenePrevious, LYRA_DEFAULT_mapSceneUnavailable, LYRA_DEFAULT_mapSquareKilometers, LYRA_DEFAULT_mapSquareMeters, LYRA_DEFAULT_mapStyleRequired, LYRA_DEFAULT_mapTerrain, LYRA_DEFAULT_mapToggleAttribution, LYRA_DEFAULT_mapUndoDrawing, LYRA_DEFAULT_mapWebglUnavailable, LYRA_DEFAULT_play, LYRA_DEFAULT_playbackPosition } from '../../../internal/default-strings/media.generated.js';
import { LYRA_DEFAULT_close, LYRA_DEFAULT_copiedToClipboard, LYRA_DEFAULT_copyFailed, LYRA_DEFAULT_items, LYRA_DEFAULT_legendTypeHidden, LYRA_DEFAULT_legendTypeShown, LYRA_DEFAULT_loading, LYRA_DEFAULT_map, LYRA_DEFAULT_noData, LYRA_DEFAULT_paginationSummary, LYRA_DEFAULT_pause, LYRA_DEFAULT_zoomIn, LYRA_DEFAULT_zoomOut } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type { LyraMapPosition, LyraMapQuaternion, LyraMapModelFormat, LyraMapModelSource,
  LyraMapSceneObjectBase, LyraMapSceneMarker, LyraMapScenePath, LyraMapSceneArc, LyraMapSceneModel,
  LyraMapSceneObject, LyraMapScene, LyraMapSceneErrorCode, LyraMapSceneStateDetail,
  LyraMapSceneActivateDetail } from './map-scene-types.js';
export type { LyraMapAnchorAvoidObstacle, LyraMapAnchorAvoidSide, LyraMapAnchorBoundary, LyraMapAnchorSafeArea, LyraMapAnchorCloseReason, LyraMapAnchorCloseDetail, LyraMapAnchorDisconnectDetail } from './map-anchor-options.js';
export type { LyraMapTrackPoint, LyraMapPlaybackPaint, LyraMapPlaybackProgressDetail, LyraMapPlaybackTrackOptions } from './map-track-playback.js';
export type { LyraMapFeatureValue } from './map-hit-test.js';
export type { LyraMapFeatureState, LyraMapFeatureStateValue, LyraMapFeatureIdentifier } from './map-feature-state.js';
export type { LyraMapFeatureOrigin, LyraMapFeatureStateTarget, LyraMapResolvedFeatureStateTarget } from './map-feature-state-router.js';
export type { LyraMapDrawingSnapshot, LyraMapDrawingMetrics, LyraMapDrawingMode, LyraMapDrawingPoint, LyraMapDrawingCancelReason,
  LyraMapDrawingCancelDetail, LyraMapDrawingVertexEndDetail } from './map-drawing.js';
export type { LyraMapInteractionOptions, LyraMapBasemapInteraction, LyraMapStyleLayerSelector, LyraMapStyleLayer,
  LyraMapStyleSource } from './map-interaction-options.js';
export type { LyraMapGlobeControlOptions, LyraMapTerrainControlOptions, LyraMapControlPosition, LyraMapScaleUnit, LyraMapNavigationControlOptions, LyraMapScaleControlOptions,
  LyraMapGeolocateControlOptions, LyraMapAttributionControlOptions, LyraMapAttributionLink, LyraMapGeolocationErrorCode } from './map-control-options.js';
export type { LyraMapAttributionOrder } from './map-attribution-order.js';
export type { LyraMapProjection, LyraMapTerrain } from './map-scene-configuration.js';
export { LyraMapImageExportError } from './map-image-export-error.js';
export type { LyraMapImageExportOptions, LyraMapImageExportType, LyraMapImageExportErrorCode } from './map-image-export-error.js';
export type { LyraMapInitialization } from './map-construction-scheduler.js';
export type { LyraMapImageProvider } from './map-image-provider.js';
export type {
  LyraMapLayerChangeDetail, LyraMapLayerChoice, LyraMapLayerGroup, LyraMapLayerIcon, LyraMapLayerOverlay, LyraMapLayerPicker,
  LyraMapLayerStandalonePicker, LyraMapLayersControlOptions,
} from './map-layers-control.js';
export type { LyraMapPointIconLineCap, LyraMapPointIconLineJoin, LyraMapPointIconMode } from './map-descriptor-values.js';
export type { LyraMapVectorPaintProperty, LyraMapVectorLayoutProperty, LyraMapVectorStyleExpression,
  LyraMapVectorNumericValue, LyraMapVectorColorValue, LyraMapVectorPaint, LyraMapVectorLayout } from './map-vector-style.js';
export type { LyraMapSourceCoordinates, LyraMapLabelValue, LyraMapLabelOptions, LyraMapLabelAnchor, LyraMapTileSource,
  LyraMapExternalDataLayerOptions, LyraMapVectorDataLayer, LyraMapRasterDataLayer, LyraMapImageDataLayer,
  LyraMapCanvasDataLayer, LyraMapExternalDataLayer } from './map-data-layer-model.js';
export type { LyraMapOverlaySource, LyraMapOverlayLayer } from './map-overlay-admission.js';
export type { LyraMapImage } from './map-image-admission.js';
export type { LyraMapStyleOverride, LyraMapStyleValue } from './map-style-override-admission.js';
export type { LyraMapCameraOptions } from './map-camera.js';
export { LYRA_MAP_EMPTY_STYLE, type LyraMapStyleSpecification } from './map-empty-style.js';
export { buildGeoJsonPropertyDiff } from './map-geojson-diff.js';
export type {
  LyraMapDrawingCompleteBehavior,
  LyraMapDrawingFinishBehavior,
  LyraMapHashFormat,
  LyraMapImageExportErrorDetail,
  LyraMapDataLayer,
  LyraMapOverlays,
  LyraMapOverlayGroup,
  LyraMapOverlayGroupOptions,
  LyraMapSourceDataDiff,
  LyraMapEngine,
  LyraMapCanvasTarget,
  LyraMapLegendPattern,
  LyraMapLegendControlRole,
  LyraMapLegendPlacement,
  LyraMapLegendClearance,
  LyraMapAnchorCloseAppearance,
  LyraMapLegendFlow,
  LyraMapLegendEntry,
  LyraMapLegendGradientStop,
  LyraMapLegendGradientTick,
  LyraMapLegendProjection,
  LyraMapChoroplethLayer,
  LyraMapChoroplethNoData,
  LyraMapChoroplethInterpolation,
  LyraMapDataLayerKind,
  LyraMapClusterOptions,
  LyraMapHeatmapZoomValue,
  LyraMapHeatmapOptions,
  LyraMapLineOptions,
  LyraMapPointRadiusInterpolation,
  LyraMapPointRadiusOptions,
  LyraMapPointIcon,
  LyraMapPointOptions,
  LyraMapGeoJsonDataLayer,
  LyraMapMarker,
  LyraMapMarkerActivationSource,
  LyraMapMarkerActivationDetail,
  LyraMapGeolocateErrorDetail,
  LyraMapGeolocateOutOfBoundsDetail,
  LyraMapAttributionToggleDetail,
  LyraMapGeolocateDetail,
  LyraMapProjectionChangeDetail,
  LyraMapCameraInterruptReason,
  LyraMapCameraInterruptDetail,
  LyraMapTerrainChangeDetail,
  LyraMapControls,
  LyraMapInstance,
  LyraMapBounds,
  LyraMapVisibleBoundsOptions,
  LyraMapPadding,
  LyraMapReadinessDetail,
  LyraMapFitBoundsOptions,
  LyraMapViewChangeSource,
  LyraMapViewChangeDetail,
  LyraMapMoveDetail,
  LyraMapPoint,
  LyraMapLegendToggleDetail,
  LyraMapLegendPanelToggleDetail,
  LyraMapFeatureHit,
  LyraMapInteractionPosition,
  LyraMapCoordinateCopyDetail,
  LyraMapInteractionDetail,
  LyraMapFeature,
  LyraMapPointerDetail,
  LyraMapHoverReadoutDetail,
  LyraMapHoverReadoutFormatter,
  LyraMapPickDetail,
} from './map-types.js';
export type { LyraMapFeatureRequirements } from './map-loader.js';

const DRAW_MODE = literalSetConverter<LyraMapDrawingMode>(['none', 'line', 'polygon'], 'none');

const DRAWING_COMPLETE_BEHAVIOR = literalSetConverter<LyraMapDrawingCompleteBehavior>(['clear', 'edit'], 'clear');

const DRAWING_FINISH_BEHAVIOR = literalSetConverter<LyraMapDrawingFinishBehavior>(['clear', 'keep'], 'clear');

const HASH_FORMAT = literalSetConverter<LyraMapHashFormat>(['named', 'unnamed'], 'named');

const MAP_ENGINE = literalSetConverter<LyraMapEngine>(['modular', 'maplibre'], 'modular');

const LEGEND_CLEARANCE = literalSetConverter<LyraMapLegendClearance>(['row', 'corner', 'none'], 'row');

const ANCHOR_CLOSE_APPEARANCE = literalSetConverter<LyraMapAnchorCloseAppearance>(['text', 'icon'], 'text');

const LEGEND_FLOW = literalSetConverter<LyraMapLegendFlow>(['row', 'column'], 'row');

const LEGEND_PLACEMENT = literalSetConverter<LyraMapLegendPlacement>(['top', 'bottom', 'start', 'end', 'top-start', 'top-end', 'bottom-start', 'bottom-end'], 'bottom-start');

const LEGEND_CONTROL_ROLE = literalSetConverter<LyraMapLegendControlRole>(
  ['button', 'checkbox'],
  'button',
);

const EMPTY_MAP_LEGEND_PROJECTION: LyraMapLegendProjection = Object.freeze({
  inputCount: 0,
  renderedCount: 0,
  omittedCount: 0,
  truncatedLabelCount: 0,
  truncated: false,
});

/** The engine's own default zoom limits, used when neither `minZoom` nor `maxZoom` is usable. */
const DEFAULT_ZOOM_LIMITS: readonly [number, number] = Object.freeze([0, 22] as const);

export interface LyraMapEventMap {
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
  /** Non-cancelable notification that the owned attribution disclosure changed after installation. */
  'lr-map-attribution-toggle': CustomEvent<LyraMapAttributionToggleDetail>;
  'lr-map-export-error': CustomEvent<LyraMapImageExportErrorDetail>;
  'lr-map-style-load': CustomEvent<LyraMapReadinessDetail>;
  'lr-map-idle': CustomEvent<LyraMapReadinessDetail>;
  /** Cancelable: `preventDefault()` keeps the marker's popup as it is and focus where it is. */
  'lr-map-marker-activate': CustomEvent<LyraMapMarkerActivationDetail>;
  /** Cancelable proposal to change one legend category's visibility. */
  'lr-map-legend-toggle-request': CustomEvent<LyraMapLegendToggleDetail>;
  /** Selection requested through the layers control. */
  'lr-map-layer-change': CustomEvent<LyraMapLayerChangeDetail>;
  /** Cancelable proposal to open or collapse the legend panel. */
  'lr-map-legend-panel-toggle-request': CustomEvent<LyraMapLegendPanelToggleDetail>;
  'lr-map-view-change': CustomEvent<LyraMapViewChangeDetail>;
  'lr-map-move': CustomEvent<LyraMapMoveDetail>;
  'lr-map-click': CustomEvent<LyraMapInteractionPosition & {
    readonly lngLat: readonly [number, number];
    readonly feature: Feature | undefined;
    /** Which layer `feature` was hit on, so a click is attributable when both a choropleth and
     *  `dataLayers` are painted. `'cluster'` marks a hit on a clustered entry's aggregate circle,
     *  whose `point_count`/`cluster_id` properties describe the group rather than one feature.
     *  `undefined` whenever `feature` is. */
    readonly origin: LyraMapFeatureOrigin | 'cluster' | undefined;
    readonly hit?: LyraMapFeatureHit;
    readonly target?: LyraMapResolvedFeatureStateTarget;
    /** The authored `dataLayers[].sourceId` the hit belongs to; `undefined` for a choropleth hit
     *  (which has only one possible source) and when nothing was hit. */
    readonly sourceId: string | undefined;
    /** Native vector source layer containing the hit; absent for other source families. */
    readonly sourceLayer?: string;
    /** `true` when the hit is a choropleth feature without a usable value and `choropleth.noData`
     *  is configured; absent otherwise. */
    readonly noData?: true;
    /** `'keyboard'` for a `keyboardActivation` at the view centre; absent for pointer clicks. */
    readonly trigger?: 'keyboard';
  }>;
}

/**
 * `<lr-map>` — a modular MapLibre-compatible wrapper with a declarative legend, choropleth
 * GeoJSON layer, markers, and additive `dataLayers` GeoJSON overlays
 * (arbitrary shapes rendered as a source plus fill/line/circle layers, or — opting in per entry —
 * as a natively clustered point set or a `heatmap` density surface,
 * independent of `choropleth`'s field/stops color-interpolation), plus a peer-neutral
 * `map` getter for common imperative operations. Its runtime value is the underlying MapLibre
 * map, while its declaration stays independent of the optional peer. The default engine requires
 * `@aceshooting/lyra-map` with its bundler plugin or an explicit worker URL. `engine="maplibre"`
 * selects the full optional `maplibre-gl` peer (v5 or v6). Both engines require WebGL2; the
 * component styles generated canvas, marker, popup, and control DOM inside its shadow root.
 *
 * The base exposes map loading with aria-busy. The host mirrors it until an author sets aria-busy.
 * Removing the host attribute resumes the mirror.
 *
 * A same-task DOM move (`moveBefore()`, or remove and re-insert in one task) keeps the native map,
 * camera, markers, controls, custom layers, camera session and scene renderer; a genuine
 * disconnect releases them one microtask later.
 * @attr {'true' | 'false'} aria-busy - Author-controlled busy indicator on the map host.
 *
 * Marker inspection is limited to 2,000 entries (markersTruncated reports an omitted suffix),
 * and dataLayers to 100 entries. Automatic diffs support 10,000 features; updateSourceData()
 * forwards explicit diffs for larger sources without whole-source comparison.
 *
 * By default (`initialization="visible"`), the underlying `maplibregl.Map` — and the WebGL context it opens — isn't
 * constructed until this element is first visible in the viewport (tracked
 * via `IntersectionObserver`), even once the `maplibre-gl` peer dependency
 * has finished loading. Browsers hard-cap concurrent WebGL contexts per
 * page, so a grid/dashboard of many `<lr-map>` instances only constructs
 * the ones actually on-screen instead of racing to exhaust that budget the
 * instant each one mounts. `map` stays `undefined` (and `lr-map-load`
 * doesn't fire) until construction actually happens.
 *
 * Call `LyraMap.preload()` before connecting an element to start the optional
 * peer import early. `dataLayers[].sourceId` is a trimmed nonempty business identity; the first
 * occurrence is retained and blanks or later duplicates are ignored. It is declarative component input;
 * its backing MapLibre source and layers use collision-free component-owned
 * ids and must not be accessed through `map`.
 *
 * Collection-bearing control data is admitted through bounded, descriptor-safe projections whose
 * retained configuration is frozen. Opaque `choropleth.geojson`, `dataLayers[].geojson`, and
 * marker `unsafeHtml` values retain their original identity only at the MapLibre/Popup and
 * immutable `lr-map-marker-activate` detail boundaries; the component does not inspect them
 * again after admission. Reassign control input when its configuration changes rather than
 * relying on mutation of its admitted projection.
 *
 * @customElement lr-map
 * @event lr-map-load - Fired once the underlying maplibregl.Map loads.
 * @event lr-map-geolocate - `detail: { lngLat, accuracy }` (`LyraMapGeolocateDetail`). Fired each time
 *   the user-activated geolocate control locates the user (including position updates while it
 *   tracks), after the browser granted access. Never fired without that user activation.
 * @event lr-map-geolocate-error - `detail: { code }` (`LyraMapGeolocateErrorDetail`). Location
 *   permission, availability or timeout failure; no location or native error message is exposed.
 * @event lr-map-geolocate-out-of-bounds - `detail: { code: 'out-of-bounds' }`. A user-activated
 *   location lies outside maxBounds; no coordinates are exposed.
 * @event lr-map-export-error - `detail: { code }` (`LyraMapImageExportErrorDetail`). Frozen sanitized export failure.
 * @event lr-map-attribution-toggle - `detail: { expanded }` (`LyraMapAttributionToggleDetail`). Non-cancelable
 *   notification after the library-owned attribution control (including the default one) actually shows or
 *   hides its credits through native activation, resizing or dragging. Synchronous native changes are
 *   coalesced to their result and repeats are not reported. Installation, the `initialExpanded` seed,
 *   replacement and reconnect establish a silent baseline. Imperatively added controls are not reported.
 * @csspart initialization-placeholder - Stable surface before native construction. It is
 *   noninteractive except for `initialization-activate`.
 * @csspart initialization-activate - Localized button covering an `initialization="interaction"`
 *   placeholder until the first input builds the map.
 * @csspart initialization-control - Decorative outline of a requested native control before construction, kept
 *   after construction while that control's lazy code installs. Pending controls install in one pass, so their
 *   outlines clear together when it settles (installed or failed), on replacement or on disconnect. Outlines use
 *   the installed controls' glass or solid surface material.
 *   Unset controls, including the implicit attribution, and already installed retained controls have none.
 * @csspart initialization-navigation - Decorative navigation control placeholder.
 * @csspart initialization-scale - Decorative scale control placeholder.
 * @csspart initialization-geolocate - Decorative geolocation control placeholder.
 * @csspart initialization-attribution - Decorative attribution control placeholder.
 * @csspart initialization-globe - Decorative globe control placeholder.
 * @csspart initialization-terrain - Decorative terrain control placeholder.
 * @csspart initialization-skeleton - Decorative map skeleton before construction.
 * @csspart initialization-activate-label - Visible activation prompt; hiding it preserves the button's localized accessible name.
 * @cssprop [--lr-map-initialization-placeholder-bg=transparent] - Fill of `initialization-placeholder`
 *   under its skeleton; pair it with `--lr-map-initialization-skeleton-display: none` for a plain surface.
 * @cssprop [--lr-map-initialization-skeleton-display=inline-block] - Display of `initialization-skeleton`; `none` suppresses it.
 * @cssprop [--lr-map-initialization-activate-label-display=inline] - Display of
 *   `initialization-activate-label`; `none` hides the visible prompt while the covering
 *   `initialization-activate` button keeps its localized accessible name.
 * @csspart initialization-controls - Decorative requested controls, also exposing controls. After construction it
 *   remains only while requested controls are pending, `aria-hidden`, inert and without pointer events.
 * @csspart initialization-corner - Decorative control corner, also exposing its controls-top-left, controls-top-right, controls-bottom-left or controls-bottom-right token.
 * @event lr-map-playback-progress - Playback advanced or was repositioned. Detail: `{ time: number; index: number }` (LyraMapPlaybackProgressDetail).
 * @event lr-map-playback-ended - Playback naturally reached the final observation. Fired after final progress with the same detail and playbackPlaying false.
 * @event lr-map-style-load - `detail: { generation }` (`LyraMapReadinessDetail`). Fired once per
 *   connection/style after generated and registered overlays, images, style overrides and their
 *   asynchronous preparation are restored.
 * @event lr-map-idle - `detail: { generation }` (`LyraMapReadinessDetail`). Fired after style
 *   readiness when the peer and current component work are idle, including later camera/source
 *   updates. These readiness events bubble, are composed, and are not cancelable.
 * @event lr-map-legend-toggle-request - **Cancelable.** Fired once when an interactive legend row
 *   is activated by pointer or by Enter/Space, carrying the immutable
 *   `detail: { value, visible, hiddenCategories }` -- the activated category key, its proposed
 *   visibility, and the complete proposed hidden set in the order it would be committed.
 *   `preventDefault()` is a real veto: `hiddenCategories` is not written, the row's `aria-pressed`
 *   (or `aria-checked`) does not change, the MapLibre paint is untouched, and nothing is announced, which is what lets
 *   a host own the set and write it itself. There is deliberately no second confirmation event:
 *   the committed state is `hiddenCategories`, which the host already observes, so a paired
 *   before/after vocabulary would be permanent public surface nobody asked for. A programmatic
 *   `hiddenCategories` assignment reconciles without emitting anything -- this event is a
 *   DOM-interaction proposal only.
 * @event lr-map-legend-panel-toggle-request - **Cancelable.** Fired once when the
 *   `legendCollapsible` disclosure is activated by pointer or by Enter/Space, carrying the
 *   immutable `detail: { open }` -- the proposed `legendOpen` value. It is the *panel's*
 *   disclosure, not a *category's* visibility, so it deliberately does not reuse
 *   `lr-map-legend-toggle-request`. `preventDefault()` is a real veto: `legendOpen` is not
 *   written, the rendered rows and the disclosure's `aria-expanded` do not change, which is what
 *   lets a host own the open state and write it itself. A programmatic `legendOpen` assignment
 *   reconciles without emitting anything, so a controlled host cannot loop.
 * @event lr-map-marker-activate - **Cancelable.** Fired once when an accepted declarative marker
 *   is activated by pointer/click or by Enter/Space. The immutable detail carries its normalized
 *   `id`, validated `lngLat`, accepted marker snapshot, and activation `source`. The marker's popup
 *   toggles only after the event has been dispatched, synchronously, and opening moves focus into
 *   it. `preventDefault()` vetoes the toggle: the popup stays as it was and focus stays where it
 *   is. A listener that focuses another control keeps focus there, including when it waits for
 *   a render before focusing the control. The unprevented popup still opens.
 * @event lr-map-feature-enter - Pointer entered a different admitted feature (anonymous hits start a fresh transition on every pointer query); frozen `detail: { lngLat, hit, feature }`, where `feature` is the hit as a detached GeoJSON feature with its geometry.
 * @event lr-map-feature-leave - Disconnect clears hover silently. Pointer left its previous admitted feature; frozen `detail: { lngLat, hit, feature }`, the detail its enter carried.
 * @event lr-map-pointer-move - Fired at most once per animation frame while a mouse pointer moves over the map, whatever lies under it, carrying the frozen `detail: { lngLat, point }` (`LyraMapPointerDetail`): the coordinate and the container position, for tooltips and coordinate read-outs. Not fired while the map is inert or disabled.
 * @event lr-map-pointer-leave - Disconnect clears pointer ownership silently. The pointer left the map after an `lr-map-pointer-move`; `detail` is `null`.
 * @event lr-map-contextmenu - Cancelable coordinate interaction. Preventing the event vetoes the optional coordinate menu. The native menu stays available by default.
 * @csspart coordinate-menu-popup - The optional coordinate action menu surface.
 * @event lr-map-coordinate-copy - Settled coordinate clipboard write with frozen `detail: { lngLat, text, success }`; `lngLat` has its longitude wrapped into `[-180, 180]` and `text` is the locale-neutral `"lat, lng"` that was written.
 * @event lr-map-projection-change - A component-owned globe control accepted a desired projection, `detail: { projection, source: 'control' }`. The property is assigned before this noncancelable event; await `whenIdle()` for application. Programmatic assignments do not emit it.
 * @event lr-map-camera-interrupt - A `createMapCameraSession()` action (viewpoint transition, tour or follow) ended without the session asking, `detail: { reason }`: `'user'` for a drag, wheel, touch or keyboard gesture (which continues), `'external'` for another camera command or `center`/`zoom` assignment, `'style'` for a `mapStyle`, `projection` or `terrain` change, `'engine'` for a lost rendering context. Noncancelable; never emitted without a session or on disconnect.
 * @event lr-map-terrain-change - A component-owned terrain control accepted desired terrain, `detail: { terrain, source: 'control' }`. The property is assigned before this noncancelable event; await `whenIdle()` for application. Programmatic assignments do not emit it.
 * @csspart globe-control - Component-owned globe control group.
 * @csspart globe-button - Globe toggle button.
 * @csspart globe-icon - Decorative globe glyph.
 * @csspart terrain-control - Component-owned terrain control group.
 * @csspart terrain-button - Terrain toggle button.
 * @csspart terrain-icon - Decorative terrain glyph.
 * @event lr-map-pick - Pick mode selection, `detail: { lngLat, hit?, feature?, trigger }`. Pointer picks replace ordinary click dispatch; keyboard picks use the current camera center.
 * @event lr-map-projection-change-request - Cancelable globe-control proposal with the same detail as lr-map-projection-change.
 * @event lr-map-terrain-change-request - Cancelable terrain-control proposal with the same detail as lr-map-terrain-change.
 * @event lr-map-pick-cancel-request - Cancelable proposal with frozen `{ source: 'control' }` before the cancel button turns pick mode off.
 * @event lr-map-pick-cancel - The cancel button has turned pick mode off. Carries the accepted request detail.
 * @event lr-map-anchor-disconnect - A child anchor was genuinely disconnected. Frozen detail identifies the removed anchor and its disconnect reason.
 * @event lr-map-anchor-close-request - Cancelable proposal with the close reason before retiring the slot anchor.
 * @event lr-map-anchor-close - Frozen `detail: { reason }` after an actually open anchor closes by API, close action or Escape.
 * @csspart playback-controls - The opt-in route transport below the map.
 * @csspart playback-toggle - The play or pause button.
 * @csspart playback-position - The elapsed-time scrub slider.
 * @csspart playback-time - The elapsed time and duration readout.
 * @csspart playback-rate - The playback speed selector.
 * @csspart playback-follow-button - The camera-follow toggle.
 * @csspart anchor-close - Optional localized anchor close button: a text button, or under
 *   `anchorCloseAppearance = 'icon'` an icon button named by the localized `close` string.
 * @csspart anchor-close-icon - The glyph wrapper of `anchor-close` under `anchorCloseAppearance = 'icon'`.
 * @csspart hover-readout - Plain-text tooltip shown for `hoverReadoutFormatter` results.
 * @event lr-map-draw-start - Frozen drawing snapshot after the first accepted vertex, before change.
 * @event lr-map-draw-change - Frozen drawing snapshot after an accepted vertex, undo or vertex edit; explicit completed edits include recomputed geometry and spherical metrics.
 * @event lr-map-draw-complete - Frozen valid geometry and spherical metrics; temporary drawing clears after dispatch.
 * @event lr-map-draw-cancel - Frozen cancelled snapshot with a stable reason; mode and temporary state are cleared.
 * @event lr-map-draw-vertex-end - Frozen snapshot plus the moved vertex `index` (`LyraMapDrawingVertexEndDetail`) once a vertex drag that moved the vertex is released, and after each keyboard vertex move: the point to recompute anything derived from the shape, where `lr-map-draw-change` fires for every intermediate position.
 * @csspart drawing-measurements - Decorative layer holding the on-map measurement labels of `drawingMeasurements`.
 * @csspart drawing-measurement - One measurement label; `data-kind` is `segment`, `closing`, `area` or `length`.
 * @csspart drawing-summary - Localized total length (line) or area (polygon) beside the vertex count while `drawingMeasurements` is set.
 * @cssprop [--lr-map-action-hover-bg] - Hover fill for scene, pick and drawing actions and the
 *   anchor close action. Native controls use `--lr-map-control-hover-bg`.
 * @cssprop [--lr-map-action-active-bg] - Pressed fill for the same actions. Native controls use `--lr-map-control-active-bg`.
 * @cssprop [--lr-map-control-pressed-bg=var(--lr-color-brand-quiet)] - Fill of a pressed or mixed
 *   native scene control.
 * @cssprop [--lr-map-attribution-toggle-open-bg=transparent] - Resting fill of the compact attribution
 *   toggle while the credits are open. Transparent by default, like the other native controls.
 * @cssprop [--lr-map-control-pressed-color=var(--lr-color-brand)] - Glyph color of a pressed or
 *   mixed native scene control.
 * @cssprop [--lr-map-control-size] - Block and inline size of every native control button
 *   (zoom, compass, geolocate, scene controls), the compact attribution toggle and each
 *   initialization outline, exactly, also below the `--lr-icon-button-size` floor. Unset, buttons size to their content above that floor.
 * @cssprop [--lr-map-control-radius=var(--lr-radius)] - Corner radius of native control groups,
 *   the attribution toggle (default pill) and initialization outlines (default `--lr-radius-button`).
 * @cssprop [--lr-map-control-border=var(--lr-border-width-thin) solid var(--lr-color-border)] -
 *   Border shorthand of native control groups and initialization outlines.
 * @cssprop [--lr-map-control-group-radius=var(--lr-map-control-radius)] - Outer corner radius of a
 *   native control group (zoom, compass, geolocate). Its first and last buttons keep these outer corners.
 * @cssprop [--lr-map-control-group-border=var(--lr-map-control-border)] - Outer border shorthand of a native control group.
 * @cssprop [--lr-map-control-button-radius=inherit] - Corner radius of the buttons inside a native
 *   control group; `0` squares the inner corners of a grouped pill. Unset, every button follows the group radius.
 * @cssprop [--lr-map-control-divider=var(--lr-border-width-thin) solid var(--lr-color-border)] -
 *   Border shorthand of the divider between the buttons of a native control group; `none` removes it.
 * @cssprop [--lr-map-control-shadow=var(--lr-shadow)] - Shadow of native control groups; initialization outlines default to none.
 * @cssprop [--lr-map-control-bg=var(--lr-color-surface)] - Resting fill of control groups, the
 *   scale, attribution and initialization outlines, under the shared glass treatment.
 * @cssprop [--lr-map-control-color=var(--lr-color-text)] - Glyph color of control groups, the
 *   attribution toggle and initialization outlines.
 * @cssprop [--lr-map-control-hover-bg] - Hover fill of every native control button and the
 *   attribution toggle in every state.
 * @cssprop [--lr-map-control-active-bg] - Pressed fill of the same buttons in every state.
 * @cssprop [--lr-map-control-gap=var(--lr-space-xs)] - Margin around each native control and initialization outline.
 * @cssprop [--lr-map-attribution-radius=var(--lr-radius)] - Corner radius of the attribution control.
 * @cssprop [--lr-map-attribution-border=none] - Border shorthand of the attribution control.
 * @cssprop [--lr-map-attribution-padding=0 var(--lr-space-xs)] - Padding shorthand of the attribution control.
 * @cssprop [--lr-map-attribution-link-padding=0] - Padding shorthand of each attribution link; its
 *   `--lr-size-24px` minimum box stays.
 * @cssprop [--lr-map-attribution-max-inline-size=100%] - Maximum inline size of the attribution
 *   control, so long credits wrap sooner; never wider than the map less the control gaps.
 * @cssprop [--lr-map-attribution-font-family=inherit] - Font family of the attribution text.
 * @cssprop [--lr-map-attribution-font-size=var(--lr-font-size-xs)] - Font size of the attribution text.
 * @cssprop [--lr-map-attribution-line-height=inherit] - Line height of the attribution text.
 * @cssprop [--lr-map-attribution-margin=var(--lr-map-control-gap)] - Margin shorthand of the
 *   attribution control, apart from the other controls' shared `--lr-map-control-gap`.
 * @cssprop [--lr-map-attribution-toggle-size=var(--lr-map-control-size)] - Block and inline size of
 *   the compact attribution toggle, and the room the compact control reserves for it. Unset, it
 *   follows `--lr-map-control-size`, then `--lr-icon-button-size`.
 * @cssprop [--lr-map-attribution-toggle-radius=var(--lr-map-control-radius)] - Corner radius of the
 *   compact attribution toggle; unset, a pill.
 * @cssprop [--lr-map-attribution-toggle-icon-size=var(--lr-size-1rem)] - Size of the toggle's information glyph.
 * @cssprop [--lr-map-controls-inset-block-start=0px] - Extra space kept free above the top
 *   control rows, for application chrome on that edge; the legend and the pick, drawing and scene bars clear it too.
 * @cssprop [--lr-map-controls-inset-block-end=0px] - The same reservation below the bottom control rows.
 * @cssprop [--lr-map-controls-inset-inline-start=0px] - The same reservation at the inline-start edge (the right under RTL).
 * @cssprop [--lr-map-controls-inset-inline-end=0px] - The same reservation at the inline-end edge.
 *   `controlsAvoid` adds each observed overlap to these four, so they then act as the gap beyond it.
 * @cssprop [--lr-map-controls-top-left-inset-block=0px] - Block offset of the top-left control
 *   corner alone from the top edge, before and after construction. The left corners are the
 *   inline-start corners, so under RTL this corner sits at the right. The row grows with it, so
 *   the legend and the pick, drawing and scene bars still clear the corner.
 * @cssprop [--lr-map-controls-top-left-inset-inline=0px] - Inline offset of the top-left corner
 *   alone from its inline-start edge.
 * @cssprop [--lr-map-controls-top-right-inset-block=0px] - Block offset of the top-right corner alone.
 * @cssprop [--lr-map-controls-top-right-inset-inline=0px] - Inline offset of the top-right corner alone from its inline-end edge.
 * @cssprop [--lr-map-controls-bottom-left-inset-block=0px] - Block offset of the bottom-left corner alone from the bottom edge.
 * @cssprop [--lr-map-controls-bottom-left-inset-inline=0px] - Inline offset of the bottom-left corner alone.
 * @cssprop [--lr-map-controls-bottom-right-inset-block=0px] - Block offset of the bottom-right corner alone.
 * @cssprop [--lr-map-controls-bottom-right-inset-inline=0px] - Inline offset of the bottom-right corner alone.
 * @cssprop [--lr-map-marker-hover-halo-color=var(--lr-color-brand)] - Halo color of a hovered or
 *   pressed interactive marker.
 * @cssprop [--lr-map-drawing-fill-opacity=0.2] - Temporary polygon fill opacity, from zero to one.
 * @cssprop [--lr-map-drawing-stroke-width=2] - Temporary line and preview width in CSS pixels, as a nonnegative number.
 * @cssprop [--lr-map-drawing-vertex-radius=5] - Radius of temporary vertex points in CSS pixels, as a nonnegative number.
 * @cssprop [--lr-map-drawing-preview-dash=2 2] - Two positive unitless lengths for the preview dash and gap.
 * @cssprop [--lr-map-drawing-vertex-hover-bg] - Vertex handle fill on hover.
 * @cssprop [--lr-map-drawing-vertex-active-bg] - Vertex handle fill while pressed.
 * @cssprop [--lr-map-drawing-color=var(--lr-color-brand)] - Color of the temporary drawing, its rubber band and vertex handles. Read from the resolved cascade, so a theme change repaints it.
 * @csspart drawing-controls - Wrapping keyboard-accessible drawing actions.
 * @csspart drawing-add - Add the current map center as a vertex.
 * @csspart drawing-undo - Remove the last vertex.
 * @csspart drawing-complete - Complete a valid drawing.
 * @csspart drawing-cancel - Cancel drawing.
 * @csspart drawing-status - Localized vertex count.
 * @csspart drawing-handles - Viewport-clipped projected vertex edit controls.
 * @csspart drawing-vertex - Keyboard-accessible vertex handle with logical arrow-key movement.
 * @csspart pick-controls - Coordinate-picking actions.
 * @csspart pick-center - Keyboard-accessible pick-at-center button.
 * @csspart pick-cancel - Button that exits pick mode.
 * @event lr-map-click - `detail: { lngLat, feature?, origin?, sourceId?, noData? }`. `feature` resolves
 *   against the choropleth fill *and* every applied `dataLayers` fill/line/circle/cluster layer,
 *   topmost first; `origin`/`sourceId` name where it came from. A hit on a clustered entry's
 *   aggregate circle reports `origin: 'cluster'` and carries MapLibre's `point_count`/`cluster_id`
 *   properties; a `kind: 'heatmap'` layer is never hit-tested, because MapLibre returns no features
 *   for a density surface. A hit on a choropleth feature without a numeric `field` value reports
 *   `noData: true` when `choropleth.noData` is configured; the key is absent otherwise. A cluster
 *   hit also eases the camera into the cluster when its entry sets `cluster.zoomOnClick`. A
 *   `keyboardActivation` at the view centre adds `trigger: 'keyboard'`; pointer clicks carry no `trigger`.
 * @event lr-map-view-change - Fired once each time the camera settles after a user gesture (drag,
 *   wheel, touch, keyboard, box zoom or a standard peer navigation button), a `fitBounds()` or
 *   `fitToData()` call, or a `flyTo()`/`easeTo()`/`jumpTo()` call, carrying the immutable
 *   `detail: { center, zoom, source, bounds? }` (`LyraMapViewChangeDetail`). The element has
 *   already written that camera into `center` and `zoom`, so it never resets it on its next
 *   update, and a host mirroring camera state assigns the detail back, at any later time, without
 *   moving the map. `source` is `'user'`, `'fit'` or `'command'`; `bounds` is the visible
 *   `[[west, south], [east, north]]` box inside `cameraPadding`. Assigning `center`/`zoom`
 *   reconciles without emitting it, so a controlled host cannot loop, and camera moves made
 *   directly through `map` are not reported.
 * @event lr-map-move - Fired at most once per animation frame while the camera moves, whatever
 *   moves it (a gesture, an animation, a camera command, a `center`/`zoom` assignment, a fit or a
 *   move made directly through `map`), and once more when the move ends, carrying the immutable
 *   `detail: { center, zoom, bounds? }` (`LyraMapMoveDetail`). It reports the camera as it is, not
 *   a settled intent: use `lr-map-view-change` to learn where the camera came to rest, and this
 *   event to keep an overlay glued to the map while it travels (pair it with `project()`).
 * @csspart base - The non-semantic map wrapper. It exposes `aria-busy="true"` while the map is
 *   being constructed (not while construction is merely deferred off-screen or before input) and
 *   contains ordinary, non-live localized loading text.
 * @csspart configuration-error - Localized control or URL configuration feedback.
 * @csspart geolocate - Native user-activated geolocation button.
 * @csspart geolocate-control - Native geolocation control wrapper, for group-level layout offsets.
 * @csspart geolocate-icon - Decorative native geolocation icon span.
 * @csspart geolocate-waiting - Additional geolocate button token while the peer awaits a position.
 * @csspart geolocate-active - Additional geolocate button token while actively tracking.
 * @csspart geolocate-background - Additional geolocate button token while tracking in the background.
 * @csspart geolocate-error - Additional geolocate button token for active or background location errors.
 * @csspart controls - Native or deferred control layout container; each row shares its available inline space.
 * @csspart controls-top - Native or deferred top control row; use display: contents for a custom flattened layout.
 * @csspart controls-bottom - Native or deferred bottom control row.
 * @csspart controls-attribution-expanded - Additional token on controls, both rows and all four corners while any native attribution in that container is expanded.
 * @csspart controls-top-left - Native or deferred top-left corner, following the control position vocabulary.
 * @csspart controls-top-right - Native or deferred top-right control corner.
 * @csspart controls-bottom-left - Native or deferred bottom-left control corner.
 * @csspart controls-bottom-right - Native or deferred bottom-right control corner.
 * @csspart layers-control - Corner-mounted layers disclosure.
 * @csspart layers-trigger - Layers disclosure summary.
 * @csspart layers-panel - Scrollable groups and choices inside the open layers disclosure.
 * @csspart container - The MapLibre container. Its generated canvas is the actual focusable map
 *   region and receives the host-first accessible name and effective locale.
 * @slot anchor - Content placed at `anchorLngLat`: above the point, flipped below near the top edge
 *   and kept inside the map, following the point through camera moves and hidden while the point
 *   is off screen. The element only positions it (`part="anchor"` supplies a default surface);
 *   the slotted content owns its semantics, close control and focus.
 * @slot anchor-close-icon - Replaces the default close glyph of `anchor-close` under
 *   `anchorCloseAppearance = 'icon'`; the button keeps its localized accessible name.
 * @csspart anchor - The positioned wrapper of the `anchor` slot: a column holding `anchor-body`
 *   and, when `anchorClosable`, `anchor-close`, which stays visible while the body scrolls.
 * @csspart anchor-body - The scrolling wrapper of the slotted anchor content (`min-block-size: 0`),
 *   so a card with a fixed header and long details scrolls inside the panel. Under `anchorFill` it
 *   does not scroll and shrinks the slotted content to the panel instead.
 * @cssprop [--lr-map-anchor-bg=var(--lr-color-surface-overlay)] - Anchored panel background.
 * @cssprop [--lr-map-anchor-radius=var(--lr-radius)] - Anchored panel corner radius.
 * @cssprop [--lr-map-anchor-padding=var(--lr-space-m)] - Uniform padding around anchor content.
 * @cssprop [--lr-map-anchor-shadow=var(--lr-shadow-m)] - Anchored panel shadow.
 * @cssprop --lr-map-anchor-body-overflow - Anchor body overflow. Defaults to `auto`, or `clip` for the map slot with `anchor-fill`.
 * @cssprop [--lr-map-anchor-color=var(--lr-color-text)] - Text color of the anchored panel.
 * @cssprop [--lr-map-anchor-z-index] - Stacking order of the anchored panel. Defaults to the shared map
 *   overlay layer plus the rank of sibling anchors; a value set here replaces that ordering.
 * @cssprop [--lr-map-anchor-overflow=hidden] - Overflow of the anchored panel itself (not its body).
 * @cssprop [--lr-map-anchor-close-inline-size=auto] - Inline size of the close action; the hit-area minimum still applies.
 * @cssprop [--lr-map-anchor-close-block-size=auto] - Block size of the close action; the hit-area minimum still applies.
 * @cssprop [--lr-map-anchor-close-z-index=auto] - Stacking order of the close action inside the panel.
 * @cssprop [--lr-map-anchor-close-position=relative] - Close action positioning. Use `absolute` to remove it from flow.
 * @cssprop [--lr-map-anchor-close-inset-block-start=auto] - Logical block-start close action offset.
 * @cssprop [--lr-map-anchor-close-inset-inline-end=auto] - Logical inline-end close action offset.
 * @cssprop --lr-map-anchor-close-margin - Uniform close action margin. Unset, the standalone anchor uses the shared extra-small space on every edge and the map slot aligns the action to the inline end with an extra-small gap above.
 * @cssprop [--lr-map-anchor-close-reservation=0px] - Inline-end padding of `anchor-body`, reserving
 *   room for an `anchor-close` button moved to the header corner through `::part(anchor-close)`.
 *   Under `anchorFill` the body takes none; slotted content inherits the token, so a card header
 *   can pad only itself with it.
 *   Logical, so it pads the left edge under RTL. For rich cards prefer `lr-map-anchor`, whose close
 *   button already owns its own column.
 * @slot anchors - `lr-map-anchor` children: independently opened and closed panels anchored to
 *   coordinates, each placed like the `anchor` slot. A direct child anchor assigns itself here. An
 *   element assigned here may also wrap anchors; it renders inside the map, so it should hold only anchors.
 * @slot legend - Custom legend content, rendered inside the legend panel's own layout so it stays
 *  positioned with the map instead of floating beside it. Slotted content is never made
 *  interactive by `legendInteractive`, which only reaches rows projected from `legend`.
 * @slot legend-start - The same extension point at the TOP of the legend panel: it renders ahead
 *  of the gradient bar and every projected row, where `legend` renders after them. Content here
 *  alone opens the panel, exactly as `legend`
 *  content alone does, and it is never made interactive by `legendInteractive`.
 * @csspart legend - The map legend.
 * @csspart legend-swatch - A legend color swatch, or the entry's glyph when it carries an `icon`
 *   — in which case the swatch drops its color block, border and pattern overlay, carries
 *   `data-icon="true"`, and paints the glyph itself in the entry color as the non-color cue. It
 *   nests inside `legend-toggle` on an interactive row and stays `aria-hidden`/`inert` there, so it
 *   never contributes to the button's accessible name.
 * @csspart legend-toggle - The `button` an interactive legend row renders around its swatch and
 *   label when `legendInteractive` is set and the row carries a `value`. Absent entirely when
 *   either is missing, so an unset map's legend markup is unchanged.
 * @csspart legend-toggle-hidden - Second token carried alongside `legend-toggle` while that row's
 *   category is in `hiddenCategories`. State lives in the part name rather than a separate
 *   attribute, so `::part(legend-toggle-hidden)` is a reachable styling hook.
 * @csspart legend-group - The `role="group"` wrapping one consecutive run of legend rows that
 *   share a `group`. Absent entirely when no admitted entry carries one, so an ungrouped legend's
 *   markup is unchanged.
 * @csspart legend-group-heading - The visible heading naming a `legend-group`. It renders the
 *   caller-supplied `group` string verbatim and names the group through `aria-labelledby`.
 * @csspart legend-disclosure - The `button` that collapses and expands the whole legend panel.
 *   Rendered only when `legendCollapsible` is set, so an unset map's legend markup is unchanged.
 *   It carries the localized panel name as its visible, accessible label plus `aria-expanded`
 *   rendered as the literal `"true"`/`"false"`, and it grows to the shared `--lr-icon-button-size`
 *   hit-area floor.
 * @csspart legend-disclosure-icon - The decorative chevron inside `legend-disclosure`. It is the
 *   wrapping part that rotates (per the shared icon set's contract), including under RTL.
 * @csspart legend-gradient - The continuous ramp bar rendered from `legendGradient`.
 * @csspart legend-lo - The low endpoint caption of the `legendGradient` bar (mirrors `lr-heatmap`).
 * @csspart legend-hi - The high endpoint caption of the `legendGradient` bar (mirrors `lr-heatmap`).
 * @csspart legend-ticks - The row of labelled marks under the gradient bar, when ticks are shown.
 * @csspart legend-tick - One labelled mark under the gradient bar, positioned at its value.
 * @csspart legend-derived - The swatch list `choroplethLegend` derives (step bands, no data).
 * @csspart legend-limit - Visible localized summary when legend input is bounded or shortened.
 * @csspart marker - A MapLibre-generated marker, with a 24px minimum target in both axes even
 *   when a peer/custom marker has no intrinsic content size.
 * @csspart popup - A MapLibre-generated marker popup.
 * @csspart popup-content - The content container inside a MapLibre-generated marker popup.
 * @csspart popup-close-button - The MapLibre-generated button that closes an open marker popup,
 *   named `Close {label}` (`mapCloseWithLabel`) with the marker's label, else `Close`.
 * @csspart attribution - MapLibre-generated map attribution.
 * @csspart attribution-toggle - MapLibre's compact-attribution disclosure control with a decorative information glyph.
 * @csspart attribution-content - Native attribution credits, independently positionable from the compact disclosure control.
 * @csspart attribution-link - Each native attribution link, with a minimum 24px target in both axes.
 * @csspart attribution-expanded - Additional token on attribution, attribution-toggle and attribution-content while credits are expanded.
 * @csspart navigation - Standard peer NavigationControl group, added through `controls` or the map getter.
 * @csspart zoom-in - Peer zoom-in button with a localized accessible name and tokenized target.
 * @csspart zoom-in-icon - Decorative native zoom-in icon span.
 * @csspart zoom-out - Peer zoom-out button.
 * @csspart zoom-out-icon - Decorative native zoom-out icon span.
 * @csspart compass - Peer compass/reset-north button; its glyph retains the peer's bearing rotation.
 * @csspart compass-icon - Decorative native compass span; native bearing transforms remain on this node.
 * @csspart scale - Standard peer ScaleControl bar. Units and updates remain owned by MapLibre.
 * @cssprop [--lr-map-scale-bar-display=block] - Display of the decorative scale ruler; set to none for a text-only scale.
 * @cssprop [--lr-map-scale-bg=var(--lr-map-control-bg)] - Resting fill of the scale, under the shared glass treatment.
 * @cssprop [--lr-map-scale-radius=0] - Corner radius of the scale; a large value gives a pill.
 * @cssprop [--lr-map-scale-border=none] - Border shorthand of the scale.
 * @cssprop [--lr-map-scale-padding-block=var(--lr-space-2xs)] - Block padding of the scale. The ruler
 *   takes its own height below it, and none when the ruler is hidden.
 * @cssprop [--lr-map-scale-padding-inline=var(--lr-space-xs)] - Inline padding of the scale.
 * @cssprop [--lr-map-scale-block-size=auto] - Height of the scale control pill.
 * @cssprop [--lr-map-scale-shadow=none] - Scale control shadow.
 * @cssprop [--lr-map-scale-font-family=var(--lr-font)] - Scale label font family.
 * @cssprop [--lr-map-scale-font-size=var(--lr-font-size-xs)] - Font size of the scale label.
 * @cssprop [--lr-map-scale-color=var(--lr-color-text)] - Text and ruler color of the scale.
 * @csspart error - Visible localized message shown instead of `container` when `mapStyle` is
 *   missing, the optional peer is unavailable, WebGL2 cannot be created, or map initialization
 *   fails; the transition is announced through the shared light-DOM assertive region.
 * @cssprop [--lr-map-height=var(--lr-size-24rem)] - Default host block size, shared with the
 *   pre-upgrade reservation stylesheet. An explicit outer `block-size` still wins.
 * @cssprop [--lr-map-choropleth-fill-opacity=0.75] - Fill opacity for choropleth and polygon
 *   `dataLayers` fills, a number or percentage clamped into `[0, 1]`. Read from the resolved
 *   cascade whenever those layers are applied or painted after a theme change.
 * @cssprop [--lr-map-hidden-category-opacity=0.15] - Opacity a hidden category's points, point
 *   strokes and point icons are muted to in the rendered MapLibre paint. Categorical lines multiply
 *   their configured opacity by this value. Read from the resolved
 *   cascade on every paint, because MapLibre draws to a WebGL canvas the CSS cascade never reaches.
 * @cssprop [--lr-map-legend-inset-block=var(--lr-space-s)] - Block offset of the legend panel from the
 *   control rows, or from the map edge under `legendClearance = 'none'`.
 * @cssprop [--lr-map-legend-inset-inline=var(--lr-space-s)] - Inline offset of the legend panel from the map edge.
 * @cssprop [--lr-map-legend-max-inline-size] - Maximum inline size of the legend panel; defaults to the space between the inline insets.
 * @cssprop [--lr-map-legend-max-block-size] - Maximum block size of the legend panel; defaults to
 *   the space left between both control rows and their insets.
 * @cssprop [--lr-map-legend-columns=1] - Number of equal columns the legend rows flow into.
 * @cssprop [--lr-map-legend-inline-size=auto] - Preferred legend width (`fit-content` under the centred `top`/`bottom` placements), capped by the legend's maximum, which defaults to the available space.
 * @cssprop [--lr-map-legend-font-family=inherit] - Legend font family.
 * @cssprop [--lr-map-legend-font-size=var(--lr-font-size-xs)] - Legend text size.
 * @cssprop [--lr-map-legend-gap=var(--lr-space-xs)] - Gap between legend sections, rows and stacked slotted cards.
 * @cssprop [--lr-map-legend-row-gap=var(--lr-map-legend-gap)] - Gap between the rows of one legend
 *   list or section only; headings, sections and slotted cards keep `--lr-map-legend-gap`.
 * @cssprop [--lr-map-legend-group-columns=1] - Number of equal columns the rows of one legend group flow into.
 * @cssprop [--lr-map-legend-padding=var(--lr-space-xs) var(--lr-space-s)] - Padding of the legend panel.
 * @cssprop [--lr-map-legend-border=var(--lr-border-width-thin) solid var(--lr-color-border-subtle)] -
 *   Border shorthand of the legend panel; `none` removes it.
 * @cssprop [--lr-map-legend-toggle-padding=var(--lr-size-2px) var(--lr-space-xs)] - Padding of an
 *   interactive `legend-toggle` row. Its minimum box stays the `--lr-icon-button-size` hit area.
 * @cssprop [--lr-map-legend-disclosure-padding=var(--lr-size-2px) var(--lr-space-xs)] - Padding of
 *   the `legend-disclosure` button. Its minimum box stays the `--lr-icon-button-size` hit area.
 * @cssprop [--lr-map-legend-toggle-min-height=var(--lr-icon-button-size)] - Minimum block size of an
 *   interactive `legend-toggle` row, never below `--lr-size-24px` (the WCAG 2.5.8 target minimum).
 * @cssprop [--lr-map-legend-disclosure-min-height=var(--lr-icon-button-size)] - Minimum block size
 *   of the `legend-disclosure` button, never below `--lr-size-24px`.
 * @cssprop [--lr-map-legend-toggle-font-weight=inherit] - Font weight of an interactive `legend-toggle` row.
 * @cssprop [--lr-map-legend-disclosure-font-weight=var(--lr-font-weight-semibold)] - Font weight of
 *   the `legend-disclosure` button.
 * @cssprop [--lr-map-legend-group-heading-color=var(--lr-color-text-quiet)] - Text color of a
 *   `legend-group-heading`.
 * @cssprop [--lr-map-legend-group-heading-padding=0] - Padding shorthand of a `legend-group-heading`.
 * @cssprop [--lr-map-legend-radius=var(--lr-radius)] - Corner radius of the legend panel.
 * @cssprop [--lr-map-legend-bg=var(--lr-color-surface)] - Fill of the legend panel.
 * @cssprop [--lr-map-legend-shadow=var(--lr-shadow-m)] - Shadow of the legend panel.
 * @cssprop [--lr-map-legend-color=var(--lr-color-text)] - Text color of the legend panel.
 * @cssprop [--lr-map-legend-swatch-size=var(--lr-size-0-75rem)] - Size of a color legend swatch.
 * @cssprop [--lr-map-legend-hidden-swatch-opacity=0.5] - Opacity of a hidden interactive legend
 *   row's decorative swatch. Only the `aria-hidden` swatch dims; the label re-colors through the
 *   quiet text token instead, so it keeps AA contrast.
 * @cssprop [--lr-map-popup-close-button-hover-bg=var(--lr-color-brand-quiet)] - Hover background
 *   of `popup-close-button`.
 * @cssprop [--lr-map-popup-close-button-hover-color=var(--lr-color-brand)] - Hover foreground of
 *   `popup-close-button`.
 * @cssprop [--lr-map-popup-close-button-active-bg=color-mix(in oklab, var(--lr-map-popup-close-button-hover-bg, var(--lr-color-brand-quiet)), var(--lr-color-mix-partner) var(--lr-color-mix-active))] - Pressed background of `popup-close-button`.
 * @cssprop [--lr-map-popup-close-button-active-color=var(--lr-color-brand)] - Pressed foreground
 *   of `popup-close-button`.
 *
 * The legend is read-only unless `legendInteractive` is set, which is opt-in for a reason: an
 * unset map renders a static key with no button, no extra attribute and no extra MapLibre paint
 * key. Only a row that carries its own `value` becomes a toggle -- the key is
 * never derived from an `icon` record's `value`, which would silently make a row operable the
 * author never marked. Each toggle is a native `button`, so it is one independent tab stop per row
 * (a 100-row legend contributes 100, exactly as a 100-series `lr-chart` legend does) and it grows
 * to the shared `--lr-icon-button-size` hit-area floor. Activation emits the cancelable
 * `lr-map-legend-toggle-request`; there is deliberately no confirmation event, because the
 * committed state is `hiddenCategories` and the host already observes it. A hidden category mutes
 * its categorized lines, points, point strokes and point icons through `--lr-map-hidden-category-opacity`; a
 * `kind: 'heatmap'` entry is deliberately out of scope, having no per-category field to mute.
 *
 * No style or tile provider is selected implicitly. Set `mapStyle` explicitly before connection;
 * this prevents a bare component from making an undeclared third-party request.
 * Navigation, scale, attribution and the legend follow the surrounding Glass or Solid treatment.
 * The legend material remains stationary while its public surface scrolls. Opaque accessibility
 * fallbacks preserve native peer controls and map data paint.
 * @event lr-map-scene-state - `detail: { revision, state, code? }`. Accepted scene status: `loading`, then `ready`, `partial` or `unavailable` with a code such as `altitude` or `model`; `empty` for an empty scene. Rejected updates report `error` and retain the preceding accepted revision.
 * @event lr-map-scene-activate - `detail: { id, kind, layerId?, source, position? }`. A current interactive scene object was activated without moving the camera, or a pointer click hit an `addMapCustomLayer()` layer (`kind: 'custom'` with its `layerId`).
 * @event lr-map-layer-change - A user selected a basemap, toggled an overlay or chose an overlay option (a `multiple` picker adds `selected` and the requested `values`). The application updates map data and the controlled selection.
 * @csspart scene-panel - Accessible accepted scene object panel.
 * @csspart scene-toggle - Expands or collapses the scene object list.
 * @csspart scene-list - The current page of accepted scene objects.
 * @csspart scene-item - An interactive button or noninteractive object row.
 * @csspart scene-pagination - Scene page navigation and page summary.
 * @csspart scene-status - Localized accepted scene or rejected update status.
 * @cssprop --lr-positioner-available-block-size - Available block size the positioner publishes on the floating popup; caps the popup height.
 * @cssprop --lr-positioner-available-inline-size - Available inline size the positioner publishes on the floating popup; caps the popup width.
 * @status stable
 * @since 4.0.0
 */
export class LyraMap extends LyraElement<LyraMapEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    avPlayerPlaybackRate: LYRA_DEFAULT_avPlayerPlaybackRate,
    avPlayerPosition: LYRA_DEFAULT_avPlayerPosition,
    avPlayerRateOption: LYRA_DEFAULT_avPlayerRateOption,
    close: LYRA_DEFAULT_close,
    copiedToClipboard: LYRA_DEFAULT_copiedToClipboard,
    copyFailed: LYRA_DEFAULT_copyFailed,
    items: LYRA_DEFAULT_items,
    legendTypeHidden: LYRA_DEFAULT_legendTypeHidden,
    legendTypeShown: LYRA_DEFAULT_legendTypeShown,
    loading: LYRA_DEFAULT_loading,
    map: LYRA_DEFAULT_map,
    mapActivate: LYRA_DEFAULT_mapActivate,
    mapBasemap: LYRA_DEFAULT_mapBasemap,
    mapCancelDrawing: LYRA_DEFAULT_mapCancelDrawing,
    mapCancelPick: LYRA_DEFAULT_mapCancelPick,
    mapCloseWithLabel: LYRA_DEFAULT_mapCloseWithLabel,
    mapCompleteDrawing: LYRA_DEFAULT_mapCompleteDrawing,
    mapControlUnavailable: LYRA_DEFAULT_mapControlUnavailable,
    mapCopyCoordinates: LYRA_DEFAULT_mapCopyCoordinates,
    mapDrawAtCenter: LYRA_DEFAULT_mapDrawAtCenter,
    mapDrawingArea: LYRA_DEFAULT_mapDrawingArea,
    mapDrawingControls: LYRA_DEFAULT_mapDrawingControls,
    mapDrawingDuplicateVertex: LYRA_DEFAULT_mapDrawingDuplicateVertex,
    mapDrawingEditInstructions: LYRA_DEFAULT_mapDrawingEditInstructions,
    mapDrawingInvalidCoordinate: LYRA_DEFAULT_mapDrawingInvalidCoordinate,
    mapDrawingInvalidGeometry: LYRA_DEFAULT_mapDrawingInvalidGeometry,
    mapDrawingLength: LYRA_DEFAULT_mapDrawingLength,
    mapDrawingTooFewVertices: LYRA_DEFAULT_mapDrawingTooFewVertices,
    mapDrawingUnavailable: LYRA_DEFAULT_mapDrawingUnavailable,
    mapDrawingVertex: LYRA_DEFAULT_mapDrawingVertex,
    mapDrawingVertexLimit: LYRA_DEFAULT_mapDrawingVertexLimit,
    mapDrawingVertices: LYRA_DEFAULT_mapDrawingVertices,
    mapExportUnavailable: LYRA_DEFAULT_mapExportUnavailable,
    mapFeatureStateUnavailable: LYRA_DEFAULT_mapFeatureStateUnavailable,
    mapFeedback: LYRA_DEFAULT_mapFeedback,
    mapGeolocateError: LYRA_DEFAULT_mapGeolocateError,
    mapGeolocateFindLocation: LYRA_DEFAULT_mapGeolocateFindLocation,
    mapGeolocateOutOfBounds: LYRA_DEFAULT_mapGeolocateOutOfBounds,
    mapGeolocatePermissionDenied: LYRA_DEFAULT_mapGeolocatePermissionDenied,
    mapGeolocatePositionUnavailable: LYRA_DEFAULT_mapGeolocatePositionUnavailable,
    mapGeolocateTimeout: LYRA_DEFAULT_mapGeolocateTimeout,
    mapGeolocateUnavailable: LYRA_DEFAULT_mapGeolocateUnavailable,
    mapGlobe: LYRA_DEFAULT_mapGlobe,
    mapHashConflict: LYRA_DEFAULT_mapHashConflict,
    mapHashInvalid: LYRA_DEFAULT_mapHashInvalid,
    mapInitializationFailed: LYRA_DEFAULT_mapInitializationFailed,
    mapLayers: LYRA_DEFAULT_mapLayers,
    mapLegend: LYRA_DEFAULT_mapLegend,
    mapMarker: LYRA_DEFAULT_mapMarker,
    mapMissingLibrary: LYRA_DEFAULT_mapMissingLibrary,
    mapOpenInMaps: LYRA_DEFAULT_mapOpenInMaps,
    mapPickAtCenter: LYRA_DEFAULT_mapPickAtCenter,
    mapPlaybackControls: LYRA_DEFAULT_mapPlaybackControls,
    mapPlaybackFollow: LYRA_DEFAULT_mapPlaybackFollow,
    mapResetNorth: LYRA_DEFAULT_mapResetNorth,
    mapScaleFeet: LYRA_DEFAULT_mapScaleFeet,
    mapScaleKilometers: LYRA_DEFAULT_mapScaleKilometers,
    mapScaleMeters: LYRA_DEFAULT_mapScaleMeters,
    mapScaleMiles: LYRA_DEFAULT_mapScaleMiles,
    mapScaleNauticalMiles: LYRA_DEFAULT_mapScaleNauticalMiles,
    mapScene: LYRA_DEFAULT_mapScene,
    mapSceneArc: LYRA_DEFAULT_mapSceneArc,
    mapSceneEmpty: LYRA_DEFAULT_mapSceneEmpty,
    mapSceneInvalid: LYRA_DEFAULT_mapSceneInvalid,
    mapSceneLimit: LYRA_DEFAULT_mapSceneLimit,
    mapSceneMarker: LYRA_DEFAULT_mapSceneMarker,
    mapSceneModel: LYRA_DEFAULT_mapSceneModel,
    mapSceneNext: LYRA_DEFAULT_mapSceneNext,
    mapScenePage: LYRA_DEFAULT_mapScenePage,
    mapScenePartial: LYRA_DEFAULT_mapScenePartial,
    mapScenePath: LYRA_DEFAULT_mapScenePath,
    mapScenePrevious: LYRA_DEFAULT_mapScenePrevious,
    mapSceneUnavailable: LYRA_DEFAULT_mapSceneUnavailable,
    mapSquareKilometers: LYRA_DEFAULT_mapSquareKilometers,
    mapSquareMeters: LYRA_DEFAULT_mapSquareMeters,
    mapStyleRequired: LYRA_DEFAULT_mapStyleRequired,
    mapTerrain: LYRA_DEFAULT_mapTerrain,
    mapToggleAttribution: LYRA_DEFAULT_mapToggleAttribution,
    mapUndoDrawing: LYRA_DEFAULT_mapUndoDrawing,
    mapWebglUnavailable: LYRA_DEFAULT_mapWebglUnavailable,
    noData: LYRA_DEFAULT_noData,
    paginationSummary: LYRA_DEFAULT_paginationSummary,
    pause: LYRA_DEFAULT_pause,
    play: LYRA_DEFAULT_play,
    playbackPosition: LYRA_DEFAULT_playbackPosition,
    zoomIn: LYRA_DEFAULT_zoomIn,
    zoomOut: LYRA_DEFAULT_zoomOut,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;

  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-map-scene-state', 'lr-map-scene-activate', 'lr-map-camera-interrupt',
    'lr-map-click',
    'lr-map-feature-enter',
    'lr-map-feature-leave',
    'lr-map-pointer-move',
    'lr-map-contextmenu',
    'lr-map-coordinate-copy',
    'lr-map-layer-change',
    'lr-map-pick',
    'lr-map-anchor-close', 'lr-map-anchor-disconnect',
    'lr-map-draw-start', 'lr-map-draw-change', 'lr-map-draw-complete', 'lr-map-draw-cancel', 'lr-map-draw-vertex-end',
    'lr-map-legend-panel-toggle-request',
    'lr-map-legend-toggle-request',
    'lr-map-marker-activate',
    'lr-map-move',
    'lr-map-export-error',
    'lr-map-geolocate',
    'lr-map-playback-progress',
    'lr-map-playback-ended',
    'lr-map-style-load',
    'lr-map-idle',
    'lr-map-view-change',
  ]);

  // @renderController MapLayersControl
  private createLayersControl(change: (detail: LyraMapLayerChangeDetail) => void) {
    return new MapLayersControl(this, change);
  }

  private get safeAnchorGap(): number { return Math.max(0, finiteNumber(this.anchorAvoidGap, 0)); }

  /** Keep reactive writes and protected Lit services on the element. */
  private createMapView() {
    const host = this;
    return {
      get _legendGradientTicksAssigned() { return host._legendGradientTicksAssigned; },
      get activeMapStyle() { return host.activeMapStyle; },
      set activeMapStyle(value) { host.activeMapStyle = value; },
      get anchorBoundaryEl() { return host.anchorBoundaryEl; },
      get anchorEl() { return host.anchorEl; },
      get announcements() { return host.announcements; },
      get containerEl() { return host.containerEl; },
      get controlIssue() { return host.controlIssue; },
      set controlIssue(value) { host.controlIssue = value; },
      get controlOutlines() { return host.controlOutlines; },
      set controlOutlines(value) { host.controlOutlines = value; },
      get coordinateFeedback() { return host.coordinateFeedback; },
      set coordinateFeedback(value) { host.coordinateFeedback = value; },
      get coordinateTarget() { return host.coordinateTarget; },
      set coordinateTarget(value) { host.coordinateTarget = value; },
      get dataLayerIssue() { return host.dataLayerIssue; },
      set dataLayerIssue(value) { host.dataLayerIssue = value; },
      get drawingIssue() { return host.drawingIssue; },
      set drawingIssue(value) { host.drawingIssue = value; },
      get effectiveDirection() { return host.effectiveDirection; },
      get effectiveLocale() { return host.effectiveLocale; },
      emit: this.emit.bind(this),
      get exportIssue() { return host.exportIssue; },
      set exportIssue(value) { host.exportIssue = value; },
      get failure() { return host.failure; },
      set failure(value) { host.failure = value; },
      get featureStateIssue() { return host.featureStateIssue; },
      set featureStateIssue(value) { host.featureStateIssue = value; },
      followTrackHead: this.followTrackHead.bind(this),
      formatLocaleNumber: this.formatLocaleNumber.bind(this),
      get hashIssue() { return host.hashIssue; },
      set hashIssue(value) { host.hashIssue = value; },
      get hostDescription() { return host.hostDescription; },
      get hoverReadout() { return host.hoverReadout; },
      get interactionBlocked() { return host.interactionBlocked; },
      set interactionBlocked(value) { host.interactionBlocked = value; },
      get loadLibrary() { return host.loadLibrary; },
      get loading() { return host.loading; },
      set loading(value) { host.loading = value; },
      localize: this.localize.bind(this),
      renderCoordinateMenu: this.renderCoordinateMenu.bind(this),
      get renderRoot() { return host.renderRoot; },
      get safeAnchorGap() { return host.safeAnchorGap; },
      get safeInitializationDelay() { return host.safeInitializationDelay; },
      get safeZoom() { return host.safeZoom; },
      get sceneControlIssue() { return host.sceneControlIssue; },
      set sceneControlIssue(value) { host.sceneControlIssue = value; },
      get scenePage() { return host.scenePage; },
      set scenePage(value) { host.scenePage = value; },
      get scenePanelOpen() { return host.scenePanelOpen; },
      set scenePanelOpen(value) { host.scenePanelOpen = value; },
      scheduleAfterUpdate: this.scheduleAfterUpdate.bind(this),
      get styleIssue() { return host.styleIssue; },
      set styleIssue(value) { host.styleIssue = value; },
      get zoomLimits() { return host.zoomLimits; },
      get zoomLimitsRequested() { return host.zoomLimitsRequested; },
      createLayersControl: this.createLayersControl.bind(this),
    };
  }

  // @renderController MapSession
  private readonly session = new MapSession(this, this.createMapView());

  @state() private scenePanelOpen = false;
  @state() private scenePage = 0;

  /** Geographic objects with an accessible text alternative. Connected assignments synchronously
   * admit an owned snapshot; invalid input preserves accepted objects. Undefined clears ownership.
   * Markers, paths and arcs are drawn on the map; models are not. `lr-map-scene-state` reports
   * `loading`, then `ready`, `partial` (for example code `altitude` when an elevated path or arc is
   * drawn as its ground track, or `model`) or `unavailable`.
   * The authored property remains caller-owned; mutate by assigning a new scene object. */
  @property({ attribute: false })
  get scene(): LyraMapScene | undefined { return this.session.scene.value; }
  set scene(value: LyraMapScene | undefined) {
    const session = this.session;
    const previous = session.scene.value;
    if (Object.is(previous, value)) return;
    session.scene.value = value;
    this.requestUpdate('scene', previous);
    if (session.scene.geographicSceneOwner) session.scene.geographicSceneOwner.assign(value);
    else if (session.scene.connection) session.scene.start();
  }
  /** MapLibre features and admitted marker snapshots carry opaque peer values that the generic
   *  event-detail snapshotter must not walk. The marker is already a frozen canonical record; its
   *  `unsafeHtml` value therefore reaches both Popup and activation consumers by identity. */
  protected static override readonly identityEventDetailProperties = Object.freeze({
    'lr-map-anchor-disconnect': Object.freeze(['anchor']),
    'lr-map-click': Object.freeze(['feature']),
    // Already a bounded, deeply frozen copy; walking a large geometry again would be wasted work.
    'lr-map-feature-enter': Object.freeze(['feature']),
    'lr-map-feature-leave': Object.freeze(['feature']),
    'lr-map-contextmenu': Object.freeze(['feature']),
    'lr-map-pick': Object.freeze(['feature']),
    'lr-map-marker-activate': Object.freeze(['marker']),
  });

  protected static override readonly ownedCollectionProperties = Object.freeze([
    'center',
    'mapStyle',
    'mapStyleDark',
    'overlays',
    'choropleth',
    'markers',
    'dataLayers',
    'images',
    'styleOverrides',
    'interactiveBasemapLayers',
  ]);
  /** The retained raw values are opaque after their schema projections below admit them. */
  protected static override readonly identityCollectionProperties = Object.freeze([
    'markers',
    'dataLayers',
    'images',
    'styleOverrides',
  ]);
  protected static override readonly identityCollectionObjectProperties = Object.freeze([
    'mapStyle',
    'mapStyleDark',
    'choropleth',
    'overlays',
  ]);

  static override styles = [LyraElement.styles, styles, srOnly, mapPlaybackControlStyles, mapHoverReadoutStyles];
  // oxlint-disable-next-line no-unused-private-class-members -- read by name through changed.has('hoverReadoutRevision').
  @state() private hoverReadoutRevision = 0;
  // @renderController MapHoverReadout
  private readonly hoverReadout = new MapHoverReadout<LyraMapHoverReadoutDetail>(this, () => { this.hoverReadoutRevision++; });
  private hoverFormatter?: LyraMapHoverReadoutFormatter;

  /** Formats a cursor-following readout or samples any caller-owned data at the supplied coordinate.
   * Return plain text to show, or null or undefined to hide. Keyboard focus inspects the map center.
   * The default is off. */
  @property({ attribute: false })
  get hoverReadoutFormatter(): LyraMapHoverReadoutFormatter | undefined { return this.hoverFormatter; }
  set hoverReadoutFormatter(value: LyraMapHoverReadoutFormatter | undefined) {
    const previous = this.hoverFormatter;
    const formatter = typeof value === 'function' ? value : undefined;
    if (previous === formatter) return;
    this.hoverFormatter = formatter;
    this.hoverReadout.clear();
    this.requestUpdate('hoverReadoutFormatter', previous);
  }
  private readonly hostDescription = new HostDescriptionController(
    this, () => {
      try { return (this.session.map?.getCanvas?.() as HTMLCanvasElement | undefined) ?? null; }
      catch { return null; }
    },
  );

  /** Starts the shared optional-peer import without constructing a map. Returns false when the
   * peer is unavailable, so applications can decide whether to render their own fallback before
   * connecting an element. */
  static preload(engine: LyraMapEngine = 'modular'): Promise<boolean> {
    return (engine === 'maplibre' ? loadMaplibre() : loadModularMap()).then((module) => module !== null);
  }

  constructor() {
    super();
    new ThemeWatcher(this, () => {
      this.session.engine.selectBasemap();
      this.session.scene.renderer?.refreshPresentation();
      if (!this.session.paint.syncPaintTheme()) return;
      const coordinated = this.session.paint.refreshThemePaint();
      this.session.legend.isLine = this.session.legend.describesLine();
      if (!coordinated) this.session.drawing.controller?.repaint();
    });
    new GlassScrollLayer(this, '[part="legend"]');
    // A scene page button disables itself on the first or last page; focus moves to the other.
    repairControlFocusOnUpdate(this);
  }
  private _projection?: LyraMapProjection;
  /** Optional projection override. Unset follows the current mapStyle, including its full
   * projection expression. Invalid values normalize to unset. Clearing restores that style's
   * captured projection. Same-style changes are covered by whenIdle(), not a new style-load event. */
  @property({ reflect: true, hasChanged: () => true, converter: {
    fromAttribute: (value: string | null) => normalizeMapProjection(value),
    toAttribute: (value: LyraMapProjection | undefined) => value ?? null,
  } })
  get projection(): LyraMapProjection | undefined { return this._projection; }
  set projection(value: LyraMapProjection | undefined) {
    markVetoGuardWrite(this.session.controls.projectionGuard);
    const old = this._projection; this._projection = normalizeMapProjection(value);
    this.requestUpdate('projection', old);
  }

  private _terrain?: LyraMapTerrain | null;
  /** Optional terrain override using an existing raster-dem source in mapStyle. Exaggeration
   * defaults to 1 and must be finite and nonnegative (there is no upper cap). Null disables
   * terrain; undefined restores the current style's terrain. The value is snapshotted on assignment.
   * Invalid configuration or unavailable capabilities show the localized map fallback; reconnect
   * or assign a valid mapStyle to retry. Sources remain caller-owned. Await whenIdle() after changes. */
  @property({ attribute: false, hasChanged: () => true })
  get terrain(): LyraMapTerrain | null | undefined { return this._terrain; }
  set terrain(value: LyraMapTerrain | null | undefined) {
    const { controls } = this.session;
    markVetoGuardWrite(controls.terrainGuard);
    const old = this._terrain;
    try { this._terrain = admitMapTerrain(value); controls.terrainInvalid = false; }
    catch { this._terrain = undefined; controls.terrainInvalid = true; }
    this.requestUpdate('terrain', old);
  }

  /** Initial and controlled map center as `[longitude, latitude]`. Once the camera settles after
   * a user gesture or `fitBounds()`, it holds that camera (see `lr-map-view-change`), so a map
   * rebuilt after a reconnect opens where the user left it. Assigning a value the map already
   * shows moves nothing; an assignment that interrupts an animation or gesture applies `zoom`
   * too, so the camera never keeps a half-finished axis.
   *
   * Compared by value against the last value assigned: a new array holding the same two numbers
   * is not a new request, even after a gesture, fit or camera command, so a framework that
   * rebuilds an equal array on every render never pulls the map back over the user's pan. A
   * different value still moves the camera; `jumpTo()` is the explicit way to re-centre.
   * @default [0, 0]
   */
  @property({ type: Array })
  get center(): readonly [number, number] {
    return this.session.camera._center;
  }
  set center(value: readonly [number, number]) {
    const { camera } = this.session;
    if (camera.hasAssignedCenter && sameCenterValue(value, camera.assignedCenter)) return;
    camera.hasAssignedCenter = true;
    camera.assignedCenter = snapshotCenter(value);
    camera._center = value;
  }
  /** Initial and controlled map zoom level. Tracks the settled camera and reconciles the same way
   * as `center`. Clamped into the zoom limits (`minZoom`/`maxZoom`, `[0, 22]` by default). */
  @property({ converter: blankNumberConverter(2) }) zoom = 2;

  /**
   * Lowest zoom level the camera may reach, in `[0, 24]`. Unset leaves the engine's own floor, `0`.
   * Forwarded to the engine at construction and live: gestures, `zoom`, `fitBounds()`,
   * `fitToData()`, the URL `hash` and the camera commands all stay inside the limits. Raising it
   * above the camera moves the camera to the limit and writes the clamped value into `zoom`,
   * without an `lr-map-view-change`. A non-finite value counts as unset; when both limits are set
   * and `minZoom` exceeds `maxZoom`, both are ignored (with a dev-mode warning).
   */
  @property({ converter: blankNumberConverter(undefined), attribute: 'min-zoom' }) minZoom?: number;

  /**
   * Highest zoom level the camera may reach, in `[0, 24]`. Unset leaves the engine's own ceiling,
   * `22` (or `minZoom` when that is higher). Forwarded and enforced exactly like `minZoom`; a
   * `fitBounds()`/`fitToData()` `maxZoom` above it is lowered to it.
   */
  @property({ converter: blankNumberConverter(undefined), attribute: 'max-zoom' }) maxZoom?: number;

  /** Whether either zoom limit is set to a usable value, so construction forwards them. */
  private get zoomLimitsRequested(): boolean {
    return [this.minZoom, this.maxZoom].some(value => typeof value === 'number' && Number.isFinite(value));
  }

  /** `[min, max]` zoom limits, normalized into `[0, 24]`; an inverted explicit pair is ignored. */
  private get zoomLimits(): readonly [number, number] {
    const explicit = (value: unknown): number | undefined =>
      typeof value === 'number' && Number.isFinite(value) ? finiteRange(value, 0, 0, 24) : undefined;
    const min = explicit(this.minZoom), max = explicit(this.maxZoom);
    if (min !== undefined && max !== undefined && min > max) {
      if (DEV_DIAGNOSTICS) devWarnOnce('lyra-map-zoom-limits-inverted', `<${this.localName}>: minZoom ${min} exceeds maxZoom ${max}; both limits are ignored.`);
      return DEFAULT_ZOOM_LIMITS;
    }
    const lower = min ?? 0;
    return [lower, max ?? Math.max(22, lower)];
  }

  /** Screen padding kept clear on each side of the viewport: the camera centre, and every fit, are
   *  measured inside it, so a panel or toolbar covering part of the map does not hide what the map
   *  frames. Sides are physical (not logical) pixels; an omitted side is `0`, and a negative or
   *  non-finite side counts as `0`. It is applied persistently, so it also shapes the `bounds`
   *  that `lr-map-view-change` and `lr-map-move` report (the visible box inside the padding).
   *  Changing it keeps the geographic centre fixed and shifts the picture; it is not reported as a
   *  camera change. Applied to the engine once it exists. */
  @property({ attribute: false }) cameraPadding?: LyraMapPadding;

  /** Optional canvas extent. A connected same-document composed ancestor, or `'viewport'`,
   * expands the canvas while controls, legend, camera framing and padded visible bounds use the
   * host. The target must contain the whole host. Translation and positive axis-aligned scale are
   * supported; rotation, skew, perspective, disconnected targets and noncontaining allocations
   * restore host layout. Ordinary ancestor clipping still applies. Authored cameraPadding adds
   * space inside the host; clearing this property restores the original allocation. */
  @property({ attribute: false }) canvasTarget?: LyraMapCanvasTarget;

  /** Whether the constructed peer repeats the world horizontally. `undefined` leaves MapLibre's
   * own default in force. Construction-only; set before the map is created. */
  @property({ attribute: false }) renderWorldCopies?: boolean;

  /**
   * Whether the constructed peer re-requests raster, raster-DEM and vector tiles when their HTTP
   * `Cache-Control`/`Expires` headers say they expired. Defaults to `true`, which leaves the
   * engine's own default in force and loads tiles with `fetch()` (governed by a page's CSP
   * `connect-src`). Set `refresh-expired-tiles="false"` to forward `refreshExpiredTiles: false`:
   * expired tiles are then kept, and plain raster tiles may load through an `<img>` element
   * (governed by `img-src`; CORS is still required). It is a `true`-defaulting boolean, so it uses
   * `trueDefaultBooleanConverter`. Construction-only; a later change takes effect after the
   * component is disconnected and reconnected.
   */
  @property({ attribute: 'refresh-expired-tiles', converter: trueDefaultBooleanConverter })
  refreshExpiredTiles = true;

  /**
   * Box the map may not pan outside, `[[west, south], [east, north]]`, or `null` for unconstrained.
   *
   * Exists because reaching for `map.setMaxBounds()` through the `.map` escape hatch can wedge
   * maplibre-gl: at a sub-1 fractional zoom in a wide container, constraining to the full world box
   * has been observed to leave `getZoom()` returning `null` permanently, after which every frame
   * throws from inside the peer's own matrix math and the canvas never paints again -- a blank map,
   * with nothing thrown at the call site to attribute it to. Going through this property applies
   * the same call, then checks the camera survived it. A camera below zoom 1 (fractional zoom
   * included) is tolerated: a rejected box is retried once from zoom 1 and the zoom and centre
   * that were showing are restored, so the limit applies to a map that currently shows the whole
   * world. If the box still cannot be applied the constraint is dropped, so the worst case is an
   * unconstrained map plus a dev-mode warning rather than a blank one. A malformed box (not exactly
   * two corners of two coordinates read as own data, or a coordinate that is not a number or
   * numeric string) is ignored rather than coerced.
   */
  @property({ attribute: false }) maxBounds: LyraMapBounds | null = null;

  /**
   * Standard controls to add, `{ navigation, scale, geolocate, attribution }`, each `true`, `false`
   * or an options object with a `position` corner (and, for `scale`, a `unit` of `'metric'` or `'imperial'`). The
   * element adds the control once the map exists, moves it when only its corner changes, replaces
   * it for other option changes and removes
   * it when it is dropped, instead of an application importing the engine's control classes and
   * calling `map.addControl()` itself.
   *
   * The controls are the engine's own, styled with Lyra tokens and exposing the `navigation`,
   * `zoom-in`, `zoom-out`, `compass` and `scale` parts. Their button names come from the `zoomIn`,
   * `zoomOut` and `mapResetNorth` strings and are re-applied when `lang`, `locale` or `strings`
   * change, so they follow a live language switch. Geolocation starts only from user activation;
   * failures emit sanitized codes and localized feedback. Attribution is enabled by default;
   * explicit false disables it. Custom attribution accepts escaped text or guarded HTTP(S) links;
   * invalid custom credits leave provider attribution visible. The visual and keyboard order within
   * each corner follows each control's `order` (default 0), with ties in the order navigation, scale,
   * geolocate, globe, terrain, attribution, regardless of import completion order.
   * A requested control
   * whose code cannot load leaves localized feedback while the map remains usable.
   * `layers` adds a native disclosure at the bottom inline-end by default. Basemaps, overlay
   * groups and optional per-overlay pickers read the selection from its options and emit
   * `lr-map-layer-change`. A picker is single-choice (its value shows in its summary) or
   * `multiple`, can be disabled apart from its overlay, and an entry with `toggle: false` is a
   * standalone picker without a visibility checkbox. Choices accept a decorative `icon` path
   * record and `color`. The open disclosure takes space in its corner like other controls and
   * closes on a press outside it or on Escape.
   */
  @property({ attribute: false }) controls?: Readonly<LyraMapControls>;

  /** URL fragment ownership of the camera. With the default `hashFormat`, `true` owns the named
   * field `map` (`#map=zoom/lat/lng[/bearing[/pitch]]`) and a string owns that field name; unset
   * does not read or write the URL. Other `&`-separated fragment tokens are preserved.
   *
   * A valid camera in the URL when the map is constructed takes precedence over a queued initial
   * fit or camera command. An absent, unrelated or malformed fragment does not suppress the fit: only a valid camera
   * in the owned field or token counts. A malformed owned value is left untouched, and the camera
   * is not written over it until navigation replaces it. Disabling leaves the URL intact. Two
   * connected maps cannot own the same window/key; the first owner keeps it.
   * Any value other than false, null or undefined loads the URL ownership runtime on demand. The
   * map is constructed once it has loaded, and URL feedback appears then; whenIdle() covers it.
   * If that runtime cannot be loaded, the URL is left untouched with localized control feedback. */
  @property({ attribute: false }) hash: boolean | string = false;

  /** Fragment form that `hash` reads and writes. `'named'` (default) uses a `key=` field.
   * `'unnamed'` uses the raw engine's unnamed form, `#zoom/lat/lng[/bearing[/pitch]]`, so existing
   * deep links keep working: the camera is the leading token without `=`, named fields after it
   * are preserved, and a fragment made only of named fields gets the camera prepended. `'unnamed'`
   * takes `hash = true`; a string `hash` is invalid and shows the localized hash feedback. Two
   * maps cannot own the unnamed token of one window, but one may own it beside named owners. */
  @property({ attribute: 'hash-format', converter: HASH_FORMAT }) hashFormat: LyraMapHashFormat = 'named';
  @state() private hashIssue?: 'mapHashConflict' | 'mapHashInvalid' | 'mapControlUnavailable';
  @state() private controlIssue?: 'mapControlUnavailable' | 'mapGeolocatePermissionDenied' |
    'mapGeolocatePositionUnavailable' | 'mapGeolocateTimeout' |
    'mapGeolocateError' | 'mapGeolocateOutOfBounds';

  @state() private sceneControlIssue = false;
  /** Requested controls whose lazy installation is still pending on the constructed map. */
  @state() private controlOutlines: readonly NormalizedMapControlOptions[] = [];

  /**
   * Where the content slotted into `anchor` sits, `[longitude, latitude]`, or `null`/`undefined`
   * for none. The slotted content (a feature's details, say) is placed above the point, flipped
   * below it near the top edge and kept inside the map, follows the point as the camera moves and
   * is hidden while the point is off screen or the map is not ready. Use the `lngLat` of an
   * `lr-map-click` to anchor content to a clicked feature. See the `anchor` slot. The first
   * coordinate loads the anchor placement runtime on demand; placement, already asynchronous,
   * follows once it has loaded, and the anchor stays hidden if it cannot be loaded.
   */
  @property({ attribute: false }) anchorLngLat?: readonly [number, number] | null;
  /** Additional clipping boundaries intersected with map allocation. Accepts a connected Element
   * or a dense array of at most 32 connected same-document Elements. An empty array adds none.
   * Invalid boundaries hide the anchor until corrected; caller arrays are never retained or mutated.
   * Also the default of every `lr-map-anchor` child whose own `boundary` is `undefined`. */
  @property({ attribute: false }) anchorBoundary?: LyraMapAnchorBoundary;
  /** Nonnegative finite CSS-pixel logical insets inside the map allocation, in addition to the
   * existing 8px placement padding. Missing edges default to zero; invalid values/accessors hide
   * the anchor. The panel shifts inside the available area when its on-map target lies outside
   * that area, without changing the camera or coordinate. Oversized valid edges collapse available
   * allocation and hide the anchor. Caller data is not mutated. Also the default of every
   * `lr-map-anchor` child whose own `safeArea` is `undefined`. */
  @property({ attribute: false }) anchorSafeArea?: LyraMapAnchorSafeArea;
  /** Application chrome to keep anchors clear of, instead of a hand-measured `anchorSafeArea`: a
   * floating header, a search bar, a side sheet. The map observes each element's size, page
   * scrolling and the visual viewport (once per animation frame), intersects each element with the
   * map and reserves its overlap on the cheapest logical edge: a full-width header reserves
   * `blockStart`, a full-height side panel its inline edge. Use `anchorAvoidSides` to name the side
   * of an obstacle instead. Obstacles that are not rendered (detached, zero-size, `display: none`
   * or `visibility: hidden`, also when inherited) reserve nothing; a change to an obstacle's own
   * `style`, `class` or `hidden` attribute re-measures. The result is folded into `anchorSafeArea`
   * edge by edge (the larger inset wins) for the `anchor` slot and every `lr-map-anchor` child
   * without its own `safeArea`. Property only; the array is not retained beyond its elements, and
   * removing them or disconnecting the map stops every observer. */
  @property({ attribute: false }) anchorAvoid?: readonly Element[];
  /** Obstacles to keep anchors on a named side of, for chrome whose cheapest edge changes with its
   * size: a floating search bar whose results list opens becomes taller than it is wide, and the
   * cheapest edge would then squeeze the panel into a column beside it. Each `{ element, side }`
   * entry is observed and measured like an `anchorAvoid` element, but reserves the map edge that
   * keeps anchors on `side` of it: `'block-end'` below it, `'block-start'` above it,
   * `'inline-start'`/`'inline-end'` before or after it in the map's reading direction (they swap
   * under RTL), `'auto'` (also for an unknown side) the cheapest edge. A separate list rather than
   * richer `anchorAvoid` entries keeps `anchorAvoid` a plain element array for existing readers;
   * an element in both lists takes its side from here, and one only here is added. Entries are
   * read once on assignment, so assign a new array to change a side. Property only. */
  @property({ attribute: false }) anchorAvoidSides?: readonly LyraMapAnchorAvoidObstacle[];
  /** Extra CSS pixels kept free beyond each `anchorAvoid` obstacle, so an anchor never sits flush
   * against the chrome it avoids. Added only to the edges an obstacle actually reserves; a free
   * edge stays zero. Nonnegative and finite; anything else is `0`. Default `0`. Set from the
   * `anchor-avoid-gap` attribute. */
  @property({ converter: blankNumberConverter(0), attribute: 'anchor-avoid-gap' }) anchorAvoidGap = 0;
  /** Application chrome the native and initialization control corners keep clear of, instead of a
   * hand-measured `--lr-map-controls-inset-*`: a floating search card, a side sheet, a toolbar
   * overlaid on the map. Measured like `anchorAvoid` (each element's size, page scrolling and the
   * visual viewport, once per animation frame): each element's overlap with the map is reserved on
   * its cheapest logical edge and added to that edge's `--lr-map-controls-inset-*`, so every
   * corner stack, the legend and the pick, drawing and scene bars clear it, and the authored inset
   * then works as the gap beyond it. Property only; the array is not retained beyond its elements,
   * and removing them or disconnecting the map stops every observer. */
  @property({ attribute: false }) controlsAvoid?: readonly Element[];
  /** Adds a localized close action and nonmodal Escape ownership. Opening never moves focus. */
  @property({ type: Boolean, attribute: 'anchor-closable' }) anchorClosable = false;
  /**
   * Shape of the `anchorClosable` close action. `'text'` (the default) is a bordered button showing
   * the localized `close` string. `'icon'` matches the close button of `lr-map-anchor`: a borderless
   * icon button named by the localized `close` string, showing the library close glyph (replace it
   * through the `anchor-close-icon` slot) and painting hover and press from the
   * `--lr-map-popup-close-button-*` properties. Unsupported values normalize to `'text'`. Reflects
   * as the `anchor-close-appearance` attribute.
   */
  @property({ converter: ANCHOR_CLOSE_APPEARANCE, attribute: 'anchor-close-appearance', reflect: true })
  get anchorCloseAppearance(): LyraMapAnchorCloseAppearance {
    return this._anchorCloseAppearance;
  }
  set anchorCloseAppearance(next: LyraMapAnchorCloseAppearance) {
    const normalized = ANCHOR_CLOSE_APPEARANCE.normalizeReflected(this, 'anchor-close-appearance', next);
    const old = this._anchorCloseAppearance;
    if (old === normalized) return;
    this._anchorCloseAppearance = normalized;
    this.requestUpdate('anchorCloseAppearance', old);
  }
  private _anchorCloseAppearance: LyraMapAnchorCloseAppearance = 'text';
  /** Stops `anchor-body` scrolling: it becomes a column that shrinks the slotted content to the
   * panel, so a card with a fixed header can scroll its own details region with no wrapper. The
   * body then reserves no close room; the card's header reads `--lr-map-anchor-close-reservation`
   * itself. Default `false`. Reflects as the `anchor-fill` attribute. */
  @property({ type: Boolean, attribute: 'anchor-fill', reflect: true }) anchorFill = false;
  /** Defers native construction until visible (default), browser idle time (`idle`), immediate
   * admission (`eager`), or the first user input on the element (`interaction`): a pointer press,
   * touch, wheel, key press or click anywhere on it. Until then an `interaction` map shows its
   * placeholder with a localized `initialization-activate` button, so keyboard and assistive
   * technology users can start it too; focus moves to the map once it has been built from that
   * button. `whenIdle()` and `whenStyleReady()` wait for construction, so they settle only after
   * that input (or `initializationDelay`). Changing this before construction reschedules
   * admission; a live map is retained. */
  @property() initialization: LyraMapInitialization = 'visible';
  /** With `initialization="interaction"`, also constructs the map this many milliseconds after it
   * connected when no input arrived first. Unset (default) waits for input only; other modes ignore
   * it. A negative or non-finite value counts as unset. */
  @property({ converter: blankNumberConverter(undefined), attribute: 'initialization-delay' }) initializationDelay?: number;
  private get safeInitializationDelay(): number | undefined {
    const delay = this.initializationDelay;
    return typeof delay === 'number' && Number.isFinite(delay) && delay >= 0 ? finiteDuration(delay, 0) : undefined;
  }

  private _mapStyle?: Readonly<LyraMapStyleSpecification> | string;
  #mapStyleSource?: Readonly<LyraMapStyleSpecification> | string;
  #mapStyleRevision = 0;
  private _mapStyleDark?: Readonly<LyraMapStyleSpecification> | string;
  #mapStyleDarkSource?: Readonly<LyraMapStyleSpecification> | string;
  #mapStyleDarkRevision = 0;
  @state() private activeMapStyle?: Readonly<LyraMapStyleSpecification> | string;

  /** Required MapLibre style URL or peer-neutral style specification. No provider is contacted
   * unless a consumer assigns this property. Generated text accepts a nonempty glyph URL or
   * native font-faces with at most 64 families, 256 faces per family and 64 Unicode ranges per face. */
  @property({ attribute: false })
  get mapStyle(): Readonly<LyraMapStyleSpecification> | string | undefined { return this._mapStyle; }
  set mapStyle(value: Readonly<LyraMapStyleSpecification> | string | undefined) {
    if (value === this.#mapStyleSource) return;
    const revision = ++this.#mapStyleRevision;
    this.#mapStyleSource = value;
    if (value === this._mapStyle) return;
    const previous = this._mapStyle;
    const snapshot = snapshotMapStyle(value, ownerWindow(this)) as Readonly<LyraMapStyleSpecification> | string | undefined;
    if (revision !== this.#mapStyleRevision) return;
    this._mapStyle = snapshot;
    this.session.engine.selectBasemap();
    this.requestUpdate('mapStyle', previous);
  }
  /** Optional dark-scheme basemap URL or style specification. Assign together with mapStyle,
   * the light-scheme fallback. Both engines restore overlays and generated layers on a swap.
   * The inherited CSS color-scheme selects the branch, with the system preference as fallback. */
  @property({ attribute: false })
  get mapStyleDark(): Readonly<LyraMapStyleSpecification> | string | undefined { return this._mapStyleDark; }
  set mapStyleDark(value: Readonly<LyraMapStyleSpecification> | string | undefined) {
    if (value === this.#mapStyleDarkSource) return;
    const revision = ++this.#mapStyleDarkRevision;
    this.#mapStyleDarkSource = value;
    if (value === this._mapStyleDark) return;
    const previous = this._mapStyleDark;
    const snapshot = snapshotMapStyle(value, ownerWindow(this)) as Readonly<LyraMapStyleSpecification> | string | undefined;
    if (revision !== this.#mapStyleDarkRevision) return;
    this._mapStyleDark = snapshot;
    this.session.engine.selectBasemap();
    this.requestUpdate('mapStyleDark', previous);
  }
  private _legend = EMPTY_MAP_LEGEND;
  #legendSource?: unknown;
  #legendRevision = 0;
  private _legendProjection = EMPTY_MAP_LEGEND_PROJECTION;
  /** Immutable, bounded entries rendered in the optional map legend. Omitted swatch patterns
   * default to 'solid'. Use distinct patterns for categories that need a non-color cue. */
  @property({ attribute: false })
  get legend(): readonly LyraMapLegendEntry[] {
    return this._legend;
  }
  set legend(value: readonly LyraMapLegendEntry[]) {
    if (value === this.#legendSource) return;
    const revision = ++this.#legendRevision;
    this.#legendSource = value;
    if (value === this._legend) return;
    const previous = this._legend;
    const normalized = normalizeMapLegend(value);
    if (revision !== this.#legendRevision) return;
    this._legend = normalized.entries;
    this._legendProjection = normalized.projection;
    this.session.legend.grouped = normalized.grouped;
    this.requestUpdate('legend', previous);
  }

  private _legendGradient: readonly (readonly [number, string])[] = Object.freeze([]);
  #legendGradientSource?: unknown;
  #legendGradientRevision = 0;
  /**
   * Renders the legend as a **continuous** gradient bar with endpoint labels instead of (or
   * alongside) the discrete `legend` swatches — the standard key for a choropleth, whose
   * `interpolate` fill is itself a continuous ramp that discrete rows cannot honestly describe.
   *
   * Takes the same `[value, color]` stop shape as `choropleth.stops`, so the usual assignment is
   * `legendGradient = myChoropleth.stops`. A dev-mode diagnostic reports an independently authored
   * copy that drifts from the layer. Stops are sorted ascending, bounded, and filtered to finite
   * values carrying a CSS-parsable color; fewer than two usable stops render no bar at all, since a
   * one-stop "gradient" is a flat block that describes nothing. A logarithmic choropleth samples
   * the same exponential interpolation in its visible key.
   *
   * Endpoint labels default to this component's locale-aware formatting of the lowest and highest
   * stop values; `legendGradientLoLabel`/`legendGradientHiLabel` override them.
   */
  @property({ attribute: false })
  get legendGradient(): readonly (readonly [number, string])[] {
    return this._legendGradient;
  }
  set legendGradient(value: readonly (readonly [number, string])[]) {
    if (value === this.#legendGradientSource) return;
    const revision = ++this.#legendGradientRevision;
    this.#legendGradientSource = value;
    if (value === this._legendGradient) return;
    const previous = this._legendGradient;
    const normalized = normalizeMapLegendGradient(value);
    if (revision !== this.#legendGradientRevision) return;
    this._legendGradient = normalized;
    this.requestUpdate('legendGradient', previous);
  }
  /** Overrides the low endpoint's caption; defaults to the lowest stop value, locale-formatted. */
  @property({ attribute: 'legend-gradient-lo-label' }) legendGradientLoLabel: string | null = null;
  /** Overrides the high endpoint's caption; defaults to the highest stop value, locale-formatted. */
  @property({ attribute: 'legend-gradient-hi-label' }) legendGradientHiLabel: string | null = null;

  private _legendGradientTicks = EMPTY_LEGEND_GRADIENT_TICKS;
  #legendGradientTicksSource?: unknown;
  #legendGradientTicksRevision = 0;
  /**
   * Labelled marks under the legend gradient bar, `[{ value, label? }]` or bare numbers, at their
   * position on the ramp. Values are in the data's own units, so a logarithmic ramp keeps its marks
   * at the true data positions. Bounded to 16, sorted ascending and de-duplicated; a mark outside
   * the ramp's lowest and highest stop is not drawn. Without a `label` a mark reads the
   * locale-formatted value. Marks mirror under RTL together with the bar.
   *
   * Ticks accompany `legendGradient` or the ramp `choroplethLegend` derives; without a gradient they
   * render nothing. With `choroplethLegend`, assigning ticks replaces the derived marks (the
   * interior stop values), and assigning an empty array draws none.
   */
  @property({ attribute: false })
  get legendGradientTicks(): readonly LyraMapLegendGradientTick[] {
    return this._legendGradientTicks;
  }
  set legendGradientTicks(value: readonly (number | LyraMapLegendGradientTick)[]) {
    if (value === this.#legendGradientTicksSource) return;
    const revision = ++this.#legendGradientTicksRevision;
    this.#legendGradientTicksSource = value;
    const previous = this._legendGradientTicks;
    const normalized = normalizeMapLegendGradientTicks(value);
    if (revision !== this.#legendGradientTicksRevision) return;
    this._legendGradientTicks = normalized;
    this._legendGradientTicksAssigned = isRuntimeArray(value);
    this.requestUpdate('legendGradientTicks', previous);
  }
  @state() private _legendGradientTicksAssigned = false;

  /**
   * Derives the legend from `choropleth`. A `'step'` ramp renders one swatch row per band
   * (`< 10`, `10 – 20`, `≥ 50`, numbers formatted for the locale), because a continuous bar would
   * misdescribe discrete bands; a `'linear'` or `'logarithmic'` ramp renders the gradient bar from
   * `choropleth.stops` with its interior stops as ticks. When `choropleth.noData` is set, a
   * hatched swatch captioned with its `label` (or the localized "No data") joins the key.
   *
   * An explicit `legendGradient` replaces the derived bar and an explicit `legend` renders ahead
   * of the derived rows, so a key can still be authored by hand. Default `false`.
   */
  @property({ type: Boolean, attribute: 'choropleth-legend', reflect: true })
  choroplethLegend = false;

  /** Counts from the latest bounded legend normalization. `truncated` covers omitted rows or
   * shortened labels; the returned record is frozen and never aliases caller input. Read-only --
   * derived from the live `legend` normalization, never assignable. The setter is a documented
   * no-op (matching `LyraChart.chartArea`'s pattern) so an accidental `.legendProjection=${x}`
   * Lit template binding degrades silently instead of throwing from inside lit-html's
   * property-commit. */
  get legendProjection(): LyraMapLegendProjection {
    return this._legendProjection;
  }
  set legendProjection(_value: LyraMapLegendProjection) {
    /* read-only, derived from the latest `legend` normalization; direct writes are silently ignored */
  }

  /**
   * Turns every legend row that carries a `value` into a keyboard-operable visibility toggle;
   * rows without one stay inert. Default `false`.
   *
   * Each toggle is an independently tabbable native `button`, so Enter and Space are the
   * platform's own activation and no roving tabindex is involved. The consequence is stated
   * rather than hidden: a 100-row interactive legend contributes 100 tab stops, exactly as a
   * 100-series `lr-chart` legend does. Each row also grows to the `--lr-icon-button-size` hit-area
   * floor; the legend panel's own `max-block-size`/`overflow: auto` contains the taller list.
   */
  @property({ type: Boolean, attribute: 'legend-interactive', reflect: true })
  legendInteractive = false;

  private _legendControlRole: LyraMapLegendControlRole = 'button';

  /**
   * How each keyed `legendInteractive` row's toggle control presents itself to assistive tech.
   * Inert while `legendInteractive` is unset, exactly like the toggle itself.
   *
   * - `'button'` (default) -- `<button aria-pressed>`.
   * - `'checkbox'` -- the SAME `<button>` element `renderLegendRow()` already renders, with its
   *   implicit role overridden to `role="checkbox"` and `aria-checked` in place of `aria-pressed`.
   *   A native `<input type="checkbox">` was considered and rejected: it would need its own
   *   swatch/label markup and its own click/keyboard wiring duplicated from the button branch,
   *   splitting `renderLegendRowContent()` in two. `<button role="checkbox">` keeps the swatch,
   *   the label, the click handler and the platform's own Enter/Space activation exactly as they
   *   are for the button branch -- only the two ARIA attributes differ, so the CSS in
   *   `map.styles.ts` (which targets `button[part~='legend-toggle']`, never a role or an ARIA
   *   state) needs no `'checkbox'`-specific rule.
   *
   * `aria-checked` tracks the same `visible` flag `aria-pressed` does, inverted from
   * `hiddenCategories`: a hidden category renders `aria-checked="false"`. Both states always
   * render explicitly (`"true"`/`"false"`), never a Lit `?aria-*` presence directive, which cannot
   * express the false state at all.
   */
  @property({ converter: LEGEND_CONTROL_ROLE, attribute: 'legend-control-role', reflect: true })
  get legendControlRole(): LyraMapLegendControlRole {
    return this._legendControlRole;
  }
  set legendControlRole(next: LyraMapLegendControlRole) {
    const normalized = LEGEND_CONTROL_ROLE.normalizeReflected(this, 'legend-control-role', next);
    const old = this._legendControlRole;
    if (old === normalized) return;
    this._legendControlRole = normalized;
    this.requestUpdate('legendControlRole', old);
  }

  /**
   * Renders a disclosure button inside the legend panel that collapses the key down to its header.
   * Default `false`.
   *
   * A collapsed panel hides the gradient bar, the rows, the `legend-limit` summary and the
   * trailing `legend` slot; the `legend-start` slot and the disclosure itself stay visible, so a
   * slotted header survives the collapse and the control that would restore the key is never the
   * thing the collapse hides.
   */
  @property({ type: Boolean, attribute: 'legend-collapsible', reflect: true })
  legendCollapsible = false;

  /**
   * Where the legend panel sits: a logical corner (`bottom-start`, the default, `bottom-end`,
   * `top-start`, `top-end`) or centred on one logical edge (`top`, `bottom`, `start`, `end`).
   * Logical, so `start` is the right edge under RTL. Every placement clears the native control
   * rows and the `--lr-map-controls-inset-*` reservation. Unsupported values normalize to
   * `'bottom-start'`. Reflects as the `legend-placement` attribute.
   */
  @property({ converter: LEGEND_PLACEMENT, attribute: 'legend-placement', reflect: true })
  get legendPlacement(): LyraMapLegendPlacement {
    return this._legendPlacement;
  }
  set legendPlacement(next: LyraMapLegendPlacement) {
    const normalized = LEGEND_PLACEMENT.normalizeReflected(this, 'legend-placement', next);
    const old = this._legendPlacement;
    if (old === normalized) return;
    this._legendPlacement = normalized;
    this.requestUpdate('legendPlacement', old);
  }
  private _legendPlacement: LyraMapLegendPlacement = 'bottom-start';

  /**
   * Which native control corners the legend panel clears. `'row'` (the default) lifts it above
   * the tallest corner of the top and bottom control rows, whichever corner that is. `'corner'`
   * clears only the corners in the panel's own logical column: a `bottom-start` legend sits just
   * above the bottom-start controls even when a tall zoom and geolocate column fills the
   * bottom-end corner. The centred `top` and `bottom` placements always clear the whole row. Keep
   * a `'corner'` legend narrow enough (`--lr-map-legend-max-inline-size`) not to reach the other
   * column. `'none'` reserves nothing for the controls: `--lr-map-legend-inset-block` and
   * `--lr-map-legend-inset-inline` then measure from the map edge alone (no control rows, no
   * `--lr-map-controls-inset-*`), for a legend in an application-owned footer lane; it may then
   * overlap native controls. Unsupported values normalize to `'row'`. Reflects as the
   * `legend-clearance` attribute.
   */
  @property({ converter: LEGEND_CLEARANCE, attribute: 'legend-clearance', reflect: true })
  get legendClearance(): LyraMapLegendClearance {
    return this._legendClearance;
  }
  set legendClearance(next: LyraMapLegendClearance) {
    const normalized = LEGEND_CLEARANCE.normalizeReflected(this, 'legend-clearance', next);
    const old = this._legendClearance;
    if (old === normalized) return;
    this._legendClearance = normalized;
    this.requestUpdate('legendClearance', old);
  }
  private _legendClearance: LyraMapLegendClearance = 'row';

  /**
   * Order the legend rows fill `--lr-map-legend-columns`. `'row'` (the default) places them across
   * each row of an equal-column grid. `'column'` fills each column top to bottom before the next,
   * so a sorted key reads down; each group heading then spans every column above its own rows,
   * which continue the column flow. In `'column'` flow `--lr-map-legend-group-columns` does not
   * apply. Unsupported values normalize to `'row'`. Reflects as the `legend-flow` attribute.
   */
  @property({ converter: LEGEND_FLOW, attribute: 'legend-flow', reflect: true })
  get legendFlow(): LyraMapLegendFlow {
    return this._legendFlow;
  }
  set legendFlow(next: LyraMapLegendFlow) {
    const normalized = LEGEND_FLOW.normalizeReflected(this, 'legend-flow', next);
    const old = this._legendFlow;
    if (old === normalized) return;
    this._legendFlow = normalized;
    this.requestUpdate('legendFlow', old);
  }
  private _legendFlow: LyraMapLegendFlow = 'row';

  /**
   * Whether a `legendCollapsible` panel is expanded. Defaults **open**, so adding only
   * `legendCollapsible` never hides an existing key; it does nothing at all while
   * `legendCollapsible` is unset.
   *
   * It is a `true`-defaulting boolean, so it uses `trueDefaultBooleanConverter` rather than Lit's
   * presence-based boolean converter, which cannot express `legend-open="false"` at all. The
   * reflection follows the same converter: open (the default) reflects as an ABSENT attribute and
   * collapsed reflects as `legend-open="false"`.
   *
   * Controlled public state, so -- exactly like `hiddenCategories` -- it deliberately survives a
   * disconnect and reconnect: the "reset transient open-state in `disconnectedCallback()`" rule
   * covers dropdown/preview/tooltip `@state`, not a documented property a host owns and re-reads.
   * A programmatic assignment reconciles the rendered panel without emitting
   * `lr-map-legend-panel-toggle-request`, so a controlled host cannot loop.
   */
  @property({ attribute: 'legend-open', reflect: true, converter: trueDefaultBooleanConverter })
  get legendOpen(): boolean { return this._legendOpen; }
  set legendOpen(value: boolean) {
    markVetoGuardWrite(this.session.legend.openGuard);
    const previous = this._legendOpen;
    this._legendOpen = value;
    this.requestUpdate('legendOpen', previous);
  }
  private _legendOpen = true;

  private _hiddenCategories: readonly string[] = EMPTY_HIDDEN_CATEGORIES;
  #hiddenCategoriesSource?: unknown;
  #hiddenCategoriesRevision = 0;
  /**
   * Complete controlled set of muted category keys, mirroring `lr-chart`'s `hiddenDatasets`.
   * Clone-owned and frozen; non-string, empty, whitespace-only and duplicate entries are dropped,
   * and at most 100 keys are retained. Honoured on the first render and the first MapLibre paint,
   * not only after a user toggle. An empty array deliberately means every category is visible.
   *
   * Controlled public state, so it deliberately survives a disconnect and reconnect: the
   * "reset transient open-state in `disconnectedCallback()`" rule covers dropdown/preview/tooltip
   * `@state`, not a documented property a host owns and re-reads.
   */
  @property({ attribute: false })
  get hiddenCategories(): readonly string[] {
    return this._hiddenCategories;
  }
  set hiddenCategories(value: readonly string[]) {
    markVetoGuardWrite(this.session.legend.categoriesGuard);
    if (value === this.#hiddenCategoriesSource) return;
    const revision = ++this.#hiddenCategoriesRevision;
    this.#hiddenCategoriesSource = value;
    if (value === this._hiddenCategories) return;
    const previous = this._hiddenCategories;
    const normalized = normalizeMapHiddenCategories(value);
    if (revision !== this.#hiddenCategoriesRevision) return;
    this._hiddenCategories = normalized;
    this.requestUpdate('hiddenCategories', previous);
  }
  /** Optional GeoJSON choropleth layer and value-to-color configuration. */
  @property({ attribute: false }) choropleth?: Readonly<LyraMapChoroplethLayer>;
  /** Point markers rendered over the map. Explicit IDs are unique-nonempty first-wins. An idless
   * marker is instead identified by its coordinate occurrence, so colocated idless markers remain
   * separate. At most the first 2,000 entries are inspected; use dataLayers with cluster for
   * larger collections. markersTruncated reports an omitted suffix. */
  @property({ attribute: false }) markers: readonly LyraMapMarker[] = [];
  /** Explicit marker ID to highlight as the current location. Whitespace is trimmed for lookup.
   * Empty or absent IDs highlight nothing. Selection is independent of focus, popup and camera. */
  @property({ attribute: 'selected-marker-id' }) selectedMarkerId = '';

  /** Focus a rendered marker by explicit ID without selecting it, opening a popup or moving the
   * camera. Returns true only when the marker owns focus. Await updateComplete after changing markers. */
  focusMarker(id: string): boolean {
    const element = this.session.markers.elementById(id);
    if (!this.isConnected || !element?.isConnected) return false;
    element.focus({ preventScroll: true });
    return activeElementIn(this.shadowRoot) === element;
  }

  /** Whether authored marker entries exceed the 2,000-entry inspection ceiling. */
  get markersTruncated(): boolean {
    const descriptor = getOwnDataDescriptor(this.markers, 'length');
    return typeof descriptor !== 'symbol' && typeof descriptor.value === 'number' && descriptor.value > MAX_MAP_MARKERS;
  }
  set markersTruncated(_value: boolean) {
    /* read-only, derived from `markers`; a binding or direct write is ignored rather than thrown */
  }

  /**
   * Additive GeoJSON layers rendered alongside the choropleth/markers -- each entry becomes a
   * source plus fill/line/circle layers. `sourceId` values are trimmed, must be nonempty, and retain
   * only their first occurrence. Defaults empty; at most 100 entries are inspected. Automatic
   * diffs inspect at most 10,000 features and 10,000,000 values (4,096 per feature, minimum
   * 50,000); larger changes use whole-source replacement or explicit updateSourceData().
   * When every previous and next feature has a unique string/number `id`, a reassignment reaches
   * the engine as an incremental updateData() diff: property changes, additions, removals, order
   * changes, and replaced geometry objects (sent as `newGeometry`, so a moved point re-tiles only
   * what it touches). Missing or duplicate ids, a changed bbox, a geometry that becomes null, or a
   * geometry mutated in place keep the whole-source setData() replacement.
   * Call requestUpdate() after intentionally mutating an opaque GeoJSON source in place.
   *
   * An entry opts into either of two other renderings, both strictly additive: `cluster` turns its
   * source into a natively clustered one (aggregate circle, count label, unclustered points), which
   * is what thousands of points need and what `markers` -- one real DOM element per entry -- cannot
   * be; `kind: 'heatmap'` replaces the geometry split with MapLibre's own `heatmap` layer. Neither
   * changes an entry that sets neither. `point` adds categorical circle paint and bounded SVG path
   * icons to ordinary or clustered points on the same source. `line` supports numeric ramps, category
   * colors, and constant or categorical dash patterns.
   * Explicit vector/raster/image/canvas entries add native external sources (up to 32); vector
   * entries name sourceLayer and line/circle/fill/symbol render families. HTTP(S) URL templates
   * use the engine transport contract and its CORS/provider behavior, without library response
   * byte ceilings. Image/canvas corners are TL/TR/BR/BL longitude/latitude pairs. Same-source
   * paint changes retain the source; supported native image/canvas setters retain update identity.
   * Optional text labels require a glyph-capable style and support bounded native expressions.
   */
  @property({ attribute: false }) dataLayers: readonly LyraMapDataLayer[] = [];

  /** Immutable native source/layer descriptors with stable IDs. Up to 128 sources and 128 layers
   * are snapshotted as bounded plain data (50,000 values, 10,000 entries per container and 1 MiB of
   * text in total); a rejected assignment shows the localized initialization failure. Canvas
   * sources retain only source.canvas by identity. A `geojson` source's `Feature` or
   * `FeatureCollection` `data` object is retained by identity instead, outside that budget, so
   * large data keeps native paint and layout expressions, filters, `minzoom`/`maxzoom`, symbol
   * layers, feature state and `before` ordering. Assigning a new data object updates the native
   * source in place (`setData`), keeping its layers and retiring its feature state; mutating the
   * retained object is not observed, and `updateSourceData()` forwards an incremental diff.
   * IDs must not collide with basemap/generated resources. Images, sources and layers replay in
   * dependency order after style changes; before targets refer to native layer IDs. A missing
   * target appends the layer. Hits skip a layer outside its zoom range, hidden, or with every
   * opacity known to be `0`. Direct mutation of registered peer IDs is unsupported.
   *
   * A layer's `source` may name a source of the basemap style itself (for example its vector
   * tiles, with a `source-layer`), so an application can restyle or highlight basemap features
   * without registering a copy of that source; the layer is restored after every style change
   * that still defines the source. Color-valued `paint` strings may be theme tokens (`var(--…)`),
   * `currentColor` or CSS color functions (`oklch()`, `color-mix()`, …): they resolve against this
   * host, convert to sRGB for the engine, and re-resolve when its theme changes. */
  @property({ attribute: false }) overlays: LyraMapOverlays = {};

  /** Immutable portable atlas images, prepared before registered symbol layers. Up to 1,024 stable
   * IDs accept sanitized inline SVG or CORS-readable SVG/PNG/JPEG/WebP URLs, within an aggregate
   * budget of 16,777,216 backing pixels and 8 MiB of encoded input. Explicit width/height
   * describe bounded backing pixels; pixelRatio changes logical size; `sdf: true` registers a
   * signed-distance-field image that `icon-color` recolors. Unchanged descriptors reuse
   * prepared pixels across updates and styles. Reassign to update/remove: an added, changed or
   * removed image is applied in place, without removing or re-adding the layers that use it.
   * Preparation failures reject readiness and show the localized initialization fallback. */
  @property({ attribute: false }) images: readonly LyraMapImage[] = [];

  /** Lazy atlas images: called with an image ID that a style layer needs and that neither
   * `images` nor the basemap sprite provides, through the engine's missing-image hook. Return (or
   * resolve to) an `images`-style descriptor with that same `id`, or nothing to leave it missing.
   * The descriptor is sanitized and rasterized like an `images` entry and shares its count, pixel
   * and byte budget; an image over budget, invalid or rejected stays missing (dev-mode warning)
   * without failing the map. Each ID is asked once per provider: its pixels are kept and re-added
   * after a `mapStyle` swap. Assigning `images` an ID the provider supplied hands it over to
   * `images`. Replacing or clearing the provider removes the images it supplied. The engine waits
   * for the provider before laying out the symbols that need the image, so `whenIdle()` covers it. */
  @property({ attribute: false }) imageProvider?: LyraMapImageProvider;

  /** Immutable paint/layout and placement overrides for existing basemap layers only. Each entry names one layer
   * by `layerId`, or selects every current style layer whose `source`, `sourceLayer` and
   * `layerType` match the fields it gives; an explicit id wins over a selector, and an earlier
   * selector over a later one, and selectors re-match after each style swap (`styleLayers` lists
   * the candidates). Generated and registered layers own their own paint. Removing an override
   * restores its original value; changing mapStyle captures a new baseline. Color-valued strings
   * that are CSS var() tokens, currentColor or CSS color functions resolve against this host and
   * update with its theme. Up to 64 entries and 32 properties per kind are admitted, and a
   * selector may expand to at most 1,024 layers in total. `before` moves the matched layers as a
   * stable group below a native layer or public overlay group; `null` appends above other layers.
   * Omission releases placement relative to surviving unowned successors; active managed placement
   * takes precedence and unrelated layers are never moved. Missing basemap subjects are deferred,
   * including their paint/layout, until a later reconciliation or style load finds them; observed
   * absence drops their old restoration baseline. Owned subjects remain invalid. External moves
   * observed before reconciliation become the baseline and win on release.
   * During resource reconciliation, changes solely relative to owned IDs follow controlled placement;
   * changes across surviving unowned layers still update the baseline. Missing anchors append with
   * a dev warning; self-anchors and cross-owner cycles reject before mutation. Placement shares the 128-group/4,096-layer budget with owned overlays. */
  @property({ attribute: false }) styleOverrides: readonly LyraMapStyleOverride[] = [];
  private trackRate = 1;

  /** Up to 16,384 timestamped WGS84 observations, in strictly increasing millisecond order.
   * Assignment snapshots the points, pauses playback and resets to the start. Invalid or empty tracks clear playback. */
  @property({ attribute: false })
  get playbackTrack(): readonly LyraMapTrackPoint[] { return this.session.playback.points; }
  set playbackTrack(input: readonly LyraMapTrackPoint[]) {
    this.setPlaybackTrack(input);
  }

  /** Snapshots the observations and resets playback. Enable allowEqualTimestamps to retain tied
   * observations in input order. At a tied time, progress reports the last index in its group. */
  setPlaybackTrack(input: readonly LyraMapTrackPoint[], options?: LyraMapPlaybackTrackOptions): void {
    return this.session.playback.setPlaybackTrack(input, options);
  }
  /** Playback rate multiplier, clamped to 0.0625–64. Nonfinite input restores normal speed. */
  @property({ attribute: 'playback-speed', converter: blankNumberConverter(1) })
  get playbackSpeed(): number { return this.trackRate; }
  set playbackSpeed(value: number) {
    const previous = this.trackRate;
    this.trackRate = finiteRange(value, 1, 1 / 16, 64);
    this.session.playback.player?.setRate(this.trackRate);
    this.requestUpdate('playbackSpeed', previous);
  }
  /** Trail and head paint. Assignment snapshots the styling without repositioning playback. */
  @property({ attribute: false })
  get playbackPaint(): LyraMapPlaybackPaint { return this.session.playback.paint; }
  set playbackPaint(value: LyraMapPlaybackPaint | undefined) {
    const { playback } = this.session;
    const previous = playback.paint;
    const paint = projectTrackPlaybackPaint(value);
    if (paint === previous) return;
    playback.paint = paint;
    playback.paintTrack();
    this.requestUpdate('playbackPaint', previous);
  }
  /** Shows route playback controls below the canvas. A track with a positive duration enables them. */
  @property({ attribute: 'playback-controls', type: Boolean, reflect: true }) playbackControls = false;

  /** Whether the connected map's track clock is currently running. */
  get playbackPlaying(): boolean { return this.isConnected && (this.session.playback.player?.playing ?? false); }
  /** Center on the playback head as it moves. Reduced motion follows observed positions with instant camera jumps. */
  @property({ attribute: 'playback-follow', type: Boolean }) playbackFollow = false;
  /** Easing duration for the follow camera in milliseconds, clamped to [0, 1000]. Defaults to instant jumps. */
  @property({ attribute: 'playback-follow-duration', converter: blankNumberConverter(0) }) playbackFollowDuration = 0;
  /** Fixed zoom while following, clamped to the map's zoom limits. Omit to retain the current zoom. */
  @property({ attribute: 'playback-follow-zoom', converter: blankNumberConverter(undefined) }) playbackFollowZoom?: number | undefined;
  /** Minimum follow zoom. Retains closer views and is overridden by a fixed playbackFollowZoom. */
  @property({ attribute: 'playback-follow-min-zoom', converter: blankNumberConverter(undefined) })
  playbackFollowMinZoom?: number | undefined;

  /** Start or resume playback, restarting at the beginning after reaching the end. Returns false without a connected multi-point track or in a document without a window. */
  playTrack(): boolean { return this.isConnected && (this.session.playback.player?.play() ?? false); }
  /** Pause at the current track time. */
  pauseTrack(): void { this.session.playback.player?.pause(); }
  /** Seek to a timestamp in milliseconds, clamped to the track range. A playing track continues unless it reaches the end. */
  seekTrack(time: number): boolean {
    const { playback } = this.session;
    if (!this.isConnected || !playback.player || !Number.isFinite(time)) return false;
    playback.player.seek(time);
    return true;
  }
  private followTrackHead(): void {
    const { playback } = this.session;
    if (!this.playbackFollow || !playback.trackHead || !this.isConnected) return;
    // Native camera events synchronously reflect center and zoom onto the host.
    if (this.session.updating) {
      this.scheduleAfterUpdate(() => this.followTrackHead(), 'map-playback-camera');
      return;
    }
    let zoom = this.playbackFollowZoom;
    if (!isFiniteCoordinate(zoom) && isFiniteCoordinate(this.playbackFollowMinZoom)) {
      const camera = this.session.map ? readPeerCamera(this.session.map) : undefined;
      if ((camera?.zoom ?? this.safeZoom) < this.playbackFollowMinZoom) zoom = this.playbackFollowMinZoom;
    }
    const options = { center: playback.trackHead, zoom };
    const duration = finiteRange(this.playbackFollowDuration, 0, 0, 1_000);
    // The shared camera path turns ease requests into jumps under reduced motion.
    if (duration > 0) this.easeTo({ ...options, duration });
    else this.jumpTo(options);
  }

  /**
   * Adds or replaces one owner's keyed contribution, for map applications composed of independent
   * layer modules that would otherwise share one `overlays` value. Each group's `sources`, `layers`,
   * `images` and `styleOverrides` are appended after the matching properties, groups in ascending
   * `order` (default 0) and then in the order their keys were first set, so later groups paint
   * above. IDs must stay unique across the property and every group, as within `overlays`. Every
   * change in one task is applied in a single update; `whenIdle()` resolves after the latest merged
   * state, never rejecting for a superseded write. Returns `false` for an empty key or a group that
   * is not a plain object. The group is used as given: replace it, never mutate it. Its fields are
   * read as own data properties; a group with an accessor, an unknown key or a field that is not
   * an array fails closed exactly like the same mistake in `overlays`, rather than being skipped.
   */
  setOverlayGroup(key: string, group: LyraMapOverlayGroup, options: LyraMapOverlayGroupOptions = {}): boolean {
    return this.session.model.setOverlayGroup(key, group, options);
  }

  /** Removes a keyed contribution and only its sources, layers, images and overrides. Returns
   *  whether the key was present. */
  removeOverlayGroup(key: string): boolean {
    return this.session.model.removeOverlayGroup(key);
  }
  @state() private dataLayerIssue = false;
  /** A basemap replacement the engine reported an error for while it loaded. The previous
   * engine, camera and caller-owned state stay live; the next loaded style clears it. */
  @state() private styleIssue = false;

  /** Settles after the projection runtime and the update its arrival schedules. */
  protected override async getUpdateComplete(): Promise<boolean> {
    const { model } = this.session;
    let complete = await super.getUpdateComplete();
    while (model.load) {
      await model.load;
      complete = await super.getUpdateComplete();
    }
    return complete;
  }

  /** Accessible name for MapLibre's focusable canvas; a host `aria-label` wins. Defaults to the
   *  localized `map` message, which an explicit empty string suppresses. */
  @property() label?: string;

  /** Optional engine. Set before connecting; changes take effect after disconnect/reconnect.
   * `modular` loads `@aceshooting/lyra-map`; `maplibre` explicitly selects the full `maplibre-gl`
   * peer. No engine is substituted when the selected peer is unavailable. */
  @property({ converter: MAP_ENGINE }) engine: LyraMapEngine = 'modular';

  /** True until the selected lazy-loaded map engine has settled (success or failure). */
  @state() private loading = true;

  /** Classified failure rendered as localized ordinary text and announced through the owner
   * document's assertive sink. */
  @state() private failure?: MapFailureReason;
  private readonly announcements = new AnnouncementSinkController(this, { eager: ['assertive'] });

  // Overridable instance field (not a direct `loadMaplibre()` call site) purely so tests can
  // inject a stubbed loader before the element ever connects -- matches docx-viewer's own
  // `loadLibrary` field/rationale exactly.
  private loadLibrary: (engine: LyraMapEngine) => ReturnType<typeof loadMaplibre> =
    engine => engine === 'maplibre' ? loadMaplibre() : loadModularMap();

  @query('[part="container"]') private containerEl?: HTMLElement;
  @query('[part="anchor"]') private anchorEl?: HTMLElement;
  @query('.anchor-boundary') private anchorBoundaryEl?: HTMLElement;
  /** Explicit basemap layer opt-in; all other basemap features remain noninteractive. Each entry
   * names one layer by `layerId`, or selects every current style layer whose `source`,
   * `sourceLayer` and `layerType` match the fields it gives (for example
   * `{ sourceLayer: 'poi', layerType: 'symbol' }`); an explicit id wins over a selector, and an
   * earlier selector over a later one. Selectors re-match after each style swap; `styleLayers`
   * lists what they match against. */
  @property({ attribute: false }) interactiveBasemapLayers: readonly LyraMapBasemapInteraction[] = [];
  /** Offer coordinate actions on secondary click or the canvas context-menu key. The copy item's
   * `mapCopyCoordinates` string receives `{lat}` and `{lng}` (locale-formatted, six decimals,
   * longitude wrapped into `[-180, 180]`), so an override such as `'Copy {lat}, {lng}'` shows the
   * point. The menu uses the map's `strings`; its own show, hide and select events stay inside
   * the map, and a menu that cannot open is dismissed. */
  @property({ type: Boolean, attribute: 'coordinate-menu' }) coordinateMenu = false;
  /** Optional external map URL with {lat} and {lng} placeholders, filled with six dot-separated
   * decimals and the longitude wrapped into `[-180, 180]`. */
  @property({ attribute: 'maps-url-template' }) mapsUrlTemplate = '';
  @state() private coordinateTarget?: LyraMapInteractionDetail;
  @state() private coordinateFeedback = '';

  /** Pick coordinates by clicking the map or using the localized center-pick button. */
  @property({ type: Boolean, attribute: 'pick-mode' })
  get pickMode(): boolean { return this._pickMode; }
  set pickMode(value: boolean) {
    markVetoGuardWrite(this.session.pointer.pickGuard);
    const previous = this._pickMode;
    this._pickMode = value;
    this.requestUpdate('pickMode', previous);
  }
  private _pickMode = false;
  /**
   * Opt-in keyboard activation: while the map canvas has focus, an unmodified Enter or Space
   * activates the interactive feature at the view centre (the camera centre, inside any
   * `cameraPadding`) exactly as a click there would, emitting `lr-map-click` with
   * `trigger: 'keyboard'`. Feature priority is the click's. Not active in pick mode, while drawing
   * is armed, or while the map is disabled or inert. Default `false` leaves both keys untouched.
   */
  @property({ type: Boolean, attribute: 'keyboard-activation' }) keyboardActivation = false;
  /** Arms bounded line or polygon drawing. The first accepted vertex starts the session.
   * Pick mode cancels drawing without automatic resumption. Completion/cancellation reset to none.
   * Drawing preserves pan/zoom and temporarily owns double-click zoom. Maximum 512 vertices.
   * Accepted edits update desired state synchronously; whenIdle() covers temporary resource preparation.
   * Arming loads the drawing runtime on demand: the controls render at once, and the session starts
   * once that runtime has loaded and the style is ready. whenIdle() also covers that load. */
  @property({ attribute: 'draw-mode', converter: DRAW_MODE }) drawMode: LyraMapDrawingMode = 'none';
  /** Shows localized on-map measurement labels while drawing or editing: each segment's length,
   * a polygon's closing segment and its area at the centroid, and a line's total length beside its
   * last vertex. Lengths and areas are great-circle measurements, as in the drawing metrics,
   * formatted in metric units with the component locale. The same total also appears, for
   * assistive technology, beside the vertex count. Default `false`. While the drawing controls are
   * shown, later vertex-count and total changes are announced politely, coalesced while dragging. */
  @property({ type: Boolean, attribute: 'drawing-measurements', reflect: true }) drawingMeasurements = false;
  /** What completing a new drawing does after `lr-map-draw-complete` has been dispatched. `'clear'`
   * (default) clears the temporary drawing and resets `drawMode`. `'edit'` keeps the completed shape
   * on the map as an explicit edit session, exactly as `editDrawing(detail)` would, synchronously
   * inside the same completion, so no listener needs to re-enter. Finishing that edit commits and
   * clears it. A completion listener that starts its own drawing or edit wins. Unsupported values
   * normalize to `'clear'`. Reflects as the `drawing-complete-behavior` attribute. */
  @property({ attribute: 'drawing-complete-behavior', converter: DRAWING_COMPLETE_BEHAVIOR, reflect: true })
  get drawingCompleteBehavior(): LyraMapDrawingCompleteBehavior {
    return this._drawingCompleteBehavior;
  }
  set drawingCompleteBehavior(next: LyraMapDrawingCompleteBehavior) {
    const normalized = DRAWING_COMPLETE_BEHAVIOR.normalizeReflected(this, 'drawing-complete-behavior', next);
    const old = this._drawingCompleteBehavior;
    if (old === normalized) return;
    this._drawingCompleteBehavior = normalized;
    this.requestUpdate('drawingCompleteBehavior', old);
  }
  private _drawingCompleteBehavior: LyraMapDrawingCompleteBehavior = 'clear';
  /** What finishing an edit session (Finish, `completeDrawing()`) does after its
   * `lr-map-draw-complete`. `'clear'` (default) commits and clears the edit, and a sticky mode
   * re-arms. `'keep'` commits and keeps the edit open on the map, so the committed shape stays
   * visible and editable and every later Finish commits again; cancel, Escape or
   * `cancelDrawing()` ends it, and only then does a `drawingSticky` mode re-arm. Applies to edits
   * opened by `drawingCompleteBehavior = 'edit'` and by `editDrawing()`. Unsupported values
   * normalize to `'clear'`. Reflects as the `drawing-finish-behavior` attribute. */
  @property({ attribute: 'drawing-finish-behavior', converter: DRAWING_FINISH_BEHAVIOR, reflect: true })
  get drawingFinishBehavior(): LyraMapDrawingFinishBehavior {
    return this._drawingFinishBehavior;
  }
  set drawingFinishBehavior(next: LyraMapDrawingFinishBehavior) {
    const normalized = DRAWING_FINISH_BEHAVIOR.normalizeReflected(this, 'drawing-finish-behavior', next);
    const old = this._drawingFinishBehavior;
    if (old === normalized) return;
    this._drawingFinishBehavior = normalized;
    this.requestUpdate('drawingFinishBehavior', old);
  }
  private _drawingFinishBehavior: LyraMapDrawingFinishBehavior = 'clear';
  /** Keeps `drawMode` armed after a drawing completes or is cancelled by the user (cancel action,
   * Escape or `cancelDrawing()`), so the next shape can start at once. With
   * `drawingCompleteBehavior = 'edit'`, the mode re-arms when that edit is finished or cancelled
   * (with `drawingFinishBehavior = 'keep'`, only once it is cancelled). Clearing it while that edit
   * is open means the edit's end no longer re-arms. Pick mode, disabling, a mode change or a style
   * failure still disarm. Default `false`. */
  @property({ type: Boolean, attribute: 'drawing-sticky', reflect: true }) drawingSticky = false;
  @state() private drawingIssue?: MapDrawingError;
  @state() private featureStateIssue = false;
  @state() private interactionBlocked = false;

  /** The underlying runtime `maplibregl.Map`, declared through Lyra's peer-neutral common-method
   * subset so consumers do not acquire a mandatory `maplibre-gl` type dependency. Consumers that
   * install the optional peer may explicitly narrow this value to its full `Map` type. */
  get map(): LyraMapInstance | undefined {
    return this.session.map as unknown as LyraMapInstance | undefined;
  }
  set map(_value: LyraMapInstance | undefined) {
    // Framework bindings may assign read-only outputs.
  }

  /**
   * Resolves when the current connection/style has restored generated and registered overlays,
   * images, basemap overrides and declarative projection/terrain, including asynchronous image and feature preparation. Callable while the connected map is still loading or
   * waiting to become visible. Rejects with AbortError when disconnected or superseded, and
   * MapReadinessError on a current load/preparation failure. A completed promise describes only
   * that style; call again after assigning a new mapStyle.
   */
  whenStyleReady(): Promise<void> {
    return this.session.readiness.whenStyleReady();
  }

  /**
   * Resolves after the current connection's configured native controls, including default
   * attribution unless disabled, are installed and their chrome is synchronized. Callable before
   * deferred construction, including initialization="interaction". An explicitly empty control
   * configuration resolves after construction. Rejects with AbortError on disconnect or controls
   * replacement, and MapReadinessError on initialization, invalid configuration or control loading
   * failure. Style-only changes preserve this barrier. A completed promise describes its captured
   * configuration; call again after assigning controls.
   */
  whenControlsReady(): Promise<void> {
    return this.session.controlsReadiness.whenReady();
  }

  /**
   * Resolves when the current style, camera, sources and component preparation are idle. Each
   * call checks current work; the first idle is not reused after a later update. Rejects with
   * AbortError on disconnect/style replacement and MapReadinessError on a current peer or
   * preparation failure. Peers without a loaded() probe require a subsequent idle event.
   */
  whenIdle(): Promise<void> {
    return this.session.readiness.whenIdle();
  }

  /**
   * Reads a page of original GeoJSON point features from an applied clustered `dataLayers` source.
   * Pass the logical `sourceId` and numeric `feature.properties.cluster_id` from a cluster
   * `lr-map-click`. The limit defaults to 100 and the zero-based offset defaults to 0.
   * Features are detached from the engine and returned in its cluster order. Resolves to an
   * empty array for an invalid page, missing cluster or source, unavailable lookup or stale
   * result. Cluster IDs are valid only for the current source data.
   */
  getClusterLeaves(
    sourceId: string,
    clusterId: number,
    options: { readonly limit?: number | undefined; readonly offset?: number | undefined } = {},
  ): Promise<Feature[]> {
    return this.session.layers.getClusterLeaves(sourceId, clusterId, options);
  }

  /** Forwards a caller-authored diff to an applied dataLayers or choropleth public sourceId, or to
   * an applied `overlays` GeoJSON source ID. Returns false before the source is ready, after
   * disconnect, or if the engine lacks updateData. An overlay source replays its assigned `data`
   * after a `mapStyle` swap, so fold the diff into that data before the next swap or assignment.
   * The diff is passed through without cloning; the caller owns feature IDs and validity. This
   * route bypasses the automatic 10,000-feature comparison ceiling. It does not rewrite public
   * properties; reassigning controlled GeoJSON later replaces this imperative state in full. */
  updateSourceData(sourceId: string, diff: LyraMapSourceDataDiff): boolean {
    return this.session.layers.updateSourceData(sourceId, diff);
  }

  /** `zoom` normalized to a finite value clamped into the zoom limits -- `minZoom`/`maxZoom` when
   *  set, otherwise maplibre-gl's own defaults `[0, 22]`, the bounds the underlying map itself
   *  enforces when neither option is passed. A non-finite value would otherwise
   *  reach the constructor's initial `zoom` option or a live `setZoom()` call unnormalized. */
  private get safeZoom(): number {
    const [min, max] = this.zoomLimits;
    return finiteRange(this.zoom, 2, min, max);
  }

  /**
   * Frames `bounds`, `[[west, south], [east, north]]`, in the viewport: the usual way to show every
   * current marker or a selected region whenever the data set changes.
   *
   * The resulting camera is written into `center` and `zoom` once it settles, and reported through
   * `lr-map-view-change` with `source: 'fit'`. Declarative state therefore stays the single source
   * of truth, and the element's own reconciliation never resets the fitted camera. A later
   * `center`/`zoom` assignment moves the camera as usual.
   *
   * Callable before the map exists (before the optional peer loads, or while an off-screen map is
   * still waiting to be constructed). The most recent such request is queued and applied without
   * animation right after construction, unless `center` or `zoom` has been given a different value
   * since the call: that assignment is the newer intent. Re-assigning the value already held (a
   * framework re-render building an equal array, say) keeps the queued fit.
   *
   * Latitudes lie in `[-90, 90]`, with `south <= north`, and longitudes in `[-180, 180]`. A box
   * crossing the antimeridian takes either of MapLibre's forms: `west > east`, or `east` unwrapped
   * past 180, up to one full turn east of `west` (what the peer's `LngLatBounds` produces). A single
   * point is a valid zero-size box (pair it with `maxZoom`). The camera animates unless `animate` is
   * `false`, the user prefers reduced motion, or the fit was queued.
   *
   * When the padded box cannot fit the map's current size (padding wider or taller than the map),
   * the peer leaves the camera where it is and logs its own warning: the method still returns
   * `true`, and no `lr-map-view-change` fires.
   *
   * There is deliberately no declarative `bounds` property. `center` and `zoom` already describe
   * the camera; a third camera input would need a precedence rule against them, and a framework
   * that rebuilds its arrays on every render would refit on every render and pull the camera away
   * from a user who has just panned. A one-shot command that writes its result back into
   * `center`/`zoom` keeps one camera input.
   *
   * Returns `false`, without moving or queueing anything, when `bounds` is unusable, the loaded
   * peer cannot fit a box, or the element has been removed while its engine awaits teardown, and
   * `true` once the fit is running or queued. `bounds` and `options` are read as own data
   * properties. A fit deferred behind a same-tick `center`/`zoom` write is dropped when a
   * different `center` or `zoom` is assigned after the call, or when the element is removed.
   */
  fitBounds(bounds: LyraMapBounds, options: LyraMapFitBoundsOptions = {}): boolean {
    return this.session.camera.fitBounds(bounds, options);
  }

  /**
   * Moves the camera with the engine's `flyTo`: a smooth, curved animation to `options`. The
   * resulting camera is written into `center` and `zoom` when it settles, and reported through
   * `lr-map-view-change` with `source: 'command'`, so declarative state stays the single source of
   * truth and the element's own reconciliation never moves the camera a second time.
   *
   * Under `prefers-reduced-motion: reduce` (or `data-lr-motion="reduce"`) the move is a jump.
   * Callable before the map exists: the most recent such request, or `fitBounds()` call, is queued
   * and applied without animation right after construction, unless `center` or `zoom` has been
   * given a different value since. A request made in the same tick as a `center`/`zoom` write
   * applies after that write.
   *
   * Every option is optional; an unusable one is ignored (see `LyraMapCameraOptions`). Returns
   * `false`, without moving or queueing anything, when no option is usable, the loaded engine
   * has no such command, or the element has been removed while its engine awaits teardown, and
   * `true` once the move is running or queued.
   */
  flyTo(options: LyraMapCameraOptions): boolean {
    return this.session.camera.runCommand('flyTo', options);
  }

  /** Like `flyTo()`, but with the engine's `easeTo`: a straight, eased animation. */
  easeTo(options: LyraMapCameraOptions): boolean {
    return this.session.camera.runCommand('easeTo', options);
  }

  /**
   * Like `flyTo()`, but without animation: the camera is at `options` at once. This is the explicit
   * way to re-centre the map on a `center` the host already assigned (re-assigning an equal
   * `center` is a no-op).
   */
  jumpTo(options: LyraMapCameraOptions): boolean {
    return this.session.camera.runCommand('jumpTo', options);
  }

  /**
   * Frames everything the map draws: `markers`, every `dataLayers` source and the `choropleth`,
   * measured from the geometry the element has already admitted rather than from the host's raw
   * values. Equivalent to `fitBounds()` of the union of their extents, with the same options,
   * `cameraPadding` and write-back, and `source: 'fit'`.
   *
   * `maxZoom` defaults to `16`, so a single marker does not zoom to the street; pass `maxZoom`
   * explicitly (a non-finite value for no ceiling) to change that. `options` are read as own data
   * properties. The extent is a plain
   * west-to-east span, so data on both sides of the antimeridian frames the long way round.
   *
   * Returns `false`, doing nothing, when the map draws no geometry at all, and otherwise what
   * `fitBounds()` returns. A `markers`/`dataLayers`/`choropleth` assignment made in the same tick
   * is already counted.
   */
  fitToData(options: LyraMapFitBoundsOptions = {}): boolean {
    return this.session.camera.fitToData(options);
  }

  /**
   * The position in the map's container, `[x, y]` CSS pixels from its top-left corner, of a
   * `[longitude, latitude]`: what an overlay needs to sit on a coordinate. Reads the camera as it
   * is now (so combine it with `lr-map-move` to follow a moving map), and is relative to the
   * container, not to `cameraPadding`. Returns `undefined` when the map does not exist yet, the
   * engine cannot project, or the input has no two finite own numbers.
   */
  project(lngLat: readonly [number, number]): LyraMapPoint | undefined {
    return this.session.camera.project(lngLat);
  }

  /**
   * The inverse of `project()`: the `[longitude, latitude]`, longitude wrapped into
   * `[-180, 180]`, under a container position `[x, y]` in CSS pixels. Returns `undefined` when the
   * map does not exist yet, the engine cannot unproject, or the input has no two finite own numbers.
   */
  unproject(point: LyraMapPoint): readonly [number, number] | undefined {
    return this.session.camera.unproject(point);
  }
  @state() private exportIssue = false;

  /** Exports a fresh current-style WebGL frame as PNG (default), JPEG or WebP. Attribution
   * defaults to true and includes all admitted source/provider and custom credits in a footer.
   * DOM controls, markers and anchored content are excluded. Rejects with a sanitized
   * LyraMapImageExportError code; disconnect or style replacement cancels the operation.
   * The first call loads the export runtime on demand; options are admitted synchronously
   * either way. If that runtime cannot be loaded, the call rejects with `capture-failed`. */
  exportImage(options?: LyraMapImageExportOptions): Promise<Blob> {
    return this.session.image.exportImage(options);
  }

  /** Closes an actually placed anchor, restoring its prior focus only while it still owns focus.
   * Returns false without dispatch when already hidden, unplaced, inert or closed. */
  closeAnchor(): boolean { return this.session.anchors.controller?.close('api') ?? false; }

  /** Explicitly focuses the first eligible rendered anchor action. Returns false for a hidden,
   * stale, inert or not-yet-placed anchor, or when no eligible target exists. Never queues focus. */
  focusAnchor(): boolean { return this.session.anchors.controller?.focus() ?? false; }

  /** @internal The registry child anchors use: attachment, changes, and their close and focus requests. */
  [MAP_ANCHOR_SEAM](anchor: MapAnchorChild, operation: MapAnchorOwnerOperation, value?: unknown): unknown {
    const { anchors } = this.session;
    if (operation === 'disconnect') {
      this.emit('lr-map-anchor-disconnect', { anchor, reason: value === 'map-removed' ? 'map-removed' : 'disconnect' });
      return;
    }
    if (operation === 'attach') anchors.childSet.add(anchor);
    if (operation === 'detach') anchors.childSet.delete(anchor);
    if (anchor.open && anchors.childSet.has(anchor)) anchors.openChildAnchors.add(anchor);
    else anchors.openChildAnchors.delete(anchor);
    // A new open request retries a runtime whose import failed.
    if (operation === 'request' && anchors.load === 'failed') anchors.load = undefined;
    return anchors.anchorChildren()?.run(anchor, operation, value);
  }

  /**
   * Synchronously reads the current visible box as frozen `[[west, south], [east, north]]`: by
   * default inside the applied `cameraPadding` (the box `lr-map-move` and `lr-map-view-change`
   * report), or the whole viewport with `{ padded: false }`. `west` is wrapped into [-180, 180]
   * and `east` keeps the span, so it can exceed 180 across the antimeridian; latitudes are clamped
   * to [-90, 90]. Returns `null` before the engine exists or when the peer cannot report a box.
   */
  getVisibleBounds(options?: LyraMapVisibleBoundsOptions): LyraMapBounds | null {
    const map = this.session.map;
    let padded = true;
    try { padded = options?.padded !== false; } catch { /* An unreadable option keeps the default. */ }
    return map ? this.session.camera.readVisibleBounds(map, padded) ?? null : null;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.session.engine.connect();
  }

  override disconnectedCallback(): void {
    this.session.pointer.dismissCoordinateMenu();
    this.hoverReadout.clear();
    super.disconnectedCallback();
    this.session.engine.detached.schedule();
  }

  override adoptedCallback(): void {
    const { engine } = this.session;
    engine.detached.flush();
    super.adoptedCallback();
    engine.adopted();
  }

  override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
    // Lit schedules the first update during super(), before instance fields exist.
    if (!this.session) { super.requestUpdate(...args); return; }
    if (args[0] === undefined) this.session.model.geoJsonRefreshRequested = true;
    const camera = this.session.camera;
    if (args[0] === 'zoom' && !camera.reflecting) camera.zoomLimitRevision += 1;
    super.requestUpdate(...args);
    this.session.updates.request(args);
  }

  protected override performUpdate(): void {
    this.session.updating = true;
    try { super.performUpdate(); } finally {
      this.session.updating = false;
      // An update that threw never reached `updated()`; a camera write made during this one waits on.
      if (!this.isUpdatePending) this.session.camera.updatePending = false;
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.session.updates.updated(changed);
  }

  static override get observedAttributes(): string[] { return [...super.observedAttributes, 'aria-busy']; }
  override attributeChangedCallback(name: string, previous: string | null, value: string | null): void {
    const { updates } = this.session;
    super.attributeChangedCallback(name, previous, value);
    if (name === 'aria-busy' && !updates.writingBusy) {
      updates.authoredBusy = value !== null;
      if (value === null) super.requestUpdate();
    }
  }

  protected override willUpdate(changed: PropertyValues): void {
    const { drawing, lease } = this.session;
    drawing.configApplying = drawing.configRevision;
    lease.configurationApplying = lease.configurationRevision;
    super.willUpdate(changed);
    this.session.updates.prepare(changed);
  }

  /**
   * Records bounded desired state for a currently restored, unambiguous logical source. `true`
   * means admission, not a native paint acknowledgement; `whenIdle()` covers application and
   * rejects with a sanitized error on failure. As with native failures, idle remains rejected
   * until a new style or reconnect; desired state remains available for retry. Vector targets require sourceLayer. Basemap
   * sources require interactiveBasemapLayers opt-in. Invalid or colliding targets return false.
   * Retained routing admits at most 256 logical sources and 1,048,576 copied source-descriptor characters;
   * exceeding either bound disables retained routing atomically while map interaction remains available.
   * The first write loads the feature-state runtime on demand. Until it has loaded this returns false
   * without retaining anything, and whenIdle() resolves only after the load, so await it and write
   * again; once loaded, admission is synchronous for every element. If the runtime cannot load,
   * localized feedback is shown and writes keep returning false until a new style or connection.
   */
  setFeatureState(target: LyraMapFeatureStateTarget, patch: LyraMapFeatureState): boolean {
    return this.session.state.setFeatureState(target, patch);
  }

  /** Returns frozen own-data desired state, never caller-owned or native state references. */
  getFeatureState(target: LyraMapFeatureStateTarget): LyraMapFeatureState | undefined {
    return this.session.state.getFeatureState(target);
  }

  /** Records removal of owned keys only; admission and idle semantics match setFeatureState(). */
  removeFeatureState(target: LyraMapFeatureStateTarget, key?: string): boolean {
    return this.session.state.removeFeatureState(target, key);
  }
  /**
   * The layers of the current `mapStyle` as the engine loaded it, in paint order, before this
   * element added its own: `{ id, type, source?, sourceLayer? }`, frozen. Read it after
   * `lr-map-style-load` (or `whenStyleReady()`) to discover basemap layers for
   * `interactiveBasemapLayers`, `styleOverrides` or an overlay that targets a basemap source. Empty
   * before the style has loaded; replaced on every style swap. At most 4,096 layers are listed.
   */
  get styleLayers(): readonly LyraMapStyleLayer[] { return this.session.state.styleLayers; }
  set styleLayers(_value: readonly LyraMapStyleLayer[]) { /* read-only output */ }
  /** The sources of the current `mapStyle`, `{ id, type }`, frozen, with the same timing as
   *  `styleLayers`. At most 1,024 sources are listed. */
  get styleSources(): readonly LyraMapStyleSource[] { return this.session.state.styleSources; }
  set styleSources(_value: readonly LyraMapStyleSource[]) { /* read-only output */ }

  /** Opens an explicit vertex-edit session from a valid completed drawing snapshot.
   * Mode and vertices are detached through own data properties; geometry and spherical metrics
   * are recomputed. Caller metrics are ignored. False leaves existing state unchanged, including
   * when another session is active. A completion listener may synchronously reopen its result.
   * Accepted vertex edits emit frozen lr-map-draw-change snapshots with completed geometry and
   * metrics. Finish/completeDrawing commits and clears; cancel, style replacement and disconnect
   * retire the edit session. True admits desired state; whenIdle covers owned rendering work.
   * The first call loads the drawing runtime on demand. Until it has loaded, this returns false
   * without reading the snapshot or changing state, and whenIdle() resolves only after the load,
   * so await it and call again. Once loaded, admission is synchronous for every element. */
  editDrawing(snapshot: LyraMapDrawingSnapshot): boolean {
    const { drawing } = this.session;
    if (!this.isConnected) return false;
    if (drawing.load === 'failed') drawing.load = undefined;
    return drawing.runtime()?.edit(snapshot) ?? false;
  }

  /** Removes the last accepted vertex. Returns false when drawing is unavailable or empty. */
  undoDrawing(): boolean {
    return this.session.drawing.controller?.undo() ?? false;
  }

  /** Emits a frozen valid geometry with spherical metrics, then exits drawing mode.
   * Returns false for an incomplete/invalid shape. Completed geometry is not retained on the map;
   * assign it to dataLayers to keep it. Reentrant replacement belongs to the new drawing. */
  completeDrawing(): boolean {
    return this.session.drawing.controller?.complete() ?? false;
  }

  /** Cancels an armed or started drawing and clears its temporary resources and mode. An armed
   * mode whose drawing runtime is still loading is cancelled synchronously as well. */
  cancelDrawing(): boolean { return this.session.drawing.cancel('cancel'); }

  /** The private coordinate menu's lifecycle events are internal to the map. */
  private readonly stopCoordinateMenuEvent = (event: Event): void => { event.stopPropagation(); };

  private renderCoordinateMenu(target: LyraMapInteractionDetail): TemplateResult {
    const { pointer } = this.session;
    const lng = wrapLongitude(target.lngLat[0]), lat = target.lngLat[1];
    const url = typeof this.mapsUrlTemplate === 'string' && safeDocumentNavigationUrl(this.mapsUrlTemplate
      .replaceAll('{lat}', lat.toFixed(6)).replaceAll('{lng}', lng.toFixed(6)));
    const format = getNumberFormat(this.effectiveLocale, { minimumFractionDigits: 6, maximumFractionDigits: 6 });
    const stop = this.stopCoordinateMenuEvent;
    return html`<lr-context-menu data-coordinate-menu exportparts="popup:coordinate-menu-popup" .strings=${this.strings}
      @lr-show=${stop} @lr-after-show=${stop} @lr-hide=${stop}
      @lr-after-hide=${(event: Event) => { event.stopPropagation(); if (this.coordinateTarget === target) pointer.dismissCoordinateMenu(); }}
      @lr-select=${(event: CustomEvent<{ item: HTMLElement }>) => {
        event.stopPropagation();
        if (event.detail.item.hasAttribute('data-copy-coordinates')) {
          event.preventDefault();
          void pointer.copyMapCoordinates(target);
        }
      }}>
      <lr-menu-item data-copy-coordinates>${this.coordinateFeedback || this.localize('mapCopyCoordinates', undefined, { lat: format.format(lat), lng: format.format(lng) })}</lr-menu-item>
      ${url ? html`<lr-menu-item href=${url} target="_blank" rel="noopener noreferrer">${this.localize('mapOpenInMaps')}</lr-menu-item>` : nothing}
    </lr-context-menu>`;
  }

  override render(): TemplateResult {
    return this.session.presentation.render();
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-map': LyraMap;
  }
}
