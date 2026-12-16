import { loadLazyChildren } from '../../../internal/lazy-children.js';
import { writeAcceptedClipboardText } from '../../../internal/clipboard.js';
import { safeDocumentNavigationUrl } from '../../../internal/safe-url.js';
import { MapCanvasAllocationController, type MapCanvasAllocation } from './map-canvas-target.js';
import { MapPaintBatch } from './map-paint-batch.js';
import type { MapExternalSourceEffects } from './map-external-source-effects.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import { VetoWriteGuard, markVetoGuardWrite } from '../../../internal/veto-write-guard.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { OwnedMutationObserver } from '../../../internal/owned-observer.js';
import { isAbortError } from '../../../internal/resource-loader.js';
import { isElementNode } from '../../../internal/dom-guards.js';
import { isSafeNonArrayObject } from '../../../internal/object-guards.js';
import { escapeHtml } from '../../../internal/escape-html.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import { snapshotMapStyle } from './map-style-input.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { styleMap } from '../../../internal/style-map.js';
import { booleanProperty } from '../../../internal/native-boolean-property.js';
import { keyed } from 'lit/directives/keyed.js';
import { repeat } from 'lit/directives/repeat.js';
import type { Feature, FeatureCollection } from 'geojson';
import { LyraElement } from '../../../internal/lyra-element.js';
import { LYRA_CONTEXT_UPDATE } from '../../../internal/context-update.js';
import { DeferredTeardown } from '../../../internal/deferred-teardown.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { GlassScrollLayer } from '../../../internal/glass-scroll-layer.js';
import {
  getInheritedPropertyDescriptor,
  getOwnDataDescriptor,
  isPlainDataRecord,
  MISSING_OWN_DATA_DESCRIPTOR,
  projectFrozenRows,
  readOwnArrayLength,
  readOwnDataValue,
  UNSAFE_OWN_DATA_DESCRIPTOR,
} from '../../../internal/data-descriptors.js';
import { literalSetConverter, trueDefaultBooleanConverter, blankNumberConverter } from '../../../internal/converters.js';
import { DEV_DIAGNOSTICS, devWarnOnce } from '../../../internal/dev-mode-attribute-warning.js';
import { litDevWarnings } from '../../../internal/dev-warning.js';
import { chevronIcon, closeIcon, pauseIcon, playIcon } from '../../../internal/icons.js';
import { formatMediaTime, formatPlaybackRate, withCurrentRate } from '../../../internal/media-time.js';
import { mapPlaybackControlStyles } from './map-playback-control.styles.js';
import { MapHoverReadout, mapHoverReadoutStyles } from './map-hover-readout.js';
import { isKeyboardFocusEvent } from '../../../internal/focus-modality.js';
import { sanitizeCssColor } from '../../../internal/safe-css.js';
import { DEFAULT_CANVAS_COLOR, readCanvasRgba, resolveCanvasColor, toRgbaString } from '../../../internal/canvas-color.js';
import { pickReadableForeground } from '../../../internal/readable-foreground.js';
import { finiteDuration, finiteInterpolate, finiteNumber, finiteRange, finiteRatio, isSliderKey } from '../../../internal/numbers.js';
import { isHandledOrComposingKey, shouldIgnoreNavigationKey } from '../../../internal/list-navigation.js';
import { preserveRangeKeyboardShortcut } from '../../../internal/range-keyboard-shortcut.js';
import { prefersReducedMotion } from '../../../internal/motion.js';
import { observeReducedMotion } from '../../../internal/motion-observer.js';
import { admitMapViewpoint, type MapViewpoint } from '../../../internal/map-camera-session-data.js';
import { registerMapCameraSession, type CameraOwnerReason, type MapCameraPreparedCommand,
  type MapCameraSessionCallbacks, type MapCameraSessionLease } from '../../../internal/map-camera-session.js';
import { createGroundFollowScene } from '../../../internal/map-camera-ground-follow-scene.js';
import { registerSceneAttachmentProvider } from '../../../internal/map-scene-session-registry.js';
import type { MapSceneSessionFacade } from '../../../internal/map-scene-contract.js';
import { registerMapCustomLayers, type MapCustomLayerActivation, type MapCustomLayerCallbacks,
  type MapCustomLayerLease } from '../../../internal/map-custom-layer-attachment.js';
import { createMapSceneOwner, type SceneOwnerView } from './map-scene-owner.js';
import type { MapSceneRenderController } from './map-scene-render-controller.js';
import { countSceneMembers, summarizeSceneRender, type SceneDrawOutcome } from './map-scene-status.js';
import type { AdmittedSceneObject } from './map-scene-admission.js';
import type { LyraMapScene, LyraMapSceneActivateDetail, LyraMapSceneStateDetail } from './map-scene-types.js';
export type { LyraMapPosition, LyraMapQuaternion, LyraMapModelFormat, LyraMapModelSource,
  LyraMapSceneObjectBase, LyraMapSceneMarker, LyraMapScenePath, LyraMapSceneArc, LyraMapSceneModel,
  LyraMapSceneObject, LyraMapScene, LyraMapSceneErrorCode, LyraMapSceneStateDetail,
  LyraMapSceneActivateDetail } from './map-scene-types.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { chartValueFractionDigits, formatChartValue } from '../../../internal/chart-number-format.js';
import { notifyMapCanvasReady } from '../../../internal/map-canvas-ready.js';
import { AnnouncementSinkController, Announcer } from '../../../internal/announcer.js';
import { hostAriaLabel, srOnly } from '../../../internal/a11y.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { ThemeWatcher } from '../../../internal/theme-watcher.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import type { LyraMapAnchorAvoidObstacle, LyraMapAnchorBoundary, LyraMapAnchorCloseDetail, LyraMapAnchorDisconnectDetail, LyraMapAnchorSafeArea } from './map-anchor-options.js';
import type { MapAnchorChildren, MapAnchorController, MapAnchorHost, MapAnchorMapHost } from './map-anchor-controller.js';
import { MAP_ANCHOR_SEAM, type MapAnchorChild, type MapAnchorOwnerOperation } from './map-anchor-seam.js';
import { tag } from '../../../internal/prefix.js';
export type { LyraMapAnchorAvoidObstacle, LyraMapAnchorAvoidSide, LyraMapAnchorBoundary, LyraMapAnchorSafeArea, LyraMapAnchorCloseReason, LyraMapAnchorCloseDetail, LyraMapAnchorDisconnectDetail } from './map-anchor-options.js';
import {
  loadMapControl,
  loadMaplibre,
  loadModularMap,
  type LyraMapFeatureRequirements,
  type MapLibreGeoJsonSource,
  type MapLibreSourceDataDiff,
  type MapLibreMapCapability,
  type MapLibreMarkerCapability,
  type MapLibrePopupCapability,
  type MaplibreModule,
} from './map-loader.js';
import { styles } from './map.styles.js';
import { admitPlaybackTrack, createTrackPlayback, projectTrackPlaybackPaint, trackOverlay, trackPosition, type LyraMapTrackPoint, type LyraMapPlaybackPaint, type LyraMapPlaybackProgressDetail, type LyraMapPlaybackTrackOptions } from './map-track-playback.js';
export type { LyraMapTrackPoint, LyraMapPlaybackPaint, LyraMapPlaybackProgressDetail, LyraMapPlaybackTrackOptions } from './map-track-playback.js';
import { mapLayerHittable, queryMapHit, type MapHitRule, type LyraMapFeatureValue } from './map-hit-test.js';
export type { LyraMapFeatureValue } from './map-hit-test.js';
import { flattenedParentElement } from '../../../internal/composed-tree.js';
import { deepActiveElementIn, shadowFocusTarget } from '../../../internal/active-element.js';
import { syncMapControlRows } from './map-control-chrome.js';
import { MapFeatureStateRouter, type MapFeatureStateRoute, type LyraMapFeatureOrigin, type LyraMapFeatureStateTarget,
  type LyraMapResolvedFeatureStateTarget } from './map-feature-state-router.js';
import type { MapFeatureStateRoutes } from './map-feature-state-routes.js';
import type { LyraMapFeatureState, MapFeatureStatePeer } from './map-feature-state.js';
export type { LyraMapFeatureState, LyraMapFeatureStateValue, LyraMapFeatureIdentifier } from './map-feature-state.js';
export type { LyraMapFeatureOrigin, LyraMapFeatureStateTarget, LyraMapResolvedFeatureStateTarget } from './map-feature-state-router.js';
import type { MapDrawingError, LyraMapDrawingSnapshot, LyraMapDrawingMode, LyraMapDrawingCancelReason, LyraMapDrawingCancelDetail,
  LyraMapDrawingVertexEndDetail } from './map-drawing.js';
import type { MapDrawingController, MapDrawingHost } from './map-drawing-controller.js';
import { MapAnchorAvoidance, mergeSafeAreas } from './map-anchor-avoid.js';
export type { LyraMapDrawingSnapshot, LyraMapDrawingMetrics, LyraMapDrawingMode, LyraMapDrawingPoint, LyraMapDrawingCancelReason,
  LyraMapDrawingCancelDetail, LyraMapDrawingVertexEndDetail } from './map-drawing.js';
const DRAW_MODE = literalSetConverter<LyraMapDrawingMode>(['none', 'line', 'polygon'], 'none');
/** What a completed drawing becomes: cleared (the default) or an edit session of the same shape. */
export type LyraMapDrawingCompleteBehavior = 'clear' | 'edit';
const DRAWING_COMPLETE_BEHAVIOR = literalSetConverter<LyraMapDrawingCompleteBehavior>(['clear', 'edit'], 'clear');
/** What finishing an edit session does: `'clear'` commits and clears it, `'keep'` commits and keeps it open. */
export type LyraMapDrawingFinishBehavior = 'clear' | 'keep';
const DRAWING_FINISH_BEHAVIOR = literalSetConverter<LyraMapDrawingFinishBehavior>(['clear', 'keep'], 'clear');
/** URL fragment form that `hash` reads and writes: a `key=` field, or the engine's unnamed token. */
export type LyraMapHashFormat = 'named' | 'unnamed';
const HASH_FORMAT = literalSetConverter<LyraMapHashFormat>(['named', 'unnamed'], 'named');
/** The settled temporary-resource work of an element whose drawing runtime is not loaded. */
const NO_DRAWING_WORK: Promise<void> = Promise.resolve();

/** The loaded data-layer runtime. Only paths holding a projected row or choropleth reach it, and a
 *  projection exists only once the runtime has loaded. */
const layerRuntime = (): NonNullable<typeof loadMapDataLayerRuntime.loaded> => loadMapDataLayerRuntime.loaded!;

/** Whether a `dataLayers` value has rows to project; an empty or non-array value needs no runtime. */
function dataLayersRequested(value: unknown): boolean {
  try {
    return Array.isArray(value) && (readOwnArrayLength(value) ?? 0) > 0;
  } catch {
    return true;
  }
}
/** The admitted form of the default, empty `overlays`, `images` and `styleOverrides`. */
const NO_OWNED_FEATURES: MapOwnedFeatureInput = Object.freeze({
  overlays: Object.freeze({ sources: Object.freeze([]), layers: Object.freeze([]) }),
  images: Object.freeze([]), styleOverrides: Object.freeze([]),
});
/** Conservatively true unless every input is an empty plain default, which needs no admission. */
function ownedFeaturesRequested(overlays: unknown, images: unknown, styleOverrides: unknown): boolean {
  try {
    const empty = (value: unknown): boolean => Array.isArray(value) && Object.getPrototypeOf(value) === Array.prototype && readOwnArrayLength(value) === 0;
    return !(isPlainDataRecord(overlays) && Object.getPrototypeOf(overlays) === Object.prototype && Reflect.ownKeys(overlays).length === 0 &&
      empty(images) && empty(styleOverrides));
  } catch { return true; }
}
import { MapCursorOwner } from './map-cursor.js';
import { mapCoordinates, mapOwnValue, renderedSizeKey } from './map-readers.js';
import { projectMapBasemapInteractions, expandMapStyleLayerTargets, type LyraMapInteractionOptions,
  type LyraMapBasemapInteraction, type CanonicalMapInteraction, type LyraMapStyleLayer, type LyraMapStyleSource } from './map-interaction-options.js';
export type { LyraMapInteractionOptions, LyraMapBasemapInteraction, LyraMapStyleLayerSelector, LyraMapStyleLayer,
  LyraMapStyleSource } from './map-interaction-options.js';
import type { MapHashOwner } from './map-hash-owner.js';
import type { MapHashCamera } from './map-hash.js';
import { MAP_HASH_UNNAMED } from './map-hash-option.js';
import { normalizeMapControlOptions, type NormalizedMapControlOptions, type LyraMapControlPosition, type LyraMapGeolocateControlOptions, type LyraMapAttributionControlOptions, type LyraMapGeolocationErrorCode,
  type LyraMapGlobeControlOptions, type LyraMapTerrainControlOptions, type LyraMapNavigationControlOptions, type LyraMapScaleControlOptions } from './map-control-options.js';
export type { LyraMapGlobeControlOptions, LyraMapTerrainControlOptions, LyraMapControlPosition, LyraMapScaleUnit, LyraMapNavigationControlOptions, LyraMapScaleControlOptions,
  LyraMapGeolocateControlOptions, LyraMapAttributionControlOptions, LyraMapAttributionLink, LyraMapGeolocationErrorCode } from './map-control-options.js';
export type { LyraMapAttributionOrder } from './map-attribution-order.js';
import type { MapControlLifecyclePeer, MapControlsLifecycle } from './map-controls-lifecycle.js';
import { MapEngineEvents } from './map-engine-events.js';
import { MapReadiness } from './map-readiness.js';
import { MapSceneConfigurationController } from './map-scene-configuration-controller.js';
import { admitMapTerrain, normalizeMapProjection, type LyraMapProjection, type LyraMapTerrain } from './map-scene-configuration.js';
export type { LyraMapProjection, LyraMapTerrain } from './map-scene-configuration.js';
import { MapControlsReadiness } from './map-controls-readiness.js';
import { LyraMapImageExportError, type LyraMapImageExportOptions, type LyraMapImageExportErrorCode } from './map-image-export-error.js';
import type { MapImageExportController, MapImageExportHost, MapImageExportRequest } from './map-image-export-controller.js';
import { loadMapAnchorRuntime, loadMapControlRuntime, loadMapDrawingRuntime, loadMapFeatureStateRuntime, loadMapHashRuntime,
  loadMapImageExportRuntime, loadMapOwnedFeatureRuntime, loadMapDataLayerRuntime, loadMapSceneRenderRuntime, loadMapSceneBridge } from './map-feature-loader.js';
export { LyraMapImageExportError } from './map-image-export-error.js';
export type { LyraMapImageExportOptions, LyraMapImageExportType, LyraMapImageExportErrorCode } from './map-image-export-error.js';
export interface LyraMapImageExportErrorDetail { readonly code: LyraMapImageExportErrorCode; }
import { createMapConstructionScheduler, type MapConstructionScheduler, type LyraMapInitialization } from './map-construction-scheduler.js';
export type { LyraMapInitialization } from './map-construction-scheduler.js';
import type { MapOwnedFeatures } from './map-owned-features.js';
import type { MapOwnedFeatureInput } from './map-owned-feature-input.js';
import type { MapOwnedOverlaySnapshot, LyraMapOverlaySource, LyraMapOverlayLayer } from './map-overlay-admission.js';
import type { LyraMapImage } from './map-image-admission.js';
import type { LyraMapImageProvider } from './map-image-provider.js';
export type { LyraMapImageProvider } from './map-image-provider.js';
import type { MapLayerOrderGroup } from './map-layer-order.js';
import { MapLayersControl, projectMapLayers, type LyraMapLayerChangeDetail, type LyraMapLayersControlOptions } from './map-layers-control.js';
export type {
  LyraMapLayerChangeDetail, LyraMapLayerChoice, LyraMapLayerGroup, LyraMapLayerIcon, LyraMapLayerOverlay, LyraMapLayerPicker,
  LyraMapLayerStandalonePicker, LyraMapLayersControlOptions,
} from './map-layers-control.js';
import type { buildMapExternalLayers } from './map-external-layer-builder.js';
import type { CanonicalMapExternalLayer, LyraMapExternalDataLayer, LyraMapLabelOptions } from './map-data-layer-model.js';
import type { CanonicalChoroplethNoData, CanonicalMapChoropleth, CanonicalMapDataLayer, CanonicalPointIcon,
  NormalizedClusterOptions } from './map-data-layer-runtime.js';
import { boundedLegendText, boundedOwnArrayLength, DEFAULT_ICON_STROKE_WIDTH, DEFAULT_ICON_VIEW_BOX, isRuntimeArray, isUnsafeDescriptor,
  normalizeMapLegendGradient, optionalDescriptorValue, projectIconPaint, type LyraMapPointIconLineCap,
  type LyraMapPointIconLineJoin, type LyraMapPointIconMode } from './map-descriptor-values.js';
export type { LyraMapPointIconLineCap, LyraMapPointIconLineJoin, LyraMapPointIconMode } from './map-descriptor-values.js';
export type { LyraMapVectorPaintProperty, LyraMapVectorLayoutProperty, LyraMapVectorStyleExpression,
  LyraMapVectorNumericValue, LyraMapVectorColorValue, LyraMapVectorPaint, LyraMapVectorLayout } from './map-vector-style.js';
export type { LyraMapSourceCoordinates, LyraMapLabelValue, LyraMapLabelOptions, LyraMapLabelAnchor, LyraMapTileSource,
  LyraMapExternalDataLayerOptions, LyraMapVectorDataLayer, LyraMapRasterDataLayer, LyraMapImageDataLayer,
  LyraMapCanvasDataLayer, LyraMapExternalDataLayer } from './map-data-layer-model.js';
/** Existing GeoJSON overlays and explicitly discriminated native external-source families. */
export type LyraMapDataLayer = LyraMapGeoJsonDataLayer | LyraMapExternalDataLayer;

import type { LyraMapStyleOverride, LyraMapStyleValue } from './map-style-override-admission.js';
import type { MapBasemapOrder, MapBasemapOrderDraft } from './map-basemap-order.js';

export type { LyraMapOverlaySource, LyraMapOverlayLayer } from './map-overlay-admission.js';
/** Declarative native resources restored after every style replacement. */
export interface LyraMapOverlays {
  readonly sources?: readonly LyraMapOverlaySource[] | undefined;
  readonly layers?: readonly LyraMapOverlayLayer[] | undefined;
}
/** One owner's keyed contribution to the map, merged with `overlays`, `images` and `styleOverrides`. */
export interface LyraMapOverlayGroup extends LyraMapOverlays {
  readonly images?: readonly LyraMapImage[] | undefined;
  readonly styleOverrides?: readonly LyraMapStyleOverride[] | undefined;
}
/** Placement of an overlay group among the others: lower `order` paints first (below). */
export interface LyraMapOverlayGroupOptions {
  readonly order?: number | undefined;
}
/** Marks a group change as an `overlays` change, so it takes the same update path. */
const OVERLAY_GROUP_CHANGE = Object.freeze({});
/** Most rows one merged field may carry; every admission limit is lower, so a longer merge fails
 *  there anyway and the copy itself stays bounded. */
const MAX_MERGED_OWNED_ROWS = 1024;
/** What a malformed base or group merges into: a value every owned-resource admission rejects,
 *  so the whole input fails closed exactly as the same mistake does without any group. */
const MALFORMED_OWNED_INPUT = Object.freeze({ malformed: true });
const FUNCTION_SOURCE = Function.prototype.toString;
const ARRAY_CONSTRUCTOR_SOURCE = FUNCTION_SOURCE.call(Array);
const OVERLAY_KEYS: ReadonlySet<string> = new Set(['sources', 'layers']);
const OVERLAY_GROUP_KEYS: ReadonlySet<string> = new Set(['sources', 'layers', 'images', 'styleOverrides']);
type OwnedOverlayInput = { readonly overlays: LyraMapOverlays; readonly images: readonly LyraMapImage[]; readonly styleOverrides: readonly LyraMapStyleOverride[] };

/** Own data rows of one merge field appended to `into`; `false` for an accessor, a hole, a
 *  non-array value or a merge past the bound. An absent field contributes nothing. */
function appendOwnedRows(into: unknown[], descriptor: ReturnType<typeof getOwnDataDescriptor>): boolean {
  if (descriptor === MISSING_OWN_DATA_DESCRIPTOR) return true;
  if (descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) return false;
  const value = descriptor.value;
  if (value === undefined) return true;
  if (!isRuntimeArray(value)) return false;
  // Admission accepts only plain arrays from any realm; a copy must not launder a subclass.
  const prototype = Object.getPrototypeOf(value) as object | null;
  const constructor = prototype ? readOwnDataValue(prototype, 'constructor') : undefined;
  if (typeof constructor !== 'function' || FUNCTION_SOURCE.call(constructor) !== ARRAY_CONSTRUCTOR_SOURCE) return false;
  const length = readOwnArrayLength(value);
  if (length === undefined || into.length + length > MAX_MERGED_OWNED_ROWS) return false;
  for (let index = 0; index < length; index += 1) {
    const row = getOwnDataDescriptor(value, String(index));
    if (row === MISSING_OWN_DATA_DESCRIPTOR || row === UNSAFE_OWN_DATA_DESCRIPTOR) return false;
    into.push(row.value);
  }
  return true;
}

/** Only the named own enumerable keys, read without invoking a trap that could throw past here. */
function hasOnlyKeys(record: object, allowed: ReadonlySet<string>): boolean {
  return Object.keys(record).every(key => allowed.has(key));
}

/** `overlays`, `images` and `styleOverrides` with every group appended, read descriptor-safely. */
function mergeOwnedOverlayGroups(overlays: unknown, images: unknown, styleOverrides: unknown,
  groups: readonly LyraMapOverlayGroup[]): OwnedOverlayInput {
  try {
    if (!isPlainDataRecord(overlays) || !hasOnlyKeys(overlays, OVERLAY_KEYS)) throw new TypeError('overlays');
    const sources: unknown[] = [], layers: unknown[] = [], imageRows: unknown[] = [], overrideRows: unknown[] = [];
    const field = (value: unknown) => value === undefined ? MISSING_OWN_DATA_DESCRIPTOR
      : { value, writable: false, enumerable: true, configurable: false };
    if (!appendOwnedRows(sources, getOwnDataDescriptor(overlays, 'sources')) ||
      !appendOwnedRows(layers, getOwnDataDescriptor(overlays, 'layers')) ||
      !appendOwnedRows(imageRows, field(images)) || !appendOwnedRows(overrideRows, field(styleOverrides)) ||
      images === undefined || styleOverrides === undefined) throw new TypeError('base');
    for (const group of groups) {
      if (!isPlainDataRecord(group) || !hasOnlyKeys(group, OVERLAY_GROUP_KEYS) ||
        !appendOwnedRows(sources, getOwnDataDescriptor(group, 'sources')) ||
        !appendOwnedRows(layers, getOwnDataDescriptor(group, 'layers')) ||
        !appendOwnedRows(imageRows, getOwnDataDescriptor(group, 'images')) ||
        !appendOwnedRows(overrideRows, getOwnDataDescriptor(group, 'styleOverrides'))) throw new TypeError('group');
    }
    return Object.freeze({
      overlays: Object.freeze({ sources: Object.freeze(sources), layers: Object.freeze(layers) }) as unknown as LyraMapOverlays,
      images: Object.freeze(imageRows) as readonly LyraMapImage[],
      styleOverrides: Object.freeze(overrideRows) as readonly LyraMapStyleOverride[],
    });
  } catch {
    const malformed = MALFORMED_OWNED_INPUT as unknown;
    return Object.freeze({ overlays: malformed as LyraMapOverlays, images: malformed as readonly LyraMapImage[],
      styleOverrides: malformed as readonly LyraMapStyleOverride[] });
  }
}
export type { LyraMapImage } from './map-image-admission.js';
export type { LyraMapStyleOverride, LyraMapStyleValue } from './map-style-override-admission.js';
import {
  emptyExtent,
  extendExtent,
  extendExtentWithGeoJson,
  extentToBounds,
  normalizeCameraOptions,
  type LyraMapCameraOptions,
  type MapCameraTarget,
} from './map-camera.js';
export type { LyraMapCameraOptions } from './map-camera.js';
import type { LyraMapStyleSpecification } from './map-empty-style.js';
export { LYRA_MAP_EMPTY_STYLE, type LyraMapStyleSpecification } from './map-empty-style.js';
import type { CanonicalGeoJsonProjection } from './map-geojson-diff.js';
import {
  clusterColorExpression,
  heatmapColorExpression,
  heatmapWeightExpression,
  lineColorExpression,
  lineOpacityExpression,
  mutedCategoryOpacityExpression,
  pointColorExpression,
  pointRadiusExpression,
  stepExpression,
  stringMatchExpression,
  zoomPaintValue,
} from './map-data-layers.js';
export { buildGeoJsonPropertyDiff } from './map-geojson-diff.js';
import { activeElementIn } from '../../../internal/active-element.js';
import { applyComposedFocusRepair, captureComposedFocusRepair, type ComposedFocusRepairSnapshot } from '../../../internal/focus-navigation.js';
import { repairControlFocusOnUpdate } from '../../../internal/control-focus-repair.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_avPlayerPlaybackRate, LYRA_DEFAULT_avPlayerPosition, LYRA_DEFAULT_avPlayerRateOption, LYRA_DEFAULT_mapActivate, LYRA_DEFAULT_mapBasemap, LYRA_DEFAULT_mapCancelDrawing, LYRA_DEFAULT_mapCancelPick, LYRA_DEFAULT_mapCloseWithLabel, LYRA_DEFAULT_mapCompleteDrawing, LYRA_DEFAULT_mapControlUnavailable, LYRA_DEFAULT_mapCopyCoordinates, LYRA_DEFAULT_mapDrawAtCenter, LYRA_DEFAULT_mapDrawingArea, LYRA_DEFAULT_mapDrawingControls, LYRA_DEFAULT_mapDrawingDuplicateVertex, LYRA_DEFAULT_mapDrawingEditInstructions, LYRA_DEFAULT_mapDrawingInvalidCoordinate, LYRA_DEFAULT_mapDrawingInvalidGeometry, LYRA_DEFAULT_mapDrawingLength, LYRA_DEFAULT_mapDrawingTooFewVertices, LYRA_DEFAULT_mapDrawingUnavailable, LYRA_DEFAULT_mapDrawingVertex, LYRA_DEFAULT_mapDrawingVertexLimit, LYRA_DEFAULT_mapDrawingVertices, LYRA_DEFAULT_mapExportUnavailable, LYRA_DEFAULT_mapFeatureStateUnavailable, LYRA_DEFAULT_mapFeedback, LYRA_DEFAULT_mapGeolocateError, LYRA_DEFAULT_mapGeolocateFindLocation, LYRA_DEFAULT_mapGeolocateOutOfBounds, LYRA_DEFAULT_mapGeolocatePermissionDenied, LYRA_DEFAULT_mapGeolocatePositionUnavailable, LYRA_DEFAULT_mapGeolocateTimeout, LYRA_DEFAULT_mapGeolocateUnavailable, LYRA_DEFAULT_mapGlobe, LYRA_DEFAULT_mapHashConflict, LYRA_DEFAULT_mapHashInvalid, LYRA_DEFAULT_mapInitializationFailed, LYRA_DEFAULT_mapLayers, LYRA_DEFAULT_mapLegend, LYRA_DEFAULT_mapMarker, LYRA_DEFAULT_mapMissingLibrary, LYRA_DEFAULT_mapOpenInMaps, LYRA_DEFAULT_mapPickAtCenter, LYRA_DEFAULT_mapPlaybackControls, LYRA_DEFAULT_mapPlaybackFollow, LYRA_DEFAULT_mapResetNorth, LYRA_DEFAULT_mapScaleFeet, LYRA_DEFAULT_mapScaleKilometers, LYRA_DEFAULT_mapScaleMeters, LYRA_DEFAULT_mapScaleMiles, LYRA_DEFAULT_mapScaleNauticalMiles, LYRA_DEFAULT_mapScene, LYRA_DEFAULT_mapSceneArc, LYRA_DEFAULT_mapSceneEmpty, LYRA_DEFAULT_mapSceneInvalid, LYRA_DEFAULT_mapSceneLimit, LYRA_DEFAULT_mapSceneMarker, LYRA_DEFAULT_mapSceneModel, LYRA_DEFAULT_mapSceneNext, LYRA_DEFAULT_mapScenePage, LYRA_DEFAULT_mapScenePartial, LYRA_DEFAULT_mapScenePath, LYRA_DEFAULT_mapScenePrevious, LYRA_DEFAULT_mapSceneUnavailable, LYRA_DEFAULT_mapSquareKilometers, LYRA_DEFAULT_mapSquareMeters, LYRA_DEFAULT_mapStyleRequired, LYRA_DEFAULT_mapTerrain, LYRA_DEFAULT_mapToggleAttribution, LYRA_DEFAULT_mapUndoDrawing, LYRA_DEFAULT_mapWebglUnavailable, LYRA_DEFAULT_play, LYRA_DEFAULT_playbackPosition } from '../../../internal/default-strings/media.generated.js';
import { LYRA_DEFAULT_close, LYRA_DEFAULT_copiedToClipboard, LYRA_DEFAULT_copyFailed, LYRA_DEFAULT_items, LYRA_DEFAULT_legendTypeHidden, LYRA_DEFAULT_legendTypeShown, LYRA_DEFAULT_loading, LYRA_DEFAULT_map, LYRA_DEFAULT_noData, LYRA_DEFAULT_paginationSummary, LYRA_DEFAULT_pause, LYRA_DEFAULT_zoomIn, LYRA_DEFAULT_zoomOut } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

const MAP_PLAYBACK_RATES = [0.25, 0.5, 1, 2, 4, 8] as const;

/** A caller-authored GeoJSON source diff; feature IDs must be unique and stable. */
export type LyraMapSourceDataDiff = MapLibreSourceDataDiff;

/** Probes for a real WebGL2 context without ever touching maplibre-gl's own (unreliable) failure
 *  path -- see the call site in `tryConstructMap()`. */
function supportsWebGL2(host: Element): boolean {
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

export type { LyraMapFeatureRequirements } from './map-loader.js';

/** Map engine selected before connecting the component. */
export type LyraMapEngine = 'modular' | 'maplibre';
/** A containing ancestor or the visual viewport painted by the canvas while the host stays usable. */
export type LyraMapCanvasTarget = HTMLElement | 'viewport';
const MAP_ENGINE = literalSetConverter<LyraMapEngine>(['modular', 'maplibre'], 'modular');

type MapFailureReason =
  | 'missing-peer'
  | 'style-required'
  | 'webgl-unavailable'
  | 'initialization-failed';

function hasMapStyle(style: LyraMapStyleSpecification | string | undefined): boolean {
  return typeof style === 'string' ? style.trim().length > 0 : style !== undefined;
}

/** Non-color encoding retained when a legend entry's authored color is unavailable. */
export type LyraMapLegendPattern = 'solid' | 'diagonal' | 'dots' | 'crosshatch';

/**
 * Presentation role for each keyed `legendInteractive` row's toggle control. See the
 * `legendControlRole` property JSDoc for the full contract.
 */
export type LyraMapLegendControlRole = 'button' | 'checkbox';

/** Where the legend panel sits over the map: a logical corner, or centred on one logical edge. */
export type LyraMapLegendPlacement = 'top' | 'bottom' | 'start' | 'end' | 'top-start' | 'top-end' | 'bottom-start' | 'bottom-end';
/** Which native control corners the legend clears: the whole top and bottom rows, only its own column's corners, or none (placed from the map edge). */
export type LyraMapLegendClearance = 'row' | 'corner' | 'none';
const LEGEND_CLEARANCE = literalSetConverter<LyraMapLegendClearance>(['row', 'corner', 'none'], 'row');
/** Shape of the `anchor` slot's close action: a localized text button, or the icon button `lr-map-anchor` renders. */
export type LyraMapAnchorCloseAppearance = 'text' | 'icon';
const ANCHOR_CLOSE_APPEARANCE = literalSetConverter<LyraMapAnchorCloseAppearance>(['text', 'icon'], 'text');
/** Order legend rows fill the `--lr-map-legend-columns` columns: across each row, or down each column. */
export type LyraMapLegendFlow = 'row' | 'column';
const LEGEND_FLOW = literalSetConverter<LyraMapLegendFlow>(['row', 'column'], 'row');
const LEGEND_PLACEMENT = literalSetConverter<LyraMapLegendPlacement>(['top', 'bottom', 'start', 'end', 'top-start', 'top-end', 'bottom-start', 'bottom-end'], 'bottom-start');

const LEGEND_CONTROL_ROLE = literalSetConverter<LyraMapLegendControlRole>(
  ['button', 'checkbox'],
  'button',
);

/** One immutable, bounded map-legend row. Pattern supplies the non-color cue for color-only swatches. */
export interface LyraMapLegendEntry {
  readonly color: string;
  readonly label: string;
  /** Swatch pattern. Defaults to 'solid'. */
  readonly pattern?: LyraMapLegendPattern | undefined;
  /**
   * Category key this row stands for -- the same string a `point.colors` / `point.icons` entry
   * matches against `point.field` / `point.iconField`. Trimmed, bounded to 256 characters and
   * retained in the canonical readback, unlike the `value` on the `icon` record below, which is
   * still dropped. A row that carries one becomes a keyboard-operable visibility toggle under
   * `legendInteractive`; a row without one stays inert. An absent, non-string, empty or
   * whitespace-only key leaves no `value` key at all.
   */
  readonly value?: string | undefined;
  /**
   * Optional glyph painted inside `[part="legend-swatch"]`, in the entry's own color, instead of
   * the solid color block that would otherwise cover it. Deliberately the record `point.icons`
   * already carries, so a key can reproduce the symbol its point layer draws rather than
   * describing it in color alone — hand the legend the very icon object the layer renders.
   *
   * The **icon record's own** `value` is accepted so a pass-through needs no reshaping, and is
   * left out of the canonical readback: a row's category key is the row-level `value` above, and
   * is never derived from the glyph's. Deriving it would silently make a row interactive that the
   * author never marked. Validation is the point icon's own (path data only, at most 8192
   * characters, positive `viewBox` dimensions); an unusable record is dropped and the row keeps
   * rendering its color swatch.
   *
   * That per-record 8192-character cap is deliberately the whole bound on path data, with no
   * aggregate budget of the kind `label` carries across the legend. Two reasons. The admission
   * grammar is shared verbatim with `point.icons` through one projector, so a legend-only
   * aggregate budget would make the same record admissible on the map and rejected in the key
   * describing it — the exact divergence sharing the projector exists to prevent. And a label
   * budget bounds *rendered text*, which is measured, wrapped and announced per character,
   * whereas a path is one inert attribute value on a decorative shape. The rendered total is
   * still finite and stated: at most one glyph per rendered row, so at most 100 of them, each at
   * most 8192 characters. A glyph omission is not counted in `legendProjection` either, because
   * the row it belongs to still renders — only dropped rows are omissions.
   */
  readonly icon?: LyraMapPointIcon | Omit<LyraMapPointIcon, 'value'> | undefined;
  /**
   * Optional section this row belongs to.
   *
   * **The grouping rule, which is pinned rather than inferred:** CONSECUTIVE entries sharing an
   * identical `group` render as one section -- a visible heading plus a `role="group"` the heading
   * names. An entry with no `group` keeps its DECLARED position: it is never hoisted above or sunk
   * below a section, and a `group` that reappears after an interruption opens a SECOND section
   * rather than reordering rows to merge them. Declaration order is the one thing the legend never
   * rewrites, because the order is itself information about the map.
   *
   * It is caller-supplied DATA, so it renders verbatim and is never passed through the locale
   * catalog. It is trimmed and bounded to 256 characters (ellipsized, since it is rendered prose
   * rather than a matched key); a non-string, empty or whitespace-only value leaves no `group` key
   * at all, so an empty string means "ungrouped" instead of an empty heading.
   *
   * Like the row-level `value`, it is NOT charged to the aggregate label budget: a budget bounds
   * rendered text, and the rendered total here is already finite and stated -- at most one heading
   * per rendered row, so at most 100 of them, each at most 256 characters. A section is also not a
   * row: the 100-row cap and the `legend-limit` summary count rows, never sections.
   */
  readonly group?: string | undefined;
}

/**
 * One `[value, color]` stop of a continuous legend ramp — deliberately the same shape as
 * `LyraMapChoroplethLayer['stops']`, so a consumer passes the choropleth's own stops straight
 * through instead of maintaining a second copy that drifts from the layer it describes.
 */
export type LyraMapLegendGradientStop = readonly [number, string];

/** A labelled mark along the legend gradient bar, at a position in the data's own units. */
export interface LyraMapLegendGradientTick {
  /** Position on the ramp, in the same units as the gradient's stops. A tick outside the ramp's
   *  lowest and highest stop is dropped. */
  readonly value: number;
  /** Caption; caller data, rendered verbatim. Defaults to the locale-formatted `value`. */
  readonly label?: string;
}

const MAX_LEGEND_GRADIENT_TICKS = 16;
const EMPTY_LEGEND_GRADIENT_TICKS: readonly LyraMapLegendGradientTick[] = Object.freeze([]);

/** Admits a bounded, ascending, de-duplicated tick list; a bare number is a tick without a label. */
function normalizeMapLegendGradientTicks(value: unknown): readonly LyraMapLegendGradientTick[] {
  try {
    const scanCount = boundedOwnArrayLength(value, MAX_LEGEND_GRADIENT_TICKS * 4);
    if (scanCount === undefined) return EMPTY_LEGEND_GRADIENT_TICKS;
    const byValue = new Map<number, LyraMapLegendGradientTick>();
    for (let index = 0; index < scanCount && byValue.size < MAX_LEGEND_GRADIENT_TICKS; index += 1) {
      const descriptor = getOwnDataDescriptor(value as object, String(index));
      if (descriptor === MISSING_OWN_DATA_DESCRIPTOR || isUnsafeDescriptor(descriptor)) continue;
      const entry = descriptor.value;
      let tickValue: unknown = entry;
      let label: unknown;
      if (isSafeNonArrayObject(entry)) {
        tickValue = optionalDescriptorValue(getOwnDataDescriptor(entry, 'value'));
        label = optionalDescriptorValue(getOwnDataDescriptor(entry, 'label'));
      }
      if (typeof tickValue !== 'number' || !Number.isFinite(tickValue) || byValue.has(tickValue)) continue;
      byValue.set(tickValue, Object.freeze(
        typeof label === 'string' && label.trim().length > 0
          ? { value: tickValue, label: boundedLegendText(label.trim(), 64) }
          : { value: tickValue },
      ));
    }
    if (byValue.size === 0) return EMPTY_LEGEND_GRADIENT_TICKS;
    return Object.freeze([...byValue.values()].sort((a, b) => a.value - b.value));
  } catch {
    return EMPTY_LEGEND_GRADIENT_TICKS;
  }
}

/** Observable result of normalizing the latest `legend` assignment. */
export interface LyraMapLegendProjection {
  readonly inputCount: number;
  readonly renderedCount: number;
  readonly omittedCount: number;
  readonly truncatedLabelCount: number;
  readonly truncated: boolean;
}

interface NormalizedMapLegend {
  readonly entries: readonly LyraMapLegendEntry[];
  readonly projection: LyraMapLegendProjection;
  /** Whether any admitted row carries a `group`, so the ungrouped render path stays literally the
   *  expression it has always been rather than a nested one that merely produces the same nodes. */
  readonly grouped: boolean;
}

const MAP_LEGEND_ITEM_LIMIT = 100;
const MAP_LEGEND_SCAN_LIMIT = 1_000;
const MAP_LEGEND_LABEL_LIMIT = 256;
const MAP_LEGEND_TOTAL_LABEL_LIMIT = 8_192;
const MAP_LEGEND_COLOR_LIMIT = 256;
/** Bounds a row's category key. Sliced, never ellipsized like a label: a key is matched against
 *  `point.field` values, so an appended character would silently stop it matching anything. */
const MAP_LEGEND_VALUE_LIMIT = 256;
const MAP_LEGEND_PATTERNS = new Set<LyraMapLegendPattern>([
  'solid',
  'diagonal',
  'dots',
  'crosshatch',
]);
const EMPTY_MAP_LEGEND = Object.freeze([]) as readonly LyraMapLegendEntry[];
const EMPTY_MAP_LEGEND_PROJECTION: LyraMapLegendProjection = Object.freeze({
  inputCount: 0,
  renderedCount: 0,
  omittedCount: 0,
  truncatedLabelCount: 0,
  truncated: false,
});

/** A list's length when its reported and own lengths agree on one safe integer; otherwise 0. */
function admittedListLength(input: readonly unknown[]): number {
  const own = readOwnArrayLength(input);
  if (own === undefined) return 0;
  try { return input.length === own ? own : 0; } catch { return 0; }
}

function normalizeMapLegend(value: unknown): NormalizedMapLegend {
  // Rows and fields are read as own data, so a row getter, proxy trap or inherited field never
  // runs. A length that throws, is not a safe integer, or disagrees with the own length (a proxy
  // reporting NaN, say) fails the whole list closed rather than leaking into the counts.
  const input: readonly unknown[] = isRuntimeArray(value) ? value : [];
  const inputCount = admittedListLength(input);

  const entries: LyraMapLegendEntry[] = [];
  let labelCharacters = 0;
  let truncatedLabelCount = 0;
  const scanCount = Math.min(inputCount, MAP_LEGEND_SCAN_LIMIT);
  for (let index = 0; index < scanCount && entries.length < MAP_LEGEND_ITEM_LIMIT; index++) {
    try {
      const candidate = readOwnDataValue(input, String(index));
      if (!isSafeNonArrayObject(candidate)) continue;
      const field = (key: string): unknown => {
        const descriptor = getOwnDataDescriptor(candidate, key);
        if (descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) throw new TypeError('legend');
        return descriptor === MISSING_OWN_DATA_DESCRIPTOR ? undefined : descriptor.value;
      };
      const rawColor = field('color');
      const rawLabel = field('label');
      const pattern = field('pattern');
      const rawPattern = pattern === undefined ? 'solid' : pattern;
      if (
        typeof rawColor !== 'string' ||
        typeof rawLabel !== 'string' ||
        typeof rawPattern !== 'string' ||
        !MAP_LEGEND_PATTERNS.has(rawPattern as LyraMapLegendPattern)
      ) continue;

      const remaining = MAP_LEGEND_TOTAL_LABEL_LIMIT - labelCharacters;
      if (remaining <= 0) break;
      const labelLimit = Math.min(MAP_LEGEND_LABEL_LIMIT, remaining);
      const label = boundedLegendText(rawLabel, labelLimit);
      if (!label.trim()) continue;
      if (rawLabel.length > labelLimit) truncatedLabelCount++;
      labelCharacters += label.length;
      const rawValue = field('value');
      const trimmedValue = typeof rawValue === 'string' ? rawValue.trim() : '';
      const value = trimmedValue ? trimmedValue.slice(0, MAP_LEGEND_VALUE_LIMIT) : undefined;
      const rawGroup = field('group');
      const trimmedGroup = typeof rawGroup === 'string' ? rawGroup.trim() : '';
      // Ellipsized, not sliced: unlike `value`, a group name is rendered prose rather than a key
      // matched against `point.field`, so a visible truncation marker is the honest bound.
      const group = trimmedGroup
        ? boundedLegendText(trimmedGroup, MAP_LEGEND_LABEL_LIMIT)
        : undefined;
      const rawIcon = field('icon');
      const icon = isSafeNonArrayObject(rawIcon) ? projectIconPaint(rawIcon) : undefined;
      entries.push(Object.freeze({
        color: rawColor.slice(0, MAP_LEGEND_COLOR_LIMIT),
        label,
        pattern: rawPattern as LyraMapLegendPattern,
        // An absent or unusable category key leaves no `value` key at all, on the same reasoning as
        // `icon` below: a legend that never used categories reads back byte-identically.
        ...(value ? { value } : {}),
        // Same rule for the section name, so an empty string means "ungrouped" rather than an
        // empty heading and a legend that never used sections reads back byte-identically.
        ...(group ? { group } : {}),
        // An absent or rejected glyph leaves no `icon` key at all, so a color-only row keeps
        // reading back exactly as it did before glyphs existed.
        ...(icon ? { icon } : {}),
      }));
    } catch {
      // A hostile record is omitted without preventing later valid entries from rendering.
    }
  }

  // A rejected nonempty input has a visible projection even when it admits no rows.
  const frozenEntries = inputCount > 0 ? Object.freeze(entries) : EMPTY_MAP_LEGEND;
  const omittedCount = Math.max(0, inputCount - frozenEntries.length);
  const projection: LyraMapLegendProjection = Object.freeze({
    inputCount,
    renderedCount: frozenEntries.length,
    omittedCount,
    truncatedLabelCount,
    truncated: omittedCount > 0 || truncatedLabelCount > 0,
  });
  return {
    entries: frozenEntries,
    projection,
    grouped: frozenEntries.some((entry) => entry.group !== undefined),
  };
}

const EMPTY_HIDDEN_CATEGORIES = Object.freeze([]) as readonly string[];

/**
 * Bounded, deduplicated, frozen hidden-key snapshot. Mirrors `normalizeMapLegend()`'s
 * descriptor-safe discipline and `chart-legend-visibility.ts`'s `normalizeHiddenDatasets()`: a
 * caller-owned value can revoke between two reads, so every boundary read is contained and later
 * code only sees the canonical result rather than the caller's object.
 *
 * Keys are trimmed and bounded exactly as a legend row's own `value` is, so a key that would
 * match a bounded row still matches it. Duplicates keep their first occurrence, the same
 * first-wins rule `point.colors` applies to the very same category strings.
 */
function normalizeMapHiddenCategories(value: unknown): readonly string[] {
  const input: readonly unknown[] = isRuntimeArray(value) ? value : [];
  const length = Math.min(MAP_LEGEND_SCAN_LIMIT, admittedListLength(input));
  const keys: string[] = [];
  for (let index = 0; index < length && keys.length < MAP_LEGEND_ITEM_LIMIT; index++) {
    try {
      const candidate = readOwnDataValue(input, String(index));
      if (typeof candidate !== 'string') continue;
      const key = candidate.trim().slice(0, MAP_LEGEND_VALUE_LIMIT);
      if (!key || keys.includes(key)) continue;
      keys.push(key);
    } catch {
      // A hostile element is skipped without preventing later valid keys from being admitted.
    }
  }
  return keys.length ? (Object.freeze(keys) as readonly string[]) : EMPTY_HIDDEN_CATEGORIES;
}

/**
 * A legend row's glyph. Painted in `currentColor` so the swatch's inline entry color reaches both
 * fill and stroke through one property — which is also what lets forced-colors mode replace it
 * wholesale, since a system color override lands on `color` and the glyph follows.
 *
 * Decorative by construction: the row's own visible label carries the meaning a sighted reader
 * takes from the shape, and the wrapping swatch is already `aria-hidden` and `inert`.
 */
function renderLegendIcon(
  icon: LyraMapPointIcon | Omit<LyraMapPointIcon, 'value'>,
): TemplateResult {
  const [x, y, width, height] = icon.viewBox ?? DEFAULT_ICON_VIEW_BOX;
  const mode = icon.mode ?? 'fill';
  return html`<svg
    class="legend-icon"
    viewBox=${`${x} ${y} ${width} ${height}`}
    focusable="false"
  ><path
      d=${icon.path}
      fill=${mode === 'stroke' ? 'none' : 'currentColor'}
      stroke=${mode === 'fill' ? 'none' : 'currentColor'}
      stroke-width=${icon.strokeWidth ?? DEFAULT_ICON_STROKE_WIDTH}
      stroke-linecap=${icon.lineCap ?? 'round'}
      stroke-linejoin=${icon.lineJoin ?? 'round'}
    ></path></svg>`;
}

const PEER_CHROME_PARTS: ReadonlyArray<readonly [string, string]> = [
  ['.maplibregl-marker', 'marker'],
  ['.maplibregl-popup', 'popup'],
  ['.maplibregl-popup-content', 'popup-content'],
  ['.maplibregl-popup-close-button', 'popup-close-button'],
  ['.maplibregl-control-container', 'controls'],
  ['.map-control-row-top', 'controls-top'],
  ['.map-control-row-bottom', 'controls-bottom'],
  ['.maplibregl-ctrl-top-left', 'controls-top-left'],
  ['.maplibregl-ctrl-top-right', 'controls-top-right'],
  ['.maplibregl-ctrl-bottom-left', 'controls-bottom-left'],
  ['.maplibregl-ctrl-bottom-right', 'controls-bottom-right'],
  ['.maplibregl-ctrl-attrib', 'attribution'],
  ['.maplibregl-ctrl-attrib a', 'attribution-link'],
  ['.maplibregl-ctrl-attrib-button', 'attribution-toggle'],
  ['.maplibregl-ctrl-attrib-inner', 'attribution-content'],
  ['.maplibregl-ctrl-group:has(.maplibregl-ctrl-zoom-in, .maplibregl-ctrl-compass)', 'navigation'],
  ['.maplibregl-ctrl-zoom-in', 'zoom-in'],
  ['.maplibregl-ctrl-zoom-out', 'zoom-out'],
  ['.maplibregl-ctrl-compass', 'compass'],
  ['.maplibregl-ctrl-scale', 'scale'],
  ['.maplibregl-ctrl:has(.maplibregl-ctrl-geolocate)', 'geolocate-control'],
  ['.maplibregl-ctrl-geolocate', 'geolocate'],
  ['.maplibregl-ctrl-zoom-in .maplibregl-ctrl-icon', 'zoom-in-icon'],
  ['.maplibregl-ctrl-zoom-out .maplibregl-ctrl-icon', 'zoom-out-icon'],
  ['.maplibregl-ctrl-compass .maplibregl-ctrl-icon', 'compass-icon'],
  ['.maplibregl-ctrl-geolocate .maplibregl-ctrl-icon', 'geolocate-icon'],
  ['.map-scene-globe-control', 'globe-control'],
  ['.map-scene-globe-control button', 'globe-button'],
  ['.map-scene-globe-control .map-scene-control-icon', 'globe-icon'],
  ['.map-scene-terrain-control', 'terrain-control'],
  ['.map-scene-terrain-control button', 'terrain-button'],
  ['.map-scene-terrain-control .map-scene-control-icon', 'terrain-icon'],
];
const PEER_CHROME_SELECTOR = PEER_CHROME_PARTS.map(([selector]) => selector).join(', ');

function addPartToken(element: Element, token: string): void {
  const tokens = new Set((element.getAttribute('part') ?? '').split(/\s+/).filter(Boolean));
  tokens.add(token);
  element.setAttribute('part', [...tokens].join(' '));
}

/** Rendered credit visibility: a compact peer shows credits only with compact-show, and a details
 *  root additionally only while open (native drag minimization removes compact-show alone). */
function attributionExpanded(element: Element): boolean {
  const shown = !element.classList.contains('maplibregl-compact') || element.classList.contains('maplibregl-compact-show');
  return element.localName === 'details' ? shown && element.hasAttribute('open') : shown;
}

/**
 * Declarative GeoJSON fill layer, colored by interpolating `field`'s value
 * across `stops`.
 */
export interface LyraMapChoroplethLayer extends LyraMapInteractionOptions {
  readonly sourceId: string;
  readonly geojson: FeatureCollection;
  readonly field: string;
  /**
   * `[value, color]` pairs, ascending by `value`, fed to a maplibre-gl `interpolate` or `step`
   * expression. CSS custom-property references are resolved against the host before they reach
   * MapLibre's WebGL canvas and refreshed on live ancestor theme changes without rebuilding map
   * sources or layers. Must contain at least one pair -- an empty array can't build a valid
   * expression, so it's ignored (the existing fill layer, if any, is left as-is) rather than
   * applied.
   */
  readonly stops: readonly (readonly [number, string])[];
  /**
   * How the fill color is interpolated between `stops`. `'linear'` (the default) spaces the ramp
   * evenly in value; `'logarithmic'` compresses it, which is
   * what a heavy-tailed quantity — price, population, income — needs. On a linear ramp every value
   * below the maximum falls into the first color band, so the map reads as one flat color plus a
   * couple of outliers.
   *
   * This exposes an existing maplibre-gl capability rather than adding one: it emits
   * `['interpolate', ['exponential', base], …]`, whose sub-1 base yields the logarithmic-style
   * compression. Crucially, `stops` stay in the data's own units either way, so the legend keeps
   * reading in real values instead of log units.
   */
  readonly interpolation?: LyraMapChoroplethInterpolation | undefined;

  /**
   * Color for values BELOW the first `stops` threshold, used only when `interpolation` is
   * `'step'` — maplibre's `['step', …]` requires that base output before its first threshold.
   *
   * Defaults to the first stop's own color, which makes the common case (a legend whose first band
   * starts at the data's minimum) need no extra configuration. CSS custom-property references are
   * resolved against the host before reaching MapLibre and refreshed with the stop colors on
   * live theme changes. Set it when the map should distinguish
   * "below the lowest advertised band" from the lowest band itself.
   */
  readonly stepBaseColor?: string | undefined;
  /**
   * How features without a usable value paint and are reported. A feature has no value when its
   * `field` property is missing, `null` or not a number. Without `noData`, such a feature is not
   * painted by this layer at all, so an application had to split its data into a second layer to
   * show it. `noData: {}` accepts every default.
   *
   * A click on a no-data feature reports `noData: true` in the `lr-map-click` detail. With
   * `choroplethLegend`, the legend shows a swatch for it, captioned `label`.
   */
  readonly noData?: LyraMapChoroplethNoData | undefined;
}

/** Paint and caption for choropleth features that have no value. */
export interface LyraMapChoroplethNoData {
  /** Fill color. A `var(--lr-…)` reference resolves against the host like `stops`. Defaults to the
   *  neutral data tone. */
  readonly color?: string | undefined;
  /** Outline color, drawn on no-data features only. Without it they have no distinct outline. */
  readonly strokeColor?: string | undefined;
  /** Independent outline width in CSS pixels, clamped to 0–200. With strokeColor, a positive
   * width draws a full-opacity line on missing-value polygons. Zero hides their outline.
   * Omitting the width uses the native fill outline. */
  readonly strokeWidth?: number | undefined;
  /** Legend caption. Caller data, rendered verbatim; defaults to the localized "No data". */
  readonly label?: string | undefined;
}

/**
 * How a choropleth's fill color is derived from its stops.
 *
 * `'linear'` and `'logarithmic'` both emit a maplibre `['interpolate', …]` expression, producing a
 * continuous ramp. `'step'` emits `['step', …]` instead, giving DISCRETE bands.
 *
 * A continuous ramp is wrong whenever the legend advertises a fixed set of ranges with one swatch
 * each: it puts colors on the map that appear nowhere in the legend, and renders two regions in the
 * same advertised band as visibly different colors. `legendGradient` covers the opposite case (a
 * gradient legend) but could not express this one.
 */
export type LyraMapChoroplethInterpolation = 'linear' | 'logarithmic' | 'step';

/**
 * Exponential base for `'logarithmic'` choropleth interpolation.
 *
 * maplibre-gl has no `['log']` interpolation type; `['exponential', base]` with a base below 1 is
 * the documented way to weight the ramp toward the low end of the domain, which is the visual
 * effect a log scale is wanted for. 0.25 spreads a heavy-tailed distribution's mass across the
 * palette without collapsing the top of the range into a single band.
 */
const CHOROPLETH_LOG_INTERPOLATION_BASE = 0.25;

/** Number of exact MapLibre interpolation samples retained per legend interval. The public stop
 * count is already bounded, so this remains a bounded amount of inline gradient data. */
const CHOROPLETH_LEGEND_SAMPLES_PER_INTERVAL = 8;

/** MapLibre's exponential interpolation factor, kept in lockstep with the expression emitted for
 * a logarithmic choropleth. */
function choroplethLogInterpolationFactor(input: number, lower: number, upper: number): number {
  const difference = upper - lower;
  if (!(difference > 0)) return 0;
  const progress = input - lower;
  const denominator = Math.pow(CHOROPLETH_LOG_INTERPOLATION_BASE, difference) - 1;
  const factor = (Math.pow(CHOROPLETH_LOG_INTERPOLATION_BASE, progress) - 1) / denominator;
  // A gap too small for the exponential to differ from 1 underflows the denominator to zero; the
  // curve is indistinguishable from a straight line there, so the linear ratio is the exact limit.
  return denominator !== 0 && Number.isFinite(factor)
    ? finiteRange(factor, 0, 0, 1)
    : finiteRatio(input, lower, upper);
}

function compactGradientPercent(value: number): string {
  return String(Math.round(Math.min(100, Math.max(0, value)) * 10_000) / 10_000);
}

/**
 * Builds the continuous legend image. Linear choropleths retain the authored stops verbatim;
 * logarithmic choropleths sample the same exponential factor MapLibre evaluates and place those
 * mixed colors at their true data positions. CSS gradients have no exponential easing primitive,
 * so bounded sampling is the narrow way to keep the visible key truthful.
 */
function choroplethLegendGradientImage(
  stops: readonly (readonly [number, string])[],
  interpolation: LyraMapChoroplethInterpolation | undefined,
): string {
  const lo = stops[0]!;
  const hi = stops[stops.length - 1]!;
  const hasRange = hi[0] > lo[0];
  const stopPercent = (value: number, index: number): number =>
    (hasRange ? finiteRatio(value, lo[0], hi[0]) : index / (stops.length - 1)) * 100;

  if (interpolation !== 'logarithmic' || !hasRange) {
    const image = stops
      .map(
        ([value, color], index) =>
          `${color} ${compactGradientPercent(stopPercent(value, index))}%`,
      )
      .join(', ');
    return `linear-gradient(to right, ${image})`;
  }

  const image = [`${lo[1]} 0%`];
  for (let index = 1; index < stops.length; index += 1) {
    const lower = stops[index - 1]!;
    const upper = stops[index]!;
    if (upper[0] <= lower[0]) {
      image.push(`${upper[1]} ${compactGradientPercent(stopPercent(upper[0], index))}%`);
      continue;
    }
    for (let sample = 1; sample <= CHOROPLETH_LEGEND_SAMPLES_PER_INTERVAL; sample += 1) {
      const intervalProgress = sample / CHOROPLETH_LEGEND_SAMPLES_PER_INTERVAL;
      const input = finiteInterpolate(lower[0], upper[0], intervalProgress);
      const position = finiteRatio(input, lo[0], hi[0]) * 100;
      if (sample === CHOROPLETH_LEGEND_SAMPLES_PER_INTERVAL) {
        image.push(`${upper[1]} ${compactGradientPercent(position)}%`);
        continue;
      }
      const factor = Math.min(
        1,
        Math.max(0, choroplethLogInterpolationFactor(input, lower[0], upper[0])),
      );
      const lowerWeight = compactGradientPercent((1 - factor) * 100);
      const upperWeight = compactGradientPercent(factor * 100);
      image.push(
        `color-mix(in srgb, ${lower[1]} ${lowerWeight}%, ${upper[1]} ${upperWeight}%) ` +
          `${compactGradientPercent(position)}%`,
      );
    }
  }
  return `linear-gradient(to right, ${image.join(', ')})`;
}

/**
 * What a `dataLayers` entry renders.
 *
 * `'auto'` (the default) splits the source by geometry into the
 * fill/line/circle layers below. `'heatmap'` replaces that split with MapLibre's own first-class
 * `heatmap` layer — a density surface, which the geometry split cannot express at all: thousands of
 * overlapping circles read as one opaque blob, not as where the data is concentrated.
 */
export type LyraMapDataLayerKind = 'auto' | 'heatmap';

/**
 * Native MapLibre marker clustering for one `dataLayers` entry.
 *
 * Clustering is a *source* option plus layers, not new rendering machinery: setting this adds
 * `cluster`/`clusterRadius`/`clusterMaxZoom` to the entry's GeoJSON source and swaps its geometry
 * split for a `${sourceId}-cluster` circle, a `${sourceId}-cluster-count` label, and a
 * `${sourceId}-circle` layer for the points that stayed unclustered. It is the answer to a
 * thousands-of-pins map, which `markers` cannot be: `markers` mints one real DOM element per entry,
 * which is correct for tens of pins and unreadable (and expensive) for thousands.
 *
 * A clustered source carries points only — MapLibre drops non-point geometry when clustering — so no
 * fill/line layer is created for a clustered entry.
 */
export interface LyraMapClusterOptions {
  /** Cluster radius in pixels at each zoom level. Defaults to 50, MapLibre's own default. */
  readonly radius?: number | undefined;
  /** Zoom past which points stop being clustered. Defaults to 14. */
  readonly maxZoom?: number | undefined;
  /**
   * `[pointCount, radiusPx]` breaks for the cluster circle, in the same ascending `[value, output]`
   * shape as `choropleth.stops` and with the same `['step', …]` semantics: the first entry's output
   * is also the base, so counts below the first threshold use it.
   */
  readonly radiusSteps?: readonly (readonly [number, number])[] | undefined;
  /**
   * `[pointCount, color]` breaks for the cluster circle. Same vocabulary as `choropleth.stops`,
   * including color resolution: a `var(--lr-…)` reference is resolved against the host before it
   * reaches MapLibre, which paints to a WebGL canvas and never sees the CSS cascade.
   */
  readonly colorSteps?: readonly (readonly [number, string])[] | undefined;
  /** Outline color for aggregate cluster circles only. Defaults to the layer stroke, color, then tone; individual pins keep their layer paint. */
  readonly strokeColor?: string | undefined;
  /**
   * Font stack for the cluster count label, which must exist in the style's glyph or font-file source.
   * Defaults to MapLibre's spec default; supply the names your style actually ships when that
   * default is absent. The count label is skipped when the style declares neither `glyphs` nor
   * readable native `font-faces`, since a text layer without a font source cannot paint text.
   */
  readonly countFont?: readonly string[] | undefined;
  /** Count label foreground. Unset, each count takes the layer tone's on-color when it reaches
   *  4.5:1 contrast with its own circle fill (a translucent on-color is scored as it looks over
   *  that fill), otherwise white or black. CSS token references resolve against this map. */
  readonly countColor?: string | undefined;
  /** Optional count label halo color. Without it, the label has no halo. */
  readonly countHaloColor?: string | undefined;
  /** Halo width in CSS pixels, clamped to 0–3 (one quarter of the 12px count text size). Defaults to 1 when a halo color is set. */
  readonly countHaloWidth?: number | undefined;
  /**
   * Zooms into a cluster when it is clicked: the camera eases to the cluster's position at the
   * zoom where it breaks apart (clamped to the camera range), honoring reduced motion and writing
   * the result back to `center` and `zoom`. `lr-map-click` still fires first, with
   * `origin: 'cluster'`. Defaults to `false`.
   */
  readonly zoomOnClick?: boolean | undefined;
}

/** A heatmap paint value expressed either as one constant or bounded `[zoom, value]` stops. */
export type LyraMapHeatmapZoomValue =
  | number
  | readonly (readonly [zoom: number, value: number])[];

/** Paint configuration for a `kind: 'heatmap'` data layer. */
export interface LyraMapHeatmapOptions {
  /** Feature property weighting each point. Omitted, every point weighs 1 (MapLibre's default). */
  readonly weightField?: string | undefined;
  /**
   * `[min, max]` of `weightField` in the data's own units, mapped onto MapLibre's 0–1 weight. Without
   * it the raw property value is used, which saturates the surface for any quantity above ~1.
   */
  readonly weightRange?: readonly [number, number] | undefined;
  /**
   * `[density, color]` ramp stops, density in `[0, 1]` — the same `[value, color]` vocabulary
   * `choropleth.stops` and `legendGradient` already share, `var(--lr-…)` references included. A ramp
   * that does not start at density 0 gets a fully transparent stop prepended, because a colored zero
   * tints the entire map.
   *
   * One stop is therefore enough, as long as it sits above density 0: `[[1, hot]]` is spelled
   * exactly the way it reads, transparent to hot. The only ramp that cannot be honored is a lone
   * stop AT density 0, which is a flat color rather than a gradient; that one falls back to the
   * default ramp.
   */
  readonly stops?: readonly (readonly [number, string])[] | undefined;
  /** Kernel radius in pixels, or linear `[zoom, radius]` stops. Zooms clamp to `[0, 24]`, radii
   * to `[1, 200]`, and a scalar/default remains 30. */
  readonly radius?: LyraMapHeatmapZoomValue | undefined;
  /** Global intensity multiplier, or linear `[zoom, intensity]` stops. Zooms clamp to `[0, 24]`,
   * intensity to `[0, 100]`, and a scalar/default remains 1. */
  readonly intensity?: LyraMapHeatmapZoomValue | undefined;
  /** Whole-layer opacity in `[0, 1]`. Omitted, MapLibre's own default remains in force. */
  readonly opacity?: number | undefined;
}

/** Paint for an auto data layer's lines and polygon outlines. */
export interface LyraMapLineOptions {
  /** Feature property for numeric stops or string categories. */
  readonly field?: string | undefined;
  /** Linear [value, color] stops. First 64 entries are inspected, sorted and deduplicated
   * first-wins. Two usable stops are required; otherwise the flat stroke color remains.
   * CSS variables resolve on the host. Share these stops with legendGradient for a matching key. */
  readonly stops?: readonly (readonly [number, string])[] | undefined;
  /** String category/color pairs. The first 32 entries are inspected and valid duplicates are first-wins.
   * Usable categories take precedence over numeric stops. Unmatched features use strokeColor/color/tone. */
  readonly colors?: readonly (readonly [string, string])[] | undefined;
  /** Alternating dash and gap lengths in line widths, or up to 32 category/pattern pairs keyed by field.
   * Patterns contain 1–32 lengths in [0, 256] with a positive total. Unmatched features are solid. */
  readonly dash?: readonly number[] | readonly (readonly [string, readonly number[]])[] | undefined;
  /** Constant stroke width in CSS pixels, clamped to [0, 200]. Defaults to 2. */
  readonly width?: number | undefined;
  /** Linear [zoom, width] stops overriding width when usable. The first 32 entries are inspected,
   * zooms clamp to [0, 24], widths to [0, 200], and valid duplicate zooms are first-wins.
   * A single usable stop supplies a constant. */
  readonly widthStops?: readonly (readonly [zoom: number, width: number])[] | undefined;
  /** Base opacity clamped to [0, 1]. Defaults to 1. */
  readonly opacity?: number | undefined;
  /** String feature property for opacity categories. Defaults to field when omitted or blank. */
  readonly opacityField?: string | undefined;
  /** String category/opacity pairs keyed by opacityField. The first 32 pairs are inspected and valid
   * duplicates are first-wins. Matching features use their category opacity clamped to [0, 1].
   * Unmatched features use opacity. Hidden legend categories still use field when present
   * and multiply the resulting opacity by --lr-map-hidden-category-opacity. */
  readonly opacities?: readonly (readonly [category: string, opacity: number])[] | undefined;
}

/** Numeric radius interpolation: inclusive threshold bands or a continuous linear ramp. */
export type LyraMapPointRadiusInterpolation = 'step' | 'linear';

/** A numeric feature field mapped to an individual point's radius, independently of clustering. */
export interface LyraMapPointRadiusOptions {
  /** Numeric feature property. Missing, non-numeric and non-finite values use fallback. */
  readonly field: string;
  /** First 32 pairs are inspected; finite [value, radius] pairs are sorted and deduplicated first-wins. Radii clamp
   * to [0, 200] CSS pixels. One usable stop is constant; no usable stops use fallback. */
  readonly stops: readonly (readonly [number, number])[];
  /** Defaults to step. Step uses the first radius below the first threshold; linear clamps
   * outside the domain. An unrepresentable linear domain uses fallback. */
  readonly interpolation?: LyraMapPointRadiusInterpolation | undefined;
  /** Radius for invalid feature values or unusable scales. Defaults to 5; clamped to [0, 200]. */
  readonly fallback?: number | undefined;
}

/** A category's SVG path, rasterized locally without parsing markup or fetching resources. */
export interface LyraMapPointIcon {
  /** Exact string category matched against point.iconField, or point.field when omitted. */
  readonly value: string;
  /** SVG path data only, at most 8192 characters. Markup, URLs and non-path commands are rejected. */
  readonly path: string;
  /** SVG [minX, minY, width, height]. Defaults to [0, 0, 24, 24]; dimensions must be positive. */
  readonly viewBox?: readonly [number, number, number, number] | undefined;
  /** Fill, stroke, or both using point.iconColor. Defaults to fill. */
  readonly mode?: LyraMapPointIconMode | undefined;
  /** Stroke width in viewBox units, clamped to [0, 200]. Defaults to 2. Zero paints no stroke. */
  readonly strokeWidth?: number | undefined;
  /** Open-path endpoint shape. Defaults to round. */
  readonly lineCap?: LyraMapPointIconLineCap | undefined;
  /** Segment join shape. Defaults to round; miter joins retain the canvas miter limit of 10. */
  readonly lineJoin?: LyraMapPointIconLineJoin | undefined;
}

/** Category colors and optional symbols for points, including unclustered points in a cluster source. */
export interface LyraMapPointOptions {
  /** Visible unclustered points can display center-cropped thumbnails from an HTTP(S) URL property.
   * Size defaults to 32 CSS pixels (1–96). Shape defaults to circle. A CSS border color draws a one-pixel rim. */
  readonly image?: { readonly field: string; readonly size?: number | undefined; readonly shape?: 'circle' | 'square' | undefined; readonly border?: string | undefined } | undefined;
  /** String feature property to match. Unknown, missing and non-string values use the flat layer color. */
  readonly field?: string | undefined;
  /** [category, CSS color] pairs; first 32 inspected, duplicate categories first-wins. */
  readonly colors?: readonly (readonly [string, string])[] | undefined;
  /** Point radius in CSS pixels, clamped to [0, 200], or a numeric feature-field scale. Defaults to 5. */
  readonly radius?: number | LyraMapPointRadiusOptions | undefined;
  /** Point outline width in CSS pixels, clamped to [0, 200]. Defaults to 0. */
  readonly strokeWidth?: number | undefined;
  /** Outline color; defaults to the layer's strokeColor/color/tone. CSS variables resolve on the host. */
  readonly strokeColor?: string | undefined;
  /** String feature property used for icon matching; defaults to field. */
  readonly iconField?: string | undefined;
  /** First 32 icons inspected, duplicate values first-wins. Unknown categories keep their circle. */
  readonly icons?: readonly LyraMapPointIcon[] | undefined;
  /** Icon fill/stroke ink; defaults to the layer tone's contrasting foreground. CSS variables supported. */
  readonly iconColor?: string | undefined;
  /** Icon bounding square in CSS pixels, clamped to [1, 200]. Defaults to 16. */
  readonly iconSize?: number | undefined;
}

/** One GeoJSON source rendered as three layers (`${sourceId}-fill` for polygons, `${sourceId}-line`
 *  for lines/outlines, `${sourceId}-circle` for points), or — under `cluster`/`kind` — as the
 *  cluster or heatmap layers those describe. Colors resolve from `--lr-*` tokens at apply time,
 *  defaulting to `accent`. */
export interface LyraMapGeoJsonDataLayer extends LyraMapInteractionOptions {
  /** Trimmed nonempty business identity. A collection retains the first occurrence and ignores
   * blank or later duplicate `sourceId` records. */
  readonly sourceId: string;
  readonly geojson: Feature | FeatureCollection;
  /** Logical data-layer sourceId or native layer anchor. Missing targets append; cycles reject the proposal. */
  readonly before?: string | undefined;
  /** Finite native minimum, clamped to [0,24], inclusive. Defaults to zero. */
  readonly minZoom?: number | undefined;
  /** Finite native maximum, clamped to [0,24], exclusive. Defaults to 24. Equal bounds are empty. */
  readonly maxZoom?: number | undefined;
  readonly tone?: 'accent' | 'success' | 'warning' | 'danger' | 'neutral' | undefined;

  /**
   * Explicit fill color, overriding `tone` for the polygon fill only. Any CSS color, including a
   * `var(--lr-…)` reference.
   *
   * Exists because a fill and its outline want opposite things on a choropleth-plus-overlay map,
   * and the difference is measurable rather than aesthetic: the fill competes for area with the
   * choropleth beside it, so it has to sit quiet, while the 1px outline competes with nothing and
   * is the only thing keeping a no-data region's shape readable once the fill is that faint.
   * Deriving one from the other put a real case at 1.41:1 against a light basemap — under WCAG
   * 1.4.11's 3:1 floor for graphical objects — leaving the region indistinguishable from bare
   * basemap.
   */
  readonly color?: string | undefined;

  /**
   * Explicit line/outline color, overriding `tone` for the `-line` and `-circle` layers. Falls back
   * to `color`, then to `tone`. See `color` for why these are separable.
   */
  readonly strokeColor?: string | undefined;

  /** Line/outline paint in the default geometry split. Ignored by cluster and heatmap entries.
   * Does not change point colors or polygon fills. Updates repaint existing layers in place. */
  readonly line?: LyraMapLineOptions | undefined;

  /** Category point paint and safe path icons. Works with auto and clustered entries; ignored by heatmaps.
   * Categories share this source and therefore cluster together. No DOM marker is allocated per point. */
  readonly point?: LyraMapPointOptions | undefined;

  /** What this entry renders. Defaults to `'auto'`. */
  readonly kind?: LyraMapDataLayerKind | undefined;

  /**
   * Paint configuration for `kind: 'heatmap'`. Ignored under any other kind, so it can be carried
   * beside an `'auto'` entry without effect.
   */
  readonly heatmap?: LyraMapHeatmapOptions | undefined;

  /**
   * Enables native MapLibre clustering for this entry. `cluster: {}` accepts every default.
   *
   * Ignored when `kind` is `'heatmap'`: a heatmap already aggregates density, and clustering its
   * input would feed it one weighted point per cluster instead of the real distribution.
   */
  readonly cluster?: LyraMapClusterOptions | undefined;

  /** Text labels require a glyph-capable style. Clustered sources label only unclustered points.
   * Heatmaps and line placement on clustered points do not accept labels. */
  readonly label?: LyraMapLabelOptions | undefined;
}

/** Each entry becomes one real, individually-focusable DOM marker button with activation
 *  listeners -- unbounded input would let a hostile/oversized `markers` assignment synchronously
 *  mint an unbounded number of them. First-N deterministic truncation, matching
 *  lightbox.class.ts's `MAX_LIGHTBOX_IMAGES` and image-viewer.class.ts's
 *  `IMAGE_VIEWER_HIGHLIGHT_LIMIT`. */
const MAX_MAP_MARKERS = 2_000;
/** MarkerOptions.color's documented default in both renderers, retained for invalid authored paint. */
const MAPLIBRE_DEFAULT_MARKER_COLOR = '#3fb1ce';
/**
 * Per-anchor popup offsets for the engine's default pin (27x41 px, centred 14 px above its
 * coordinate, head radius 13.5 px), each pushed a further 6 px outward so the popup also clears
 * the 4 px selection and focus rings drawn around the marker. Without an explicit offset the
 * engine applies the same pin geometry with no room for those rings; a scalar offset would ignore
 * the pin entirely and cover it.
 */
const MARKER_POPUP_OFFSET = (() => {
  const clear = 6, head = 13.5, diagonal = head / Math.SQRT2, top = 34.5, bottom = 6.5, centre = 24.6;
  return Object.freeze({
    top: [0, bottom + clear], 'top-left': [0, bottom + clear], 'top-right': [0, bottom + clear],
    bottom: [0, -(top + clear)],
    'bottom-left': [diagonal + clear, -(centre + diagonal + clear)],
    'bottom-right': [-(diagonal + clear), -(centre + diagonal + clear)],
    left: [head + clear, -centre], right: [-(head + clear), -centre],
  } satisfies Record<string, [number, number]>);
})();

export interface LyraMapMarker {
  /** Optional explicit business identity. Explicit IDs are trimmed and must be nonempty; the
   * first occurrence is retained. Markers with no `id` remain distinct by coordinate occurrence. */
  readonly id?: string | undefined;
  readonly lngLat: readonly [number, number];
  /** A CSS color. When omitted, the themed `--lr-color-brand` token is resolved instead of
   * maplibre-gl's own hardcoded default, so an unstyled pin still tracks the active theme.
   * Invalid values and `url()` paint servers use maplibre-gl's default marker color. */
  readonly color?: string | undefined;
  /** Visible popup text and the marker button's accessible name. A runtime record with a
   * non-string label is malformed and omitted without suppressing valid sibling markers. */
  readonly label?: string | undefined;
  /**
   * Rendered as the marker's popup content via maplibre-gl's
   * `Popup.setHTML()` -- parsed as raw markup, inline event handlers
   * included. This is the library's one explicit unsafe-HTML escape hatch:
   * only ever pass trusted content, and sanitize anything derived from user
   * input before assigning it here. Prefer `label` (rendered via the safe
   * `Popup.setText()`) whenever the content is plain text.
   */
  readonly unsafeHtml?: string | undefined;
}

/** Input path that activated a declarative map marker. */
export type LyraMapMarkerActivationSource = 'pointer' | 'keyboard';

/** How a dispatched marker activation lets the popup toggle that follows it proceed. */
interface MarkerToggleDecision {
  /** False when a listener canceled the activation. */
  readonly open: boolean;
  /** Deeply focused element before dispatch, checked again when the peer toggles the popup. */
  readonly focusBefore: Element | null;
}

/** Immutable payload emitted when a declarative marker is activated. */
export interface LyraMapMarkerActivationDetail {
  /** Trimmed explicit marker identity, or `undefined` for an idless marker. */
  readonly id: string | undefined;
  /** Validated marker position as `[longitude, latitude]`. */
  readonly lngLat: readonly [number, number];
  /** The accepted declarative marker snapshot. */
  readonly marker: LyraMapMarker;
  /** Whether activation came through click/pointer semantics or the keyboard contract. */
  readonly source: LyraMapMarkerActivationSource;
}

/** Extracts a marker name from trusted popup markup without attaching or executing it. Elements
 * whose text is not exposed as visible content are excluded before whitespace is normalized. */
function popupText(host: Element, markup: string): string {
  const template = host.ownerDocument.createElement('template');
  template.innerHTML = markup;
  for (const hidden of template.content.querySelectorAll(
    'script, style, template, [hidden], [aria-hidden="true"]',
  )) hidden.remove();
  return template.content.textContent.replace(/\s+/gu, ' ').trim();
}

function markerPopupText(host: Element, markup: unknown): string {
  return typeof markup === 'string' && markup ? popupText(host, markup) : '';
}

/** Each entry becomes a source plus up to three GL layers (`fill`/`line`/`circle`) -- unbounded
 *  input would let a hostile/oversized `dataLayers` assignment synchronously add an unbounded
 *  number of sources/layers to the underlying map. First-N deterministic truncation, same
 *  rationale and pattern as `MAX_MAP_MARKERS` above. */

/** Immutable descriptor projection used exclusively after a layer reaches the map boundary. */
interface MapLayerIdentityDraft {
  readonly geojson: Map<string, string>;
  readonly external: Map<string, string>;
  nextGeojson: number;
  nextExternal: number;
  externalStyle: number;
}

const EMPTY_CANONICAL_MAP_DATA_LAYERS: readonly CanonicalMapDataLayer[] = Object.freeze([]);

/**
 * Every layer suffix one `dataLayers` entry can own, across all kinds.
 *
 * Single source of truth on purpose: removal, private-id collision avoidance and the click
 * hit-test all enumerate layer ids, and a new kind that taught only one of them about its suffix
 * would leak layers on removal, or report a click on its own layer as open water.
 */
const DATA_LAYER_SUFFIXES = [
  '-fill',
  '-line',
  '-circle',
  '-point-icon',
  '-point-image',
  '-cluster',
  '-cluster-count',
  '-heatmap',
  '-label',
] as const;

/**
 * The subset of `DATA_LAYER_SUFFIXES` a click hit-tests.
 *
 * `-heatmap` is excluded because MapLibre's `queryRenderedFeatures()` returns nothing for a heatmap
 * layer — it is a rendered density surface, not addressable features — so querying it would only
 * add a layer id the peer has to reject. `-cluster-count` is excluded because it sits exactly on
 * top of the `-cluster` circle already queried and carries the same properties, so including it
 * would just make the label, rather than the cluster, the topmost hit.
 */
const QUERYABLE_DATA_LAYER_SUFFIXES = ['-fill', '-line', '-circle', '-cluster', '-point-icon', '-point-image', '-label'] as const;

/** MapLibre's own `heatmap-radius` default. */
const DEFAULT_HEATMAP_RADIUS = 30;
/** MapLibre's own `heatmap-intensity` default. */
const DEFAULT_HEATMAP_INTENSITY = 1;

/** Fixed 2x atlas raster size; display size is controlled by point.iconSize, not device allocation. */
const POINT_ICON_RASTER_SIZE = 64;

function rasterPointIcon(host: Element, icon: CanonicalPointIcon, color: string): ImageData | undefined {
  try {
    const canvas = host.ownerDocument.createElement('canvas');
    canvas.width = canvas.height = POINT_ICON_RASTER_SIZE;
    // Read back as ImageData right after painting, so keep the surface CPU-backed.
    const context = canvas.getContext('2d', { willReadFrequently: true });
    const Path = host.ownerDocument.defaultView?.Path2D;
    if (!context || !Path) return undefined;
    const [x, y, width, height] = icon.viewBox;
    const scale = POINT_ICON_RASTER_SIZE / Math.max(width, height);
    context.translate((POINT_ICON_RASTER_SIZE - width * scale) / 2, (POINT_ICON_RASTER_SIZE - height * scale) / 2);
    context.scale(scale, scale);
    context.translate(-x, -y);
    const path = new Path(icon.path);
    if (icon.mode !== 'stroke') {
      context.fillStyle = color;
      context.fill(path);
    }
    if (icon.mode !== 'fill' && icon.strokeWidth > 0) {
      context.strokeStyle = color;
      context.lineWidth = icon.strokeWidth;
      context.lineCap = icon.lineCap;
      context.lineJoin = icon.lineJoin;
      context.stroke(path);
    }
    return context.getImageData(0, 0, POINT_ICON_RASTER_SIZE, POINT_ICON_RASTER_SIZE);
  } catch {
    return undefined;
  }
}

/**
 * The rendering shape one entry asks for, as a comparable string. Two entries with the same shape
 * can reuse a source and its layers; a change means a full rebuild (see `_appliedDataLayerShapes`).
 */
function dataLayerShape(layer: CanonicalMapDataLayer): string {
  if (layer.kind === 'heatmap') return 'heatmap';
  const cluster = layer.cluster;
  if (!cluster) return 'auto';
  return `cluster:${cluster.radius}:${cluster.maxZoom}:${cluster.countFont?.join(',') ?? ''}`;
}

/** MapLibre expression that is true for a feature carrying a numeric `field` value. */
function choroplethHasValueExpression(field: string): unknown[] {
  return ['==', ['typeof', ['get', field]], 'number'];
}

/** The accepted map marker snapshot; `unsafeHtml` remains opaque after its own descriptor read. */
interface CanonicalMapMarker {
  readonly id: string | undefined;
  readonly lngLat: readonly [number, number];
  readonly color: string | undefined;
  readonly label: string | undefined;
  readonly unsafeHtml: unknown;
}

const EMPTY_CANONICAL_MAP_MARKERS: readonly CanonicalMapMarker[] = Object.freeze([]);
const UNPROJECTED_MAP_VALUE = Symbol('unprojected-map-value');

function projectMarkerLngLat(value: unknown): readonly [number, number] | undefined {
  try {
    const length = boundedOwnArrayLength(value, 2);
    if (length === undefined || length < 2) return undefined;
    const lngDescriptor = getOwnDataDescriptor(value as object, '0');
    const latDescriptor = getOwnDataDescriptor(value as object, '1');
    if (
      lngDescriptor === MISSING_OWN_DATA_DESCRIPTOR ||
      latDescriptor === MISSING_OWN_DATA_DESCRIPTOR ||
      isUnsafeDescriptor(lngDescriptor) ||
      isUnsafeDescriptor(latDescriptor) ||
      typeof lngDescriptor.value !== 'number' ||
      typeof latDescriptor.value !== 'number' ||
      !Number.isFinite(lngDescriptor.value) ||
      !Number.isFinite(latDescriptor.value) ||
      latDescriptor.value < -90 ||
      latDescriptor.value > 90
    )
      return undefined;
    return Object.freeze([lngDescriptor.value, latDescriptor.value] as const);
  } catch {
    return undefined;
  }
}

function projectMapMarker(value: unknown): CanonicalMapMarker | undefined {
  try {
    if (!isSafeNonArrayObject(value)) return undefined;
    const idDescriptor = getOwnDataDescriptor(value, 'id');
    const lngLatDescriptor = getOwnDataDescriptor(value, 'lngLat');
    const colorDescriptor = getOwnDataDescriptor(value, 'color');
    const labelDescriptor = getOwnDataDescriptor(value, 'label');
    const unsafeHtmlDescriptor = getOwnDataDescriptor(value, 'unsafeHtml');
    if (
      lngLatDescriptor === MISSING_OWN_DATA_DESCRIPTOR ||
      isUnsafeDescriptor(idDescriptor) ||
      isUnsafeDescriptor(lngLatDescriptor) ||
      isUnsafeDescriptor(colorDescriptor) ||
      isUnsafeDescriptor(labelDescriptor) ||
      isUnsafeDescriptor(unsafeHtmlDescriptor)
    )
      return undefined;
    const lngLat = projectMarkerLngLat(lngLatDescriptor.value);
    const idValue = optionalDescriptorValue(idDescriptor);
    const labelValue = optionalDescriptorValue(labelDescriptor);
    if (
      !lngLat ||
      (idValue !== undefined && typeof idValue !== 'string') ||
      (typeof idValue === 'string' && idValue.trim().length === 0) ||
      (labelValue !== undefined && typeof labelValue !== 'string')
    )
      return undefined;
    const colorValue = optionalDescriptorValue(colorDescriptor);
    return Object.freeze({
      id: typeof idValue === 'string' ? idValue.trim() : undefined,
      lngLat,
      color: typeof colorValue === 'string' ? colorValue : undefined,
      label: typeof labelValue === 'string' ? labelValue : undefined,
      unsafeHtml: optionalDescriptorValue(unsafeHtmlDescriptor),
    });
  } catch {
    return undefined;
  }
}

function projectMapMarkers(value: unknown): readonly CanonicalMapMarker[] {
  const explicitIds = new Set<string>();
  return projectFrozenRows(value, entry => {
    const marker = projectMapMarker(entry);
    if (marker?.id !== undefined) {
      if (explicitIds.has(marker.id)) return undefined;
      explicitIds.add(marker.id);
    }
    return marker;
  }, MAX_MAP_MARKERS, EMPTY_CANONICAL_MAP_MARKERS);
}

/** Sets popup content without MapLibre moving focus into an already open popup. */
/**
 * Both supported engines (MapLibre GL and the modular engine) accept per-anchor popup offsets.
 * `MaplibreModule` publishes only the scalar form, so the anchored form is reached through this
 * narrower constructor view instead of widening that public interface.
 */
type AnchoredOffsetPopupConstructor = new (options?: { offset?: typeof MARKER_POPUP_OFFSET }) => MapLibrePopupCapability;

function createMarkerPopup(mod: MaplibreModule): MapLibrePopupCapability {
  return new (mod.Popup as unknown as AnchoredOffsetPopupConstructor)({ offset: MARKER_POPUP_OFFSET });
}

function setPopupContent(popup: MapLibrePopupCapability, marker: CanonicalMapMarker): MapLibrePopupCapability {
  const options = popup.options;
  const focus = options?.focusAfterOpen;
  if (options) options.focusAfterOpen = false;
  try {
    if (marker.unsafeHtml) popup.setHTML(marker.unsafeHtml as string);
    else popup.setText(marker.label!);
  } finally {
    if (options) options.focusAfterOpen = focus;
  }
  return popup;
}

/**
 * Standard peer controls an `<lr-map>` adds and removes for you. Entries accept `true` (defaults),
 * `false` (disabled), or an options object. Attribution is enabled when omitted; other omitted
 * controls are disabled. The selected engine's control code loads only for enabled controls.
 */
export interface LyraMapGeolocateErrorDetail { readonly code: LyraMapGeolocationErrorCode; }
export interface LyraMapGeolocateOutOfBoundsDetail { readonly code: 'out-of-bounds'; }
/** Detail of `lr-map-attribution-toggle`: the owned attribution control's settled credit visibility. */
export interface LyraMapAttributionToggleDetail {
  /** Whether the native credits are now shown. */
  readonly expanded: boolean;
}
/** Detail of `lr-map-geolocate`: the position the user-activated geolocate control located. */
export interface LyraMapGeolocateDetail {
  /** `[longitude, latitude]` reported by the browser. */
  readonly lngLat: readonly [number, number];
  /** Radius of uncertainty in metres, as the browser reports it. */
  readonly accuracy: number;
}

/** Desired projection accepted from a component-owned globe control, before asynchronous application. */
export interface LyraMapProjectionChangeDetail {
  readonly projection: LyraMapProjection;
  readonly source: 'control';
}
/** What ended a camera-session action: a user gesture, another camera write, a style change or the engine. */
export type LyraMapCameraInterruptReason = 'user' | 'external' | 'style' | 'engine';
/** A camera-session viewpoint transition, tour or follow ended without the session asking. */
export interface LyraMapCameraInterruptDetail {
  readonly reason: LyraMapCameraInterruptReason;
}
/** Desired terrain accepted from a component-owned terrain control, before asynchronous application. */
export interface LyraMapTerrainChangeDetail {
  readonly terrain: LyraMapTerrain | null;
  readonly source: 'control';
}
export interface LyraMapControls {
  /** Basemap radios, grouped overlay switches and optional pickers driven by application state. */
  readonly layers?: false | LyraMapLayersControlOptions | undefined;
  /** Component-owned projection toggle; showing it does not acquire a projection override. */
  readonly globe?: boolean | LyraMapGlobeControlOptions | undefined;
  /** Component-owned terrain toggle; enabling uses this explicit existing raster elevation source. */
  readonly terrain?: false | LyraMapTerrainControlOptions | undefined;
  readonly navigation?: boolean | LyraMapNavigationControlOptions | undefined;
  readonly scale?: boolean | LyraMapScaleControlOptions | undefined;
  readonly geolocate?: boolean | LyraMapGeolocateControlOptions | undefined;
  /** Text or guarded linked credits. Controls in a corner read navigation, scale, geolocate, globe, terrain, attribution from top to bottom. */
  readonly attribution?: boolean | LyraMapAttributionControlOptions | undefined;
}

/**
 * Common imperative map capability returned by `LyraMap.map` without making
 * `maplibre-gl` a declaration dependency for consumers.
 */
export interface LyraMapInstance {
  /** Modular-engine readiness before imperative source/layer/projection/terrain mutations.
   * Absent when `engine="maplibre"` selects the canonical engine. */
  prepareFeatures?(requirements: LyraMapFeatureRequirements, options?: { signal?: AbortSignal }): Promise<void>;
  getCanvas(): HTMLCanvasElement;
  getCenter(): { lng: number; lat: number };
  getZoom(): number;
  setCenter(center: [number, number]): unknown;
  setZoom(zoom: number): unknown;
  resize(): unknown;
  /**
   * Deliberately `unknown` rather than `LyraMapBounds | null`. This interface is the peer-neutral
   * surface the real maplibre `Map` must structurally satisfy, and maplibre spells this parameter
   * `LngLatBoundsLike | null` — a union of a `LngLatBounds` class instance, a mutable
   * `[LngLatLike, LngLatLike]` pair and a flat `[number, number, number, number]`. `LyraMapBounds`
   * is a *readonly* tuple, so it is assignable to none of them, and the class instance is assignable
   * to no tuple; with neither direction related, even method bivariance cannot bridge it and
   * `MapLibreMap extends LyraMapInstance` silently becomes false. Restating maplibre's union here
   * would mean importing its types into the peer-neutral layer, which is the one thing this
   * interface exists to avoid. The component's own call site stays typed: it only ever passes
   * `safeMaxBounds`, which is `LyraMapBounds | null`.
   */
  setMaxBounds?(bounds?: unknown): unknown;
}

/** A pan-constraining box, `[[west, south], [east, north]]`, in the order maplibre-gl takes. */
export type LyraMapBounds = readonly [
  readonly [number, number],
  readonly [number, number],
];

/** Options of `getVisibleBounds()`. */
export interface LyraMapVisibleBoundsOptions {
  /** `false` reads the whole viewport instead of the box inside `cameraPadding`. Defaults to `true`. */
  readonly padded?: boolean | undefined;
}

/**
 * Screen pixels kept clear on each side of a fitted box. The sides are the viewport's physical
 * sides, because the map's projected space is physical in both text directions. An omitted side is
 * `0`.
 */
export interface LyraMapPadding {
  readonly top?: number | undefined;
  readonly right?: number | undefined;
  readonly bottom?: number | undefined;
  readonly left?: number | undefined;
}

/** Identifies the connection/style whose owned overlays reached readiness. */
export interface LyraMapReadinessDetail {
  /** Monotonically increasing for this element, including reconnects and style replacements. */
  readonly generation: number;
}

/** Options for `LyraMap.fitBounds()`. Every field is optional. */
export interface LyraMapFitBoundsOptions {
  /** Screen pixels kept clear around the box: one number for every side, or per side. A negative
   *  or non-finite side counts as `0`. Defaults to `0`. */
  readonly padding?: number | LyraMapPadding | undefined;
  /** Highest zoom the fit may reach, so a single point or a tight cluster does not zoom to the
   *  street. Clamped into the map's zoom limits (`minZoom`/`maxZoom`, `[0, 22]` by default); a
   *  non-finite value sets no ceiling beyond `maxZoom`. */
  readonly maxZoom?: number | undefined;
  /** Whether the camera animates to the box. Defaults to `true`. It never animates under
   *  `prefers-reduced-motion: reduce`, or when the fit was queued before the map existed. */
  readonly animate?: boolean | undefined;
}

/** What settled the camera that a `lr-map-view-change` reports: a user gesture (`'user'`: drag,
 *  wheel, touch, keyboard, box zoom or a standard peer navigation button), a `fitBounds()` or
 *  `fitToData()` call (`'fit'`), or a `flyTo()`, `easeTo()` or `jumpTo()` call (`'command'`). These
 *  are the only three: camera moves made directly through `map` are never reported. */
export type LyraMapViewChangeSource = 'user' | 'fit' | 'command';

/** Detail of `lr-map-view-change`. Frozen, and detached from the component's own state. */
export interface LyraMapViewChangeDetail {
  /** Settled `[longitude, latitude]`, longitude wrapped into `[-180, 180]`. Already written into
   *  `center`. */
  readonly center: readonly [number, number];
  /** Settled zoom. Already written into `zoom`. */
  readonly zoom: number;
  readonly source: LyraMapViewChangeSource;
  /** The visible geographic box, `[[west, south], [east, north]]`, inside `cameraPadding` (the
   *  area not covered by the padding). Longitudes are shifted so `west` lies in `[-180, 180]` and
   *  `east` may run past 180 across the antimeridian, so `fitBounds()` accepts the box back.
   *  Absent when the engine cannot report bounds. */
  readonly bounds?: LyraMapBounds;
}

/** Detail of `lr-map-move`. Frozen, and detached from the component's own state. */
export interface LyraMapMoveDetail {
  /** Current `[longitude, latitude]`, longitude wrapped into `[-180, 180]`. */
  readonly center: readonly [number, number];
  /** Current zoom. */
  readonly zoom: number;
  /** The visible box, as in `LyraMapViewChangeDetail.bounds`. Absent when the engine cannot
   *  report bounds. */
  readonly bounds?: LyraMapBounds;
}

/** A position in the map's container, `[x, y]` CSS pixels from its top-left corner. */
export type LyraMapPoint = readonly [number, number];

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
const FIT_EVENT_KEY = 'lyraMapFit';
/** The same for this component's own camera commands (`flyTo()`, `easeTo()`, `jumpTo()`). */
const COMMAND_EVENT_KEY = 'lyraMapCommand';
const SESSION_COMMAND_EVENT_KEY = 'lyraMapCameraSession';
interface MapCameraSessionOwner {
  readonly map: MapLibreMapCapability;
  readonly callbacks: MapCameraSessionCallbacks;
  readonly connection: number;
  readonly markers: WeakSet<object>;
  revision: number;
  released: boolean;
  interrupted: boolean;
  contextLost?: boolean;
  pendingAction?: object;
  active?: { readonly action: object; readonly marker: object; readonly animated: boolean; invoking: boolean; completionPending: boolean };
  stopping?: object;
  lease?: MapCameraSessionLease;
  stopMotion(): void;
  stopContext(): void;
}
function cameraSessionFailure(code: 'already-bound' | 'unavailable'): Error & { readonly code: string } {
  return Object.assign(new Error(code), { code });
}

const ZERO_CAMERA_PADDING: Readonly<Required<LyraMapPadding>> = Object.freeze({
  top: 0,
  right: 0,
  bottom: 0,
  left: 0,
});

/** The ceiling `fitToData()` applies unless told otherwise, so a single marker does not zoom to the
 *  street. */
const FIT_TO_DATA_MAX_ZOOM = 16;
/** The engine's own default zoom limits, used when neither `minZoom` nor `maxZoom` is usable. */
const DEFAULT_ZOOM_LIMITS: readonly [number, number] = Object.freeze([0, 22] as const);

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
function snapshotCenter(center: unknown): unknown {
  return Array.isArray(center) ? [center[0], center[1]] : center;
}

/** Compares two `center` values by coordinates rather than identity: a framework that rebuilds an
 *  equal array on every render is not assigning a new camera. */
function sameCenterValue(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b)) return Object.is(a[0], b[0]) && Object.is(a[1], b[1]);
  return Object.is(a, b);
}

/** A CSS `<alpha-value>` token (a number or a percentage) clamped into `[0, 1]`, as the engine's
 *  opacity paint properties require; anything unparseable keeps `fallback`. */
function opacityToken(raw: string | undefined, fallback: number): number {
  const text = raw?.trim() ?? '';
  const value = Number.parseFloat(text);
  return finiteRange(text.endsWith('%') ? value / 100 : value, fallback, 0, 1);
}

/** An array's own length without invoking a getter or trap; 0 for anything else. */
function ownListLength(value: unknown): number {
  return isRuntimeArray(value) ? readOwnArrayLength(value) ?? 0 : 0;
}

function isFiniteCoordinate(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** The two leading own elements of a caller array, read without iterators, getters or traps;
 *  `undefined` when either is missing. Later elements (a GeoJSON altitude) are ignored. */
function ownLeadingPair(value: unknown): readonly [unknown, unknown] | undefined {
  try {
    if (!isRuntimeArray(value)) return undefined;
    const first = getOwnDataDescriptor(value, '0'), second = getOwnDataDescriptor(value, '1');
    if (first === MISSING_OWN_DATA_DESCRIPTOR || first === UNSAFE_OWN_DATA_DESCRIPTOR ||
      second === MISSING_OWN_DATA_DESCRIPTOR || second === UNSAFE_OWN_DATA_DESCRIPTOR) return undefined;
    return [first.value, second.value];
  } catch { return undefined; }
}

/** Like `ownLeadingPair()`, but `undefined` for anything except a two-element array. */
function ownPair(value: unknown): readonly [unknown, unknown] | undefined {
  return ownListLength(value) === 2 ? ownLeadingPair(value) : undefined;
}

/** `[[west, south], [east, north]]` read descriptor-safely, or `undefined`. */
function ownBox(value: unknown): readonly [unknown, unknown, unknown, unknown] | undefined {
  const pair = ownPair(value);
  const southWest = pair && ownPair(pair[0]), northEast = pair && ownPair(pair[1]);
  return southWest && northEast ? [southWest[0], southWest[1], northEast[0], northEast[1]] : undefined;
}

/** A coordinate number: a number, or a numeric string as an attribute's JSON may carry; never a
 *  coerced `null`, boolean, symbol or object. */
function coordinateNumber(value: unknown): number {
  if (typeof value === 'number') return value;
  return typeof value === 'string' && value.trim() !== '' ? Number(value) : Number.NaN;
}

/**
 * Validates a `fitBounds()` box, or returns `undefined` when it is unusable. Rejects rather than
 * clamps, like `maxBounds`: a silently corrected box frames the wrong place with nothing to show
 * for it. A single point (`west === east`, `south === north`) is a valid zero-size box.
 *
 * A box crossing the antimeridian comes in MapLibre's two forms: wrapped, `west > east`, or with
 * `east` unwrapped past 180 (up to one full turn east of `west`), which is what the peer's own
 * `LngLatBounds#adjustAntiMeridian()` produces. Both reach the peer in the unwrapped form, which
 * every supported peer major fits the short way round.
 */
function normalizeFitBounds(bounds: unknown): LyraMapBounds | undefined {
  const box = ownBox(bounds);
  if (!box) return undefined;
  const [west, south, east, north] = box;
  if (
    !isFiniteCoordinate(west) ||
    !isFiniteCoordinate(south) ||
    !isFiniteCoordinate(east) ||
    !isFiniteCoordinate(north)
  ) return undefined;
  if (west < -180 || west > 180 || east < -180 || east > west + 360) return undefined;
  if (south < -90 || north > 90 || south > north) return undefined;
  return Object.freeze([
    Object.freeze([west, south] as const),
    Object.freeze([west > east ? east + 360 : east, north] as const),
  ] as const);
}

/** One pixel count for every side, or a per-side record; each side lands in `[0, ∞)`. */
function normalizeFitPadding(padding: unknown): Readonly<Required<LyraMapPadding>> {
  const side = (value: unknown): number =>
    finiteRange(typeof value === 'number' ? value : 0, 0, 0);
  if (typeof padding === 'number') {
    const all = side(padding);
    return Object.freeze({ top: all, right: all, bottom: all, left: all });
  }
  // Own data sides only: a getter or proxy trap is never invoked and simply reads as 0.
  return Object.freeze({
    top: side(mapOwnValue(padding, 'top')),
    right: side(mapOwnValue(padding, 'right')),
    bottom: side(mapOwnValue(padding, 'bottom')),
    left: side(mapOwnValue(padding, 'left')),
  });
}

/** MapLibre's own longitude wrap into `[-180, 180]`, leaving an in-range value bit-identical. */
function wrapLongitude(longitude: number): number {
  if (longitude >= -180 && longitude <= 180) return longitude;
  const wrapped = ((((longitude + 180) % 360) + 360) % 360) - 180;
  return wrapped === -180 ? 180 : wrapped;
}

/** A camera as `center`/`zoom` hold it: longitude wrapped into `[-180, 180]`. */
interface MapCamera {
  readonly center: readonly [number, number];
  readonly zoom: number;
}

/** The peer's current camera in `center`/`zoom` form, or `undefined` when it cannot be read. */
function readPeerCamera(map: MapLibreMapCapability): MapCamera | undefined {
  let longitude: number;
  let latitude: number;
  let zoom: number;
  try {
    ({ lng: longitude, lat: latitude } = map.getCenter());
    zoom = map.getZoom();
  } catch {
    return undefined;
  }
  if (!isFiniteCoordinate(longitude) || !isFiniteCoordinate(latitude) || !isFiniteCoordinate(zoom)) {
    return undefined;
  }
  return { center: [wrapLongitude(longitude), finiteRange(latitude, 0, -90, 90)], zoom };
}

/** Lit's server DOM intentionally gives custom elements no browser-owned document. */
function ownerWindow(host: Element): (Window & typeof globalThis) | null {
  return (host.ownerDocument as Document | undefined)?.defaultView ?? null;
}

const DEFAULT_FILL_OPACITY = 0.75;
const DEFAULT_HIDDEN_CATEGORY_OPACITY = 0.15;
const DRAWING_TOKENS = {
  'fill-opacity': '--lr-map-drawing-fill-opacity',
  'line-width': '--lr-map-drawing-stroke-width',
  'circle-radius': '--lr-map-drawing-vertex-radius',
  'line-dasharray': '--lr-map-drawing-preview-dash',
} as const;

const TONE_TOKEN: Record<NonNullable<LyraMapGeoJsonDataLayer['tone']>, string> = {
  accent: '--lr-color-brand',
  success: '--lr-color-success',
  warning: '--lr-color-warning',
  danger: '--lr-color-danger',
  neutral: '--lr-color-text-quiet',
};

/** Foreground pairing for each `tone`, used by the cluster count label so its text keeps its
 *  contrast against the cluster circle it sits on under any theme. `neutral` pairs with the loud
 *  neutral fill's foreground, which is also legible over `TONE_TOKEN`'s quieter neutral. */
const ON_TONE_TOKEN: Record<NonNullable<LyraMapGeoJsonDataLayer['tone']>, string> = {
  accent: '--lr-color-on-brand',
  success: '--lr-color-on-success',
  warning: '--lr-color-on-warning',
  danger: '--lr-color-on-danger',
  neutral: '--lr-color-on-neutral',
};

/**
 * Default heatmap ramp, as `[density, token]` pairs resolved at apply time.
 *
 * Cool-to-hot through the shared semantic tones rather than an invented palette, so a rethemed
 * application rethemes the density surface with everything else — and so the surface speaks the
 * same colour vocabulary as `tone` on the layer beside it.
 */
const HEATMAP_RAMP_TOKENS: readonly (readonly [number, string])[] = Object.freeze([
  [0.25, '--lr-color-brand'],
  [0.5, '--lr-color-success'],
  [0.75, '--lr-color-warning'],
  [1, '--lr-color-danger'],
]);

/**
 * Resolves a `LyraMapGeoJsonDataLayer.tone` to a real color via the matching
 * `--lr-color-*` token, read at apply time (not property-set time) so a
 * later retheme is picked up the next time `dataLayers` is (re)applied --
 * same rationale as `choroplethFillOpacity()` above.
 */
function dataLayerColor(host: Element, tone: LyraMapGeoJsonDataLayer['tone']): string {
  const token = TONE_TOKEN[tone ?? 'accent'];
  const raw = ownerWindow(host)?.getComputedStyle(host).getPropertyValue(token).trim() ?? '';
  return raw || DEFAULT_CANVAS_COLOR;
}

/** Basic CSS names accepted by MapLibre's parser; other named/system colors need the DOM probe. */
const BASIC_MAP_PAINT_COLOR_NAMES = new Set([
  'aqua', 'black', 'blue', 'fuchsia', 'gray', 'green', 'lime', 'maroon', 'navy',
  'olive', 'purple', 'red', 'silver', 'teal', 'white', 'yellow', 'transparent',
]);

/**
 * Resolve CSS colors into MapLibre's narrower paint vocabulary. Its parser accepts legacy hex and
 * numeric rgb() but not modern color()/oklch()/color-mix(), even when the browser computes them.
 * Preserve already-supported layer-paint strings, and only pay for the DOM probe when needed.
 */
/** Paint strings the engine cannot parse itself: theme tokens, `currentColor` and CSS Color 4/5
 *  functions. They resolve against the host, so they follow its theme. */
const THEME_PAINT_COLOR = /^\s*(?:var\(|currentcolor\s*$|(?:color-mix|color|oklch|oklab|lch|lab|hwb|light-dark)\()/iu;
/** Author token for the temporary drawing's color; the accent tone when unset. */
const DRAWING_COLOR_TOKEN = '--lr-map-drawing-color';
const EMPTY_STYLE_LAYERS: readonly LyraMapStyleLayer[] = Object.freeze([]);
const EMPTY_STYLE_SOURCES: readonly LyraMapStyleSource[] = Object.freeze([]);
/** Any theme-dependent color inside serialized overlay paint. */
const paintColorCache = new WeakMap<Element, Map<string, string | undefined>>();
function resolvedMapPaintColor(host: Element, color: string | undefined, preserveLegacy: boolean): string | undefined {
  let cache = paintColorCache.get(host);
  if (!cache) paintColorCache.set(host, cache = new Map());
  const key = `${preserveLegacy}:${color ?? ''}`;
  if (cache.has(key)) return cache.get(key);
  const result = resolveMapPaintColor(host, color, preserveLegacy);
  if (cache.size >= 512) cache.clear();
  cache.set(key, result);
  return result;
}
function resolveMapPaintColor(host: Element, color: string | undefined, preserveLegacy: boolean): string | undefined {
  const candidate = typeof color === 'string' ? color.trim() : '';
  if (!candidate) return undefined;
  if (preserveLegacy) {
    const reference = /^var\(\s*(--[\w-]+)\s*\)$/.exec(candidate);
    const plain = reference
      ? ownerWindow(host)?.getComputedStyle(host).getPropertyValue(reference[1]!).trim() ?? ''
      : candidate;
    const namedPeerColor = BASIC_MAP_PAINT_COLOR_NAMES.has(plain.toLowerCase());
    if (
      /^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(plain) ||
      ((/^rgba?\([\d\s.,/]+\)$/i.test(plain) || namedPeerColor) &&
        typeof CSS !== 'undefined' && CSS.supports('color', plain))
    ) return plain;
  }
  const resolved = resolveCanvasColor(host, candidate, '');
  if (!resolved) return undefined;
  if (/^rgba?\(/i.test(resolved)) return resolved;
  try {
    const rgba = readCanvasRgba(host.ownerDocument, resolved);
    return rgba && toRgbaString(rgba);
  } catch {
    return undefined;
  }
}

/** Resolve an author color, falling back to a concrete tone color on invalid paint. */
function resolvedLayerColor(
  host: Element,
  explicit: string | undefined,
  tone: LyraMapGeoJsonDataLayer['tone'],
): string {
  return resolvedMapPaintColor(host, explicit, true)
    ?? resolvedMapPaintColor(host, dataLayerColor(host, tone), true)
    ?? DEFAULT_CANVAS_COLOR;
}

/** Resolve a validated count color without replacing an invalid token with the circle's fill. */
function resolvedClusterCountColor(host: Element, color: string | undefined): string | undefined {
  return resolvedMapPaintColor(host, color, false);
}

/** Keep the cluster's optional ring separate from the layer paint used by single points. */
function resolvedClusterStrokeColor(
  host: Element,
  clusterStroke: string | undefined,
  layer: CanonicalMapDataLayer,
): string {
  return resolvedMapPaintColor(host, clusterStroke, true)
    ?? resolvedLayerColor(host, layer.strokeColor ?? layer.color, layer.tone);
}

/**
 * Warns once per (source, property) when the descriptor metadata for a feature property carries
 * an integer too large to be tiled. The component never walks the peer-facing GeoJSON value here.
 */
function warnOnUntileableProperties(
  projection: CanonicalGeoJsonProjection,
  sourceLabel: string,
): void {
  if (!DEV_DIAGNOSTICS || !litDevWarnings()) return;
  for (const feature of projection.diagnostics) {
    for (const [key, value] of feature.properties) {
      if (typeof value !== 'number' || !Number.isFinite(value)) continue;
      if (Math.abs(value) <= Number.MAX_SAFE_INTEGER) continue;
      const identity = feature.id ?? `index ${feature.index}`;
      if (DEV_DIAGNOSTICS) devWarnOnce(
        `lyra-map-untileable-property:${sourceLabel}:${key}`,
        `<lr-map>: feature ${String(identity)} in "${sourceLabel}" carries ${key}=${value}, which is `
          + 'too large to survive maplibre-gl\'s vector-tile encoding. Tiling happens in a worker, '
          + 'so the failure would reach you only as an opaque "Given varint doesn\'t fit into 10 '
          + 'bytes" error while the rest of the layer still paints. Carry a reduced figure in the '
          + 'feature and keep the exact value in your own data.'
      );
    }
  }
}

/**
 * Complete proposed visibility snapshot for one map legend category, mirroring
 * `LyraChartLegendVisibilityChangeDetail`'s shape so a host that already reconciles a chart legend
 * reconciles this one the same way. Frozen, and detached from the component's own state.
 */
export interface LyraMapLegendToggleDetail {
  /** The activated row's `value` category key, exactly as it was admitted. */
  readonly value: string;
  /** Proposed visibility of `value` after this toggle. */
  readonly visible: boolean;
  /** Complete canonical proposed hidden-category set, in the order it would be committed. */
  readonly hiddenCategories: readonly string[];
}

/**
 * Proposed disclosure state for the legend PANEL, which is a different thing from one category's
 * visibility -- hence its own detail type rather than a reuse of `LyraMapLegendToggleDetail`.
 * Frozen, and detached from the component's own state.
 */
export interface LyraMapLegendPanelToggleDetail {
  /** Proposed `legendOpen` after this activation. */
  readonly open: boolean;
}

/** The key `choroplethLegend` derives from the choropleth. */
interface DerivedChoroplethLegend {
  readonly rows: readonly LyraMapLegendEntry[];
  readonly gradient: readonly (readonly [number, string])[];
  readonly interpolation: LyraMapChoroplethInterpolation;
  readonly ticks: readonly LyraMapLegendGradientTick[];
}

const EMPTY_DERIVED_LEGEND: DerivedChoroplethLegend = Object.freeze({
  rows: Object.freeze([]) as readonly LyraMapLegendEntry[],
  gradient: Object.freeze([]) as readonly (readonly [number, string])[],
  interpolation: 'linear',
  ticks: EMPTY_LEGEND_GRADIENT_TICKS,
});

/** Neutral swatch for features without a value, the same token the layer paints with by default. */
const NO_DATA_SWATCH_COLOR = 'var(--lr-color-text-quiet)';
/** Bidi isolates: a numeric range keeps its authored order inside a right-to-left legend. */
const ISOLATE_START = '\u2066';
const ISOLATE_END = '\u2069';

function legendRow(color: string, label: string, pattern: LyraMapLegendPattern): LyraMapLegendEntry {
  return Object.freeze({ color, label, pattern });
}

function buildDerivedChoroplethLegend(
  choropleth: CanonicalMapChoropleth,
  format: (value: number) => string,
  noDataLabel: string,
): DerivedChoroplethLegend {
  const rows: LyraMapLegendEntry[] = [];
  let gradient: readonly (readonly [number, string])[] = Object.freeze([]);
  let ticks: readonly LyraMapLegendGradientTick[] = EMPTY_LEGEND_GRADIENT_TICKS;
  const stops = choropleth.stops;
  const band = (text: string): string => `${ISOLATE_START}${text}${ISOLATE_END}`;
  if (choropleth.interpolation === 'step') {
    const base = choropleth.stepBaseColor;
    if (base && stops.length > 0) rows.push(legendRow(base, band(`< ${format(stops[0]![0])}`), 'solid'));
    if (base || stops.length > 1) {
      stops.forEach(([lower, color], index) => {
        const upper = stops[index + 1];
        const text = upper === undefined
          ? `\u2265 ${format(lower)}`
          : !base && index === 0 ? `< ${format(upper[0])}` : `${format(lower)} \u2013 ${format(upper[0])}`;
        rows.push(legendRow(color, band(text), 'solid'));
      });
    }
  } else if (stops.length >= 2) {
    // The derived bar reaches an inline `background-image`, so its colors pass the same CSS color
    // admission an authored `legendGradient` does; fewer than two survivors draw no bar.
    gradient = normalizeMapLegendGradient(stops);
    ticks = normalizeMapLegendGradientTicks(gradient.slice(1, -1).map(([value]) => value));
  }
  if (choropleth.noData) {
    rows.push(legendRow(
      choropleth.noData.color ?? NO_DATA_SWATCH_COLOR,
      choropleth.noData.label ?? noDataLabel,
      'diagonal',
    ));
  }
  return Object.freeze({ rows: Object.freeze(rows), gradient, interpolation: choropleth.interpolation, ticks });
}

/** Detached hit data with a public logical source identity. Anonymous hits omit target. */
export interface LyraMapFeatureHit {
  readonly layerId: string;
  readonly origin: LyraMapFeatureOrigin;
  readonly source: string;
  readonly sourceLayer?: string;
  readonly id?: string | number;
  readonly properties: { readonly [key: string]: LyraMapFeatureValue };
  readonly target?: LyraMapResolvedFeatureStateTarget;
}
/** Where an interaction happened on screen: container pixels plus viewport client coordinates. */
export interface LyraMapInteractionPosition {
  /** `[x, y]` CSS pixels in the map's container, as `project()` reports. A keyboard activation
   *  reports the view centre. */
  readonly point: LyraMapPoint;
  /** Viewport x of `point`, ready for `lr-context-menu`'s `showAt({ x: clientX, y: clientY })`. */
  readonly clientX: number;
  /** Viewport y of `point`. */
  readonly clientY: number;
}
export interface LyraMapCoordinateCopyDetail {
  /** Copied `[lng, lat]`, longitude wrapped into `[-180, 180]`. */
  readonly lngLat: readonly [number, number];
  /** Copied text: `"lat, lng"` with six dot-separated decimals, independent of locale. */
  readonly text: string;
  readonly success: boolean;
}
export interface LyraMapInteractionDetail extends LyraMapInteractionPosition {
  readonly lngLat: readonly [number, number];
  readonly hit?: LyraMapFeatureHit;
  /** The hit as a detached, deeply frozen GeoJSON feature: `id`, `properties` (as in `hit`) and its
   *  geometry in `[longitude, latitude]`. Rendered geometry comes from the engine's tiles, so a
   *  large feature may be clipped to the tiles around the pointer; `geometry` is `null` past
   *  100,000 coordinate values. Present whenever `hit` is. */
  readonly feature?: LyraMapFeature;
}
/** A detached GeoJSON feature reported by hover, context-menu and pick events. */
export type LyraMapFeature = Readonly<Feature>;
/** Detail of `lr-map-pointer-move`. Frozen. */
export interface LyraMapPointerDetail {
  /** `[longitude, latitude]` under the pointer, longitude wrapped into `[-180, 180]`. */
  readonly lngLat: readonly [number, number];
  /** The pointer position in the map's container, `[x, y]` CSS pixels (see `project()`). */
  readonly point: LyraMapPoint;
}
/** The admitted feature underneath a hover or keyboard inspection point, if any. */
export interface LyraMapHoverReadoutDetail extends LyraMapPointerDetail {
  readonly hit?: LyraMapFeatureHit;
}

/** Formats a feature value or independently samples data at the geographic coordinate. */
export type LyraMapHoverReadoutFormatter = (detail: LyraMapHoverReadoutDetail) => string | null | undefined;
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
export interface LyraMapPickDetail extends LyraMapInteractionDetail {
  readonly trigger: 'pointer' | 'keyboard';
}
interface AppliedMapInteraction extends MapHitRule {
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
/**
 * Feature-state identity of a native source: its GeoJSON `data` object by reference when the
 * descriptor holds one (large data is never serialized), otherwise the serialized descriptor.
 * The second member is the rest of the descriptor and the source layers, compared as text.
 */
function sourceIdentity(source: Readonly<Record<string, unknown>>, layers: readonly string[]): [unknown, string] {
  const data = source['data'];
  if (typeof data !== 'object' || data === null) return [JSON.stringify(source), JSON.stringify(layers)];
  const { data: _data, ...rest } = source;
  return [data, JSON.stringify([rest, layers])];
}
function featureStatePeer(map: MapLibreMapCapability): map is MapLibreMapCapability & MapFeatureStatePeer {
  try {
    return ['setFeatureState', 'removeFeatureState'].every(key => {
      const descriptor = getInheritedPropertyDescriptor(map, key);
      return descriptor && Object.hasOwn(descriptor, 'value') && typeof descriptor.value === 'function';
    });
  } catch { return false; }
}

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
 * The underlying `maplibregl.Map` — and the WebGL context it opens — isn't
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
 *   does not change, the MapLibre paint is untouched, and nothing is announced, which is what lets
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
 * @cssprop [--lr-map-legend-inline-size=auto] - Preferred legend width, capped by the legend's maximum, which defaults to the available space.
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
  private geographicSceneValue?: LyraMapScene;
  private geographicSceneOwner?: ReturnType<typeof createMapSceneOwner>;
  private geographicSceneFacade?: MapSceneSessionFacade;
  private geographicSceneDocument?: Document;
  private unregisterGeographicScene?: () => void;
  private geographicSceneRender?: MapSceneRenderController;
  private geographicSceneRenderAttempt?: object;
  private geographicSceneRenderFailure?: number;
  private geographicScenePublished?: SceneOwnerView['status'];
  private sceneRepairFocus = false;
  @state() private scenePanelOpen = false;
  @state() private scenePage = 0;

  /** Geographic objects with an accessible text alternative. Connected assignments synchronously
   * admit an owned snapshot; invalid input preserves accepted objects. Undefined clears ownership.
   * Markers, paths and arcs are drawn on the map; models are not. `lr-map-scene-state` reports
   * `loading`, then `ready`, `partial` (for example code `altitude` when an elevated path or arc is
   * drawn as its ground track, or `model`) or `unavailable`.
   * The authored property remains caller-owned; mutate by assigning a new scene object. */
  @property({ attribute: false })
  get scene(): LyraMapScene | undefined { return this.geographicSceneValue; }
  set scene(value: LyraMapScene | undefined) {
    const previous = this.geographicSceneValue;
    if (Object.is(previous, value)) return;
    this.geographicSceneValue = value;
    this.requestUpdate('scene', previous);
    if (this.geographicSceneOwner) this.geographicSceneOwner.assign(value);
    else if (this.geographicSceneConnection) this.startGeographicScene();
  }

  private connectGeographicScene(): void {
    this.closeGeographicScene();
    const connection = Object.freeze({});
    this.geographicSceneDocument = this.ownerDocument;
    this.geographicSceneConnection = connection;
    this.unregisterGeographicScene = registerSceneAttachmentProvider(this, create => {
      if (!this.geographicSceneFacade) {
        const facade = create({ connection });
        this.geographicSceneFacade = facade;
        if (this.geographicSceneOwner && !facade.bindState(this.geographicSceneOwner.state)) {
          this.closeGeographicScene();
          return undefined;
        }
      }
      return this.geographicSceneFacade.attachment;
    }, objectId => {
      if (!this.geographicSceneOwner) this.startGeographicScene();
      return this.geographicSceneOwner && createGroundFollowScene(this.geographicSceneOwner.state, objectId);
    });
    if (this.geographicSceneValue !== undefined) this.startGeographicScene();
  }

  private geographicSceneConnection?: object;

  private startGeographicScene(): void {
    const document = this.ownerDocument, generation = this._connectGeneration;
    const owner = createMapSceneOwner({ element: this, connection: this.geographicSceneConnection!,
      isCurrentConnection: () => this.isConnected && this.ownerDocument === document &&
        this._connectGeneration === generation && this.geographicSceneOwner === owner,
      changed: () => this.geographicSceneChanged(owner),
    });
    this.geographicSceneOwner = owner;
    if (this.geographicSceneFacade && !this.geographicSceneFacade.bindState(owner.state)) { this.closeGeographicScene(); return; }
    if (this.geographicSceneValue !== undefined) owner.assign(this.geographicSceneValue);
  }

  private closeGeographicScene(): void {
    this.stopGeographicSceneRender();
    const owner = this.geographicSceneOwner, facade = this.geographicSceneFacade;
    const unregister = this.unregisterGeographicScene;
    this.geographicSceneOwner = undefined; this.geographicSceneFacade = undefined;
    this.geographicSceneConnection = undefined;
    this.geographicSceneDocument = undefined; this.unregisterGeographicScene = undefined;
    this.geographicScenePublished = undefined; this.sceneRepairFocus = false;
    this.scenePanelOpen = false; this.scenePage = 0;
    facade?.close(); unregister?.(); owner?.close();
  }

  private geographicSceneChanged(owner: ReturnType<typeof createMapSceneOwner>): void {
    if (!this.isConnected || this.geographicSceneOwner !== owner) return;
    const view = owner.captureView();
    this.syncGeographicSceneRender();
    if (this.geographicSceneOwner !== owner || owner.captureView() !== view) return;
    const focusedId = activeElementIn(this.shadowRoot)?.getAttribute('data-scene-id');
    this.scenePage = Math.min(this.scenePage, Math.max(0, Math.ceil(view.accepted.objects.length / 100) - 1));
    if (focusedId && !view.accepted.objects.slice(this.scenePage * 100, (this.scenePage + 1) * 100)
      .some(object => object.id === focusedId && object.interactive)) this.sceneRepairFocus = true;
    // A keyed task can survive reconnect; resolve both the current owner and its latest view.
    this.scheduleAfterUpdate(() => {
      const currentOwner = this.geographicSceneOwner;
      if (!this.isConnected || !currentOwner) return;
      const latest = currentOwner.captureView(), status = latest.status;
      if (!status || this.geographicScenePublished === status) return;
      this.geographicScenePublished = status;
      // Renderer progress changes the status text without a property assignment; this runs
      // after the update that observed it, never inside one.
      this.requestUpdate('sceneStatusRevision', null);
      this.emit('lr-map-scene-state', status);
      if (!this.isConnected || this.geographicSceneOwner !== currentOwner || currentOwner.captureView() !== latest) return;
      // Progress and success are visible state, not interruptions.
      if (!latest.active || status.state === 'loading' || status.state === 'ready') return;
      if (status.state === 'partial') this.announcements.announcePolite(this.sceneStatusMessage(status));
      else this.announcements.announceAssertive(this.sceneStatusMessage(status));
    }, 'map-geographic-scene-status');
  }

  private stopGeographicSceneRender(): void {
    const controller = this.geographicSceneRender, owner = this.geographicSceneOwner;
    this.geographicSceneRender = undefined; this.geographicSceneRenderAttempt = undefined;
    this.geographicSceneRenderFailure = undefined;
    owner?.setViewport(undefined);
    controller?.dispose();
  }

  /** Publishes renderer progress for the accepted revision; the owner ignores stale or rejected reports. */
  private syncGeographicSceneStatus(): void {
    const owner = this.geographicSceneOwner;
    if (!owner || !this.isConnected) return;
    const accepted = owner.captureAccepted();
    if (accepted.objects.length === 0) return;
    const counts = countSceneMembers(accepted.objects), controller = this.geographicSceneRender;
    let outcomes: { readonly markers: SceneDrawOutcome; readonly lines: SceneDrawOutcome };
    if (controller) outcomes = controller.captureOutcomes();
    else {
      // Models are never drawn, so a model-only scene settles without a renderer.
      const failed = this.failure !== undefined || this.geographicSceneRenderFailure === accepted.acceptedSceneRevision;
      const outcome: SceneDrawOutcome = counts.markers + counts.lines === 0 ? { state: 'none' } :
        failed ? { state: 'failed', code: 'engine' } : { state: 'pending' };
      outcomes = { markers: outcome, lines: outcome };
    }
    owner.reportRenderStatus(accepted.acceptedSceneRevision, summarizeSceneRender(counts, outcomes.markers, outcomes.lines));
  }

  private syncGeographicSceneRender(): void {
    this.syncGeographicSceneRenderer();
    this.syncGeographicSceneStatus();
  }

  private syncGeographicSceneRenderer(): void {
    const owner = this.geographicSceneOwner, map = this._map, container = this.containerEl;
    if (!owner || !map || !container || !this.isConnected ||
      !owner.captureAccepted().objects.some(row => row.kind === 'marker' || row.kind === 'path' || row.kind === 'arc')) {
      this.stopGeographicSceneRender(); return;
    }
    if (this.geographicSceneRender) { this.geographicSceneRender.sync(); return; }
    if (this.geographicSceneRenderAttempt || this.geographicSceneRenderFailure === owner.captureAccepted().acceptedSceneRevision) return;
    const attempt = Object.freeze({}), document = this.ownerDocument;
    this.geographicSceneRenderAttempt = attempt;
    const current = () => this.isConnected && this.ownerDocument === document && this._map === map &&
      this.containerEl === container && this.geographicSceneOwner === owner && this.geographicSceneRenderAttempt === attempt;
    const start = (runtime: NonNullable<typeof loadMapSceneRenderRuntime.loaded>): void => {
      if (!current()) return;
      let controller: MapSceneRenderController | undefined;
      try {
        controller = runtime.createMapSceneRenderController({ element: this, map, container, owner,
          accentToken: TONE_TOKEN.accent, loadBridge: loadMapSceneBridge, isCurrent: current,
          styleLoaded: () => this._styleLoaded, onStatusChange: () => { if (current()) this.syncGeographicSceneStatus(); } });
        if (!current()) { controller.dispose(); return; }
        this.geographicSceneRender = controller;
      } catch {
        controller?.dispose();
        if (current()) {
          this.geographicSceneRenderFailure = owner.captureAccepted().acceptedSceneRevision;
          this.geographicSceneRenderAttempt = undefined;
        }
      }
      if (this.geographicSceneOwner === owner) this.syncGeographicSceneStatus();
    };
    const runtime = loadMapSceneRenderRuntime.loaded;
    if (runtime) start(runtime);
    else void loadMapSceneRenderRuntime().then(start, () => {
      if (!current()) return;
      this.geographicSceneRenderFailure = owner.captureAccepted().acceptedSceneRevision;
      this.geographicSceneRenderAttempt = undefined;
      this.syncGeographicSceneStatus();
    });
  }

  private notifyCustomLayers(notify: (callbacks: MapCustomLayerCallbacks) => void): void {
    for (const callbacks of [...this.customLayerCallbacks]) {
      try { notify(callbacks); } catch { /* One custom layer cannot block another or the map lifecycle. */ }
    }
  }

  private acquireCustomLayer(callbacks: MapCustomLayerCallbacks): MapCustomLayerLease {
    const connection = this._connectGeneration;
    this.customLayerCallbacks.add(callbacks);
    const current = (): boolean => this.isConnected && connection === this._connectGeneration && this.customLayerCallbacks.has(callbacks);
    return {
      nativeMap: () => current() && this._styleLoaded ? this._map : undefined,
      reducedMotion: () => prefersReducedMotion(this),
      activate: (detail: MapCustomLayerActivation, event: object) => {
        if (!current() || this.mapInteractionBlocked() || this.customLayerActivations.has(event)) return;
        this.customLayerActivations.add(event);
        const activation: LyraMapSceneActivateDetail = Object.freeze({ id: detail.id, kind: 'custom', layerId: detail.layerId,
          source: 'pointer', ...(detail.position ? { position: detail.position } : {}) });
        this.emit('lr-map-scene-activate', activation);
      },
      release: () => { this.customLayerCallbacks.delete(callbacks); },
    };
  }

  private sceneStatusMessage(status: NonNullable<SceneOwnerView['status']>): string {
    if (status.state === 'empty') return this.localize('mapSceneEmpty');
    if (status.state === 'loading') return this.localize('loading');
    if (status.state === 'partial') return this.localize('mapScenePartial');
    if (status.code === 'limit') return this.localize('mapSceneLimit');
    if (status.code === 'invalid') return this.localize('mapSceneInvalid');
    return this.localize('mapSceneUnavailable');
  }

  private sceneInteractionAllowed(owner: ReturnType<typeof createMapSceneOwner>): boolean {
    return this.isConnected && this.geographicSceneOwner === owner && !this.mapInteractionBlocked();
  }

  private activateSceneObject(owner: ReturnType<typeof createMapSceneOwner>, revision: number,
    object: AdmittedSceneObject, event: MouseEvent): void {
    if (!this.sceneInteractionAllowed(owner) || !object.interactive) return;
    const accepted = owner.captureAccepted();
    if (accepted.acceptedSceneRevision !== revision || !accepted.objects.includes(object)) return;
    const detail: LyraMapSceneActivateDetail = Object.freeze({ id: object.id, kind: object.kind,
      source: event.detail === 0 ? 'keyboard' : 'pointer',
      ...((object.kind === 'marker' || object.kind === 'model') ? { position: object.position } : {}),
    });
    this.emit('lr-map-scene-activate', detail);
  }

  private renderGeographicScene(): TemplateResult | typeof nothing {
    const owner = this.geographicSceneOwner, view = owner?.captureView();
    if (!owner || !view?.active) return nothing;
    const { objects, acceptedSceneRevision } = view.accepted;
    const blocked = this.interactionBlocked;
    const pages = Math.max(1, Math.ceil(objects.length / 100)), page = Math.min(this.scenePage, pages - 1);
    const kindLabel = (kind: AdmittedSceneObject['kind']): string => {
      switch (kind) {
        case 'marker': return this.localize('mapSceneMarker');
        case 'path': return this.localize('mapScenePath');
        case 'arc': return this.localize('mapSceneArc');
        case 'model': return this.localize('mapSceneModel');
      }
    };
    return html`<section part="scene-panel" aria-label=${this.localize('mapScene')}>
      <button type="button" part="scene-toggle" aria-expanded=${String(this.scenePanelOpen)} aria-controls="scene-objects-list"
        ?disabled=${blocked}
        @click=${() => { if (this.sceneInteractionAllowed(owner)) this.scenePanelOpen = !this.scenePanelOpen; }}>${this.localize('mapScene')}</button>
      ${view.status && view.status.state !== 'ready' ? html`<div part="scene-status">${this.sceneStatusMessage(view.status)}</div>` : nothing}
      <div id="scene-objects-list" ?hidden=${!this.scenePanelOpen}>
        <ul part="scene-list">${repeat(objects.slice(page * 100, (page + 1) * 100), object => object.id, object => html`<li>
          ${object.interactive ? html`<button type="button" part="scene-item" data-scene-id=${object.id} ?disabled=${blocked}
            @click=${(event: MouseEvent) => this.activateSceneObject(owner, acceptedSceneRevision, object, event)}><span>${object.label}</span><span class="scene-kind">${kindLabel(object.kind)}</span></button>` :
            html`<div part="scene-item"><span>${object.label}</span><span class="scene-kind">${kindLabel(object.kind)}</span></div>`}
        </li>`)}</ul>
        ${pages > 1 ? html`<div part="scene-pagination">
          <button type="button" ?disabled=${blocked || page === 0} @click=${() => { if (this.sceneInteractionAllowed(owner)) this.scenePage = Math.max(0, page - 1); }}>${this.localize('mapScenePrevious')}</button>
          <span>${this.localize('mapScenePage', undefined, { page: this.formatLocaleNumber(page + 1), pages: this.formatLocaleNumber(pages) })}</span>
          <button type="button" ?disabled=${blocked || page + 1 === pages} @click=${() => { if (this.sceneInteractionAllowed(owner)) this.scenePage = Math.min(pages - 1, page + 1); }}>${this.localize('mapSceneNext')}</button>
        </div>` : nothing}
      </div>
    </section>`;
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
  private keyboardReadoutCanvas?: HTMLCanvasElement;
  private hoverReadoutDescribed = false;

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
      try { return (this._map?.getCanvas?.() as HTMLCanvasElement | undefined) ?? null; }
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
      this.selectBasemap();
      this.geographicSceneRender?.refreshPresentation();
      if (!this.syncPaintTheme()) return;
      const coordinated = this.refreshThemePaint();
      this.legendIsLine = this.legendDescribesLine();
      if (!coordinated) this.drawingController?.repaint();
    });
    new GlassScrollLayer(this, '[part="legend"]');
    // A scene page button disables itself on the first or last page; focus moves to the other.
    repairControlFocusOnUpdate(this);
  }

  private readonly projectionGuard = new VetoWriteGuard();
  private readonly terrainGuard = new VetoWriteGuard();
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
    markVetoGuardWrite(this.projectionGuard);
    const old = this._projection; this._projection = normalizeMapProjection(value);
    this.requestUpdate('projection', old);
  }

  private _terrain?: LyraMapTerrain | null;
  private terrainInvalid = false;
  /** Optional terrain override using an existing raster-dem source in mapStyle. Exaggeration
   * defaults to 1 and must be finite and nonnegative (there is no upper cap). Null disables
   * terrain; undefined restores the current style's terrain. The value is snapshotted on assignment.
   * Invalid configuration or unavailable capabilities show the localized map fallback; reconnect
   * or assign a valid mapStyle to retry. Sources remain caller-owned. Await whenIdle() after changes. */
  @property({ attribute: false, hasChanged: () => true })
  get terrain(): LyraMapTerrain | null | undefined { return this._terrain; }
  set terrain(value: LyraMapTerrain | null | undefined) {
    markVetoGuardWrite(this.terrainGuard);
    const old = this._terrain;
    try { this._terrain = admitMapTerrain(value); this.terrainInvalid = false; }
    catch { this._terrain = undefined; this.terrainInvalid = true; }
    this.requestUpdate('terrain', old);
  }

  private sceneConfiguration?: MapSceneConfigurationController;
  private sceneRequest = 0;
  private sceneControlsRequestPending = false;
  private syncSceneConfiguration(): void {
    const map = this._map;
    if (!map || !this._styleLoaded || this.failure) return;
    if (!this.sceneConfiguration && this.projection === undefined && this.terrain === undefined && !this.terrainInvalid) return;
    this.sceneConfiguration ??= new MapSceneConfigurationController({
      changed: () => { this.readiness.check(); this.flushMapLoad(); this.controlLifecycle?.refreshSceneControls(); },
      failed: () => { this.failInitialization('initialization-failed'); },
    });
    const generation = this._styleGeneration, connection = this._connectGeneration, style = this.activeMapStyle, request = this.sceneRequest;
    this.sceneConfiguration.sync(map, generation,
      () => this.isConnected && this._map === map && this._styleGeneration === generation &&
        this._connectGeneration === connection && this.activeMapStyle === style && this.sceneRequest === request,
      this.projection, this.terrainInvalid ? {} : this.terrain);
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
    return this._center;
  }
  set center(value: readonly [number, number]) {
    if (this.hasAssignedCenter && sameCenterValue(value, this.assignedCenter)) return;
    this.hasAssignedCenter = true;
    this.assignedCenter = snapshotCenter(value);
    this._center = value;
  }
  /** The last value the host assigned to `center`, copied, so a later equal assignment is a no-op
   *  however far the camera has since travelled. */
  private assignedCenter: unknown;
  private hasAssignedCenter = false;
  private _center: readonly [number, number] = Object.freeze([0, 0] as [number, number]);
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
  private canvasAllocationController?: MapCanvasAllocationController;
  private canvasAllocation?: MapCanvasAllocation;
  private canvasPaddingUsable = true;

  private syncCanvasAllocation(): void {
    if (!this.isConnected) return;
    if (!this.canvasAllocationController && this.canvasTarget === undefined) return;
    this.canvasAllocationController ??= new MapCanvasAllocationController({
      element: this,
      base: () => this.shadowRoot?.querySelector<HTMLElement>('[part="base"]') ?? undefined,
      target: () => this.canvasTarget,
      changed: allocation => {
        this.canvasAllocation = allocation;
        const map = this._map, generation = this._connectGeneration, document = this.ownerDocument;
        const current = (): boolean => this.isConnected && this._map === map &&
          this._connectGeneration === generation && this.ownerDocument === document;
        if (map && current()) {
          this.writeCamera(() => { try { map.resize(); } catch { /* A retiring engine cannot retain allocation work. */ } });
          if (!current()) return;
          this.applyCameraPadding();
          if (!current()) return;
          this.drawingController?.scheduleHandles();
          this.geographicSceneRender?.refreshAllocation();
          this.scheduleAnchorSync();
        }
      },
    });
    this.canvasAllocationController.refresh();
  }

  private releaseCanvasAllocation(): void {
    this.canvasAllocationController?.dispose(); this.canvasAllocationController = undefined;
    this.canvasAllocation = undefined; this.canvasPaddingUsable = true;
  }

  /** The padding currently applied to the engine. */
  private appliedPadding: Readonly<Required<LyraMapPadding>> = ZERO_CAMERA_PADDING;

  /** A camera command requested before the map existed; applied once, right after construction,
   *  unless `center` or `zoom` has meanwhile been given a different value. */
  private pendingCommand?: PendingMapCommand;
  /** Identifies this element's own camera commands when their `moveend` arrives from the peer. */
  private readonly commandToken = Object.freeze({});
  /** Set while the settled camera is being written into `center`/`zoom`: that write is the
   *  engine's own state, which the update it schedules does not push back. */
  private reflectingCamera = false;
  /** Invalidates a deferred limit clamp when a newer authored zoom or limit update wins. */
  private zoomLimitRevision = 0;
  /** Whether a `center`/`zoom` write is waiting for the update that pushes it to the peer. */
  private cameraUpdatePending = false;
  /** Camera work waiting for that update, so it applies after the assigned camera, not before. */
  private deferredCameraWork: Array<() => void> = [];
  /** Retires deferred camera work on a genuine disconnect. */
  private deferredCameraEpoch = 0;
  /** Counts authored (not reflected) `center`/`zoom` changes, so newer intent supersedes deferred work. */
  private authoredCameraRevision = 0;
  /** The animation frame a `lr-map-move` report is waiting for. */
  private readonly moveFrame = new OwnedFrame(this);

  /** A fit requested before the map existed; applied once, right after construction, unless
   *  `center` or `zoom` has meanwhile been given a different value. */
  private pendingFit?: PendingMapFit;
  /** Identifies this element's own fits when their `moveend` arrives from the peer. */
  private readonly fitToken = Object.freeze({});
  /** Whether a non-camera update is pending, so `syncMapSemantics()` has work to do. */
  private semanticsStale = true;
  private markerSemanticsStale = true;
  private geoJsonRefreshRequested = false;
  private refreshingGeoJson = false;
  /** The camera just read back from the peer into `center`/`zoom`. The update that write schedules
   *  consumes it, so that update does not push the same camera straight back. */
  private reflectedCamera?: { readonly center: readonly [number, number]; readonly zoom: number };
  /** Set between the peer's `boxzoomend` and the `moveend` of the animation that follows it. The
   *  peer animates a box zoom with no event data, so this is the only thing that marks that
   *  `moveend` as the user's. */
  private boxZoomSettling = false;
  /** Set while `updated()` moves the peer's camera itself (`center`/`zoom`, a `maxBounds` revert).
   *  Such a move can stop a fit that is still animating, which makes the peer settle that fit
   *  early; the settle must not be written back over the value being applied. */
  private writingCamera = false;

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
   * each corner is navigation, scale, geolocate, attribution, regardless of import completion order.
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

  /** The option the URL owner receives: `hash` itself, or the internal unnamed-form selector. */
  private get hashOption(): unknown {
    if (this.hashFormat !== 'unnamed' || !this.hashRequested()) return this.hash;
    // An empty string is never a valid field name, so a named key under `'unnamed'` is invalid.
    return this.hash === true ? MAP_HASH_UNNAMED : '';
  }
  private hashOwner?: MapHashOwner;
  private hashRuntimePending = false;
  private hashRuntimeFailed = false;
  private applyingHash = false;
  @state() private hashIssue?: 'mapHashConflict' | 'mapHashInvalid' | 'mapControlUnavailable';
  @state() private controlIssue?: 'mapControlUnavailable' | 'mapGeolocatePermissionDenied' |
    'mapGeolocatePositionUnavailable' | 'mapGeolocateTimeout' |
    'mapGeolocateError' | 'mapGeolocateOutOfBounds';

  @state() private sceneControlIssue = false;
  private pendingSceneControlIssue = false;
  private setSceneControlIssue(unavailable: boolean): void {
    if (this.pendingSceneControlIssue === unavailable) return;
    this.pendingSceneControlIssue = unavailable;
    if (this.mapUpdateActive) this.scheduleAfterUpdate(() => { this.sceneControlIssue = this.pendingSceneControlIssue; }, 'map-scene-control-feedback');
    else this.sceneControlIssue = unavailable;
  }

  private pendingHashIssue?: LyraMap['hashIssue'];
  private pendingControlIssue: LyraMap['controlIssue'];
  /** Requested controls whose lazy installation is still pending on the constructed map. */
  @state() private controlOutlines: readonly NormalizedMapControlOptions[] = [];
  private pendingControlOutlines: readonly NormalizedMapControlOptions[] = [];

  private setControlOutlines(outlines: readonly NormalizedMapControlOptions[]): void {
    if (outlines.length === 0 && this.pendingControlOutlines.length === 0) return;
    this.pendingControlOutlines = outlines;
    if (this.mapUpdateActive) this.scheduleAfterUpdate(() => { this.controlOutlines = this.pendingControlOutlines; }, 'map-control-outlines');
    else this.controlOutlines = outlines;
  }

  private configurationMessage(issue: NonNullable<LyraMap['controlIssue'] | LyraMap['hashIssue']>): string {
    switch (issue) {
      case 'mapHashConflict': return this.localize('mapHashConflict');
      case 'mapHashInvalid': return this.localize('mapHashInvalid');
      case 'mapControlUnavailable': return this.localize('mapControlUnavailable');
      case 'mapGeolocatePermissionDenied': return this.localize('mapGeolocatePermissionDenied');
      case 'mapGeolocatePositionUnavailable': return this.localize('mapGeolocatePositionUnavailable');
      case 'mapGeolocateTimeout': return this.localize('mapGeolocateTimeout');
      case 'mapGeolocateError': return this.localize('mapGeolocateError');
      case 'mapGeolocateOutOfBounds': return this.localize('mapGeolocateOutOfBounds');
    }
  }

  private setControlIssue(issue: LyraMap['controlIssue']): void {
    this.pendingControlIssue = issue;
    if (this.mapUpdateActive) this.scheduleAfterUpdate(() => { this.controlIssue = this.pendingControlIssue; }, 'map-control-feedback');
    else this.controlIssue = issue;
  }

  /** Whether `hash` asks for URL ownership; only these values need the ownership runtime. */
  private hashRequested(): boolean {
    return this.hash !== false && this.hash !== undefined && this.hash !== null;
  }

  /** The URL owner once its runtime has loaded; a requested hash starts loading it once. */
  private hashRuntime(): MapHashOwner | undefined {
    if (this.hashOwner || !this.hashRequested() || this.hashRuntimeFailed) return this.hashOwner;
    const runtime = loadMapHashRuntime.loaded;
    if (runtime) return this.hashOwner = new runtime.MapHashOwner();
    if (!this.hashRuntimePending) {
      this.hashRuntimePending = true;
      this.trackFeatureLoad(loadMapHashRuntime().then(() => undefined, () => { this.hashRuntimeFailed = true; }).then(() => {
        this.hashRuntimePending = false;
        if (!this.isConnected) return;
        this.syncHash(); this.applyHash(); this.tryConstructMap();
      }));
    }
    return undefined;
  }

  /** Optional runtimes still loading, together with the work their arrival resumes. */
  private featureLoads = 0;

  /** Readiness waits for an on-demand runtime and the continuation it resumes. */
  private trackFeatureLoad(work: Promise<void>): void {
    this.featureLoads += 1;
    this.readiness.invalidate();
    void work.finally(() => { this.featureLoads -= 1; this.readiness.check(); });
  }

  private syncHash(): void {
    if (!this.isConnected) return;
    const owner = this.hashRuntime();
    const status = owner ? owner.configure(this.ownerDocument.defaultView, this.hashOption, () => this.applyHash()) : undefined;
    const issue = status === 'conflict' ? 'mapHashConflict' : status === 'invalid' ? 'mapHashInvalid'
      : !owner && this.hashRuntimeFailed && this.hashRequested() ? 'mapControlUnavailable' : undefined;
    this.pendingHashIssue = issue;
    this.scheduleAfterUpdate(() => {
      const latest = this.pendingHashIssue;
      if (latest !== this.hashIssue) {
        this.hashIssue = latest;
        if (latest) this.announcements.announceAssertive(this.configurationMessage(latest));
      }
    }, 'map-hash-feedback');
  }

  private applyHash(): void {
    if (this.mapUpdateActive) {
      this.scheduleAfterUpdate(() => this.applyHash(), 'map-apply-hash');
      return;
    }
    const map = this._map, connection = this._connectGeneration, option = this.hashOption;
    const current = () => this.isConnected && this._map === map && this._connectGeneration === connection && this.hashOption === option;
    const owner = this.hashOwner;
    if (!owner) return;
    const result = owner.read();
    if (!map || !current() || this.applyingHash) return;
    if (result.status === 'none') { this.writeHash(map); return; }
    if (result.status !== 'camera') return;
    const camera = result.camera;
    try {
      const shown = readPeerCamera(map); if (!current()) return;
      const bearing = map.getBearing?.() ?? 0; if (!current()) return;
      const pitch = map.getPitch?.() ?? 0; if (!current()) return;
      if (shown && shown.zoom === camera.zoom && shown.center[0] === camera.center[0] &&
        shown.center[1] === camera.center[1] && bearing === camera.bearing && pitch === camera.pitch) return;
      this.applyingHash = true;
      try { this.applyCameraCommand(map, 'jumpTo', { ...camera, center: [...camera.center] }, false); }
      finally { this.applyingHash = false; }
    } catch { /* A partial peer cannot apply this URL camera. */ }
  }

  private writeHash(map: MapLibreMapCapability): void {
    const connection = this._connectGeneration, option = this.hashOption;
    const current = () => this.isConnected && this._map === map && this._connectGeneration === connection && this.hashOption === option;
    if (!current() || this.applyingHash) return;
    try {
      const camera = readPeerCamera(map); if (!camera || !current()) return;
      const bearing = map.getBearing?.() ?? 0; if (!current()) return;
      const pitch = map.getPitch?.() ?? 0; if (!current()) return;
      this.hashOwner?.write({ ...camera, bearing, pitch });
    } catch { /* Unavailable camera state cannot replace an existing URL field. */ }
  }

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
   * or a dense array of at most32 connected same-document Elements. An empty array adds none.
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
  private controlsAvoidance?: MapAnchorAvoidance;
  private syncControlsAvoidance(): void {
    if (!ownListLength(this.controlsAvoid) && !this.controlsAvoidance) return;
    this.controlsAvoidance ??= new MapAnchorAvoidance({ element: this, direction: () => this.effectiveDirection, changed: () => { this.applyControlsAvoid(); } });
    this.controlsAvoidance.observe(this.isConnected ? this.controlsAvoid : undefined);
    this.applyControlsAvoid();
  }
  private anchorAvoidance?: MapAnchorAvoidance;
  private mergedSafeArea?: { readonly authored: LyraMapAnchorSafeArea | undefined; readonly avoid: LyraMapAnchorSafeArea | undefined; readonly value: LyraMapAnchorSafeArea | undefined };
  /** `anchorSafeArea` with the observed `anchorAvoid` overlap folded in; stable while neither changes. */
  private effectiveAnchorSafeArea(): LyraMapAnchorSafeArea | undefined {
    const authored = this.anchorSafeArea, avoid = this.anchorAvoidance?.area, cached = this.mergedSafeArea;
    if (cached && cached.authored === authored && cached.avoid === avoid) return cached.value;
    const value = mergeSafeAreas(authored, avoid);
    this.mergedSafeArea = { authored, avoid, value };
    return value;
  }
  private syncAnchorAvoidance(): void {
    if (!ownListLength(this.anchorAvoid) && !ownListLength(this.anchorAvoidSides) && !this.anchorAvoidance) return;
    this.anchorAvoidance ??= new MapAnchorAvoidance({ element: this, direction: () => this.effectiveDirection, changed: () => { this.scheduleAnchorSync(); }, gap: () => Math.max(0, finiteNumber(this.anchorAvoidGap, 0)) });
    if (this.isConnected) this.anchorAvoidance.observe(this.anchorAvoid, this.anchorAvoidSides);
    else this.anchorAvoidance.observe(undefined);
  }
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
  private get initializationMode(): LyraMapInitialization {
    const mode = this.initialization;
    return mode === 'idle' || mode === 'eager' || mode === 'interaction' ? mode : 'visible';
  }
  /** Whether the base and mirrored host report `aria-busy="true"`: from connection until the map
   * is built or fails, except while construction waits on an open-ended trigger (off-screen
   * `visible`, `interaction` before input). Deferral is not loading, even while the peer prefetches. */
  private get constructionBusy(): boolean {
    if (this.constructionScheduler?.deferred === true && !this._map) return false;
    return this.loading || (!this._map && !this.failure && !this.awaitingActivation);
  }
  /** An `interaction` map waiting for its first input, with its activation button rendered. */
  private get awaitingActivation(): boolean {
    return this.initializationMode === 'interaction' && !this._map && !this.failure && !this.loading &&
      this.constructionScheduler?.constructed !== true;
  }

  private _mapStyle?: Readonly<LyraMapStyleSpecification> | string;
  private _mapStyleSource?: Readonly<LyraMapStyleSpecification> | string;
  private _mapStyleRevision = 0;
  private _mapStyleDark?: Readonly<LyraMapStyleSpecification> | string;
  private _mapStyleDarkSource?: Readonly<LyraMapStyleSpecification> | string;
  private _mapStyleDarkRevision = 0;
  @state() private activeMapStyle?: Readonly<LyraMapStyleSpecification> | string;

  private usesDarkBasemap(): boolean {
    const view = ownerWindow(this);
    const schemes = view?.getComputedStyle(this).colorScheme.split(/\s+/) ?? [];
    const light = schemes.includes('light'), dark = schemes.includes('dark');
    if (light !== dark) return dark;
    // Without the theme stylesheet the style API still publishes its resolved mode on the scope.
    for (let scope: Element | null = this; scope; scope = flattenedParentElement(scope)) {
      const mode = scope.getAttribute('data-lr-theme') ?? scope.getAttribute('data-lr-mode');
      if (mode === 'light' || mode === 'dark') return mode === 'dark';
      if (mode === 'system') break;
    }
    return !!view?.matchMedia?.('(prefers-color-scheme: dark)').matches;
  }

  private selectBasemap(): void {
    const selected = this._mapStyleDark !== undefined && this.isConnected && this.usesDarkBasemap()
      ? this._mapStyleDark : this._mapStyle;
    if (selected !== this.activeMapStyle) this.activeMapStyle = selected;
  }

  /** Required MapLibre style URL or peer-neutral style specification. No provider is contacted
   * unless a consumer assigns this property. Generated text accepts a nonempty glyph URL or
   * native font-faces with at most 64 families, 256 faces per family and 64 Unicode ranges per face. */
  @property({ attribute: false })
  get mapStyle(): Readonly<LyraMapStyleSpecification> | string | undefined { return this._mapStyle; }
  set mapStyle(value: Readonly<LyraMapStyleSpecification> | string | undefined) {
    if (value === this._mapStyleSource) return;
    const revision = ++this._mapStyleRevision;
    this._mapStyleSource = value;
    if (value === this._mapStyle) return;
    const previous = this._mapStyle;
    const snapshot = snapshotMapStyle(value, ownerWindow(this)) as Readonly<LyraMapStyleSpecification> | string | undefined;
    if (revision !== this._mapStyleRevision) return;
    this._mapStyle = snapshot;
    this.selectBasemap();
    this.requestUpdate('mapStyle', previous);
  }
  /** Optional dark-scheme basemap URL or style specification. Assign together with mapStyle,
   * the light-scheme fallback. Both engines restore overlays and generated layers on a swap.
   * The inherited CSS color-scheme selects the branch, with the system preference as fallback. */
  @property({ attribute: false })
  get mapStyleDark(): Readonly<LyraMapStyleSpecification> | string | undefined { return this._mapStyleDark; }
  set mapStyleDark(value: Readonly<LyraMapStyleSpecification> | string | undefined) {
    if (value === this._mapStyleDarkSource) return;
    const revision = ++this._mapStyleDarkRevision;
    this._mapStyleDarkSource = value;
    if (value === this._mapStyleDark) return;
    const previous = this._mapStyleDark;
    const snapshot = snapshotMapStyle(value, ownerWindow(this)) as Readonly<LyraMapStyleSpecification> | string | undefined;
    if (revision !== this._mapStyleDarkRevision) return;
    this._mapStyleDark = snapshot;
    this.selectBasemap();
    this.requestUpdate('mapStyleDark', previous);
  }
  private _legend = EMPTY_MAP_LEGEND;
  private _legendSource?: unknown;
  private _legendRevision = 0;
  private _legendProjection = EMPTY_MAP_LEGEND_PROJECTION;
  private _legendGrouped = false;
  /** Immutable, bounded entries rendered in the optional map legend. Omitted swatch patterns
   * default to 'solid'. Use distinct patterns for categories that need a non-color cue. */
  @property({ attribute: false })
  get legend(): readonly LyraMapLegendEntry[] {
    return this._legend;
  }
  set legend(value: readonly LyraMapLegendEntry[]) {
    if (value === this._legendSource) return;
    const revision = ++this._legendRevision;
    this._legendSource = value;
    if (value === this._legend) return;
    const previous = this._legend;
    const normalized = normalizeMapLegend(value);
    if (revision !== this._legendRevision) return;
    this._legend = normalized.entries;
    this._legendProjection = normalized.projection;
    this._legendGrouped = normalized.grouped;
    this.requestUpdate('legend', previous);
  }

  private _legendGradient: readonly (readonly [number, string])[] = Object.freeze([]);
  private _legendGradientSource?: unknown;
  private _legendGradientRevision = 0;
  private legendIsLine = false;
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
    if (value === this._legendGradientSource) return;
    const revision = ++this._legendGradientRevision;
    this._legendGradientSource = value;
    if (value === this._legendGradient) return;
    const previous = this._legendGradient;
    const normalized = normalizeMapLegendGradient(value);
    if (revision !== this._legendGradientRevision) return;
    this._legendGradient = normalized;
    this.requestUpdate('legendGradient', previous);
  }

  /** Dev-mode-only: catches a gradient key whose value/color stops disagree with the layer it
   * claims to describe. Warning preserves explicit override behavior while making drift visible. */
  private warnOnLegendChoroplethMismatch(): void {
    if (!DEV_DIAGNOSTICS || !litDevWarnings() || this.legendIsLine) return;
    const layer = this.canonicalChoropleth;
    const legend = this.legendGradient;
    if (!layer || legend.length === 0 || layer.stops.length === 0) {
      return;
    }
    const sameLength = legend.length === layer.stops.length;
    const sameStops =
      sameLength &&
      legend.every(([legendValue, legendColor], index) => {
        const layerStop = layer.stops[index];
        return (
          layerStop !== undefined &&
          layerStop[0] === legendValue &&
          resolvedLayerColor(this, layerStop[1], undefined) ===
            resolvedLayerColor(this, legendColor, undefined)
        );
      });
    if (sameStops) return;
    if (DEV_DIAGNOSTICS) devWarnOnce(
      'lyra-map-legend-choropleth-mismatch',
      `<${this.localName}>: legendGradient does not match choropleth.stops, so the visible key ` +
        'may misdescribe the map. Assign the same stops array to both, or derive both from one ' +
        'source.',
    );
  }

  private legendDescribesLine(): boolean {
    const stops = this.legendGradient;
    if (stops.length < 2) return false;
    return this.canonicalDataLayers.some((layer) => layer.kind === 'auto' && !layer.cluster && layer.line?.field &&
      !layer.line.colors.length && layer.line.stops.length === stops.length && layer.line.stops.every(([value, color], index) =>
        value === stops[index]![0] && resolvedLayerColor(this, color, layer.tone) ===
        resolvedLayerColor(this, stops[index]![1], layer.tone)));
  }
  /** Overrides the low endpoint's caption; defaults to the lowest stop value, locale-formatted. */
  @property({ attribute: 'legend-gradient-lo-label' }) legendGradientLoLabel: string | null = null;
  /** Overrides the high endpoint's caption; defaults to the highest stop value, locale-formatted. */
  @property({ attribute: 'legend-gradient-hi-label' }) legendGradientHiLabel: string | null = null;

  private _legendGradientTicks = EMPTY_LEGEND_GRADIENT_TICKS;
  private _legendGradientTicksSource?: unknown;
  private _legendGradientTicksRevision = 0;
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
    if (value === this._legendGradientTicksSource) return;
    const revision = ++this._legendGradientTicksRevision;
    this._legendGradientTicksSource = value;
    const previous = this._legendGradientTicks;
    const normalized = normalizeMapLegendGradientTicks(value);
    if (revision !== this._legendGradientTicksRevision) return;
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

  private derivedLegend: DerivedChoroplethLegend = EMPTY_DERIVED_LEGEND;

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
    markVetoGuardWrite(this.legendOpenGuard);
    const previous = this._legendOpen;
    this._legendOpen = value;
    this.requestUpdate('legendOpen', previous);
  }
  private _legendOpen = true;
  private readonly legendOpenGuard = new VetoWriteGuard();
  private readonly categoriesGuard = new VetoWriteGuard();

  /** True only when a collapsible panel is actually collapsed. `legendOpen` alone never hides
   *  anything, so an author who sets `legend-open="false"` without `legendCollapsible` -- and
   *  therefore renders no control to restore it -- still gets a readable key. */
  private get legendCollapsed(): boolean {
    return this.legendCollapsible && !this.legendOpen;
  }

  /**
   * Flips the whole panel's disclosure from the `legendCollapsible` button.
   *
   * The veto is the absence of a write, not a write that is undone afterwards: a listener that
   * owns the open state can assign its own `legendOpen` without this handler clobbering it.
   */
  private toggleLegendPanel(): void {
    if (!this.legendCollapsible || this.mapInteractionBlocked()) return;
    const open = !this.legendOpen;
    const connection = this._connectGeneration;
    requestThenCommit({
      guard: this.legendOpenGuard, requestDetail: { open },
      emitRequest: (detail, init: { cancelable: true }) => this.emit('lr-map-legend-panel-toggle-request', detail, init),
      commit: () => {
        if (this.isConnected && this._connectGeneration === connection && this.legendCollapsible && !this.mapInteractionBlocked()) this.legendOpen = open;
      },
    });
  }

  /** The panel disclosure, or nothing at all when the panel cannot collapse. The chevron is
   *  decorative: the button's own visible, localized text carries its name, and `aria-expanded`
   *  carries the state. */
  private renderLegendDisclosure(): TemplateResult | typeof nothing {
    if (!this.legendCollapsible) return nothing;
    return html`<button
      part="legend-disclosure"
      type="button"
      aria-expanded=${this.legendOpen ? 'true' : 'false'}
      aria-controls="map-legend-list"
      ?disabled=${this.interactionBlocked}
      @click=${(): void => this.toggleLegendPanel()}
    ><span part="legend-disclosure-icon" class="legend-disclosure-icon" aria-hidden="true"
      >${chevronIcon()}</span
      ><span>${this.localize('mapLegend')}</span></button>`;
  }

  private _hiddenCategories: readonly string[] = EMPTY_HIDDEN_CATEGORIES;
  private _hiddenCategoriesSource?: unknown;
  private _hiddenCategoriesRevision = 0;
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
    markVetoGuardWrite(this.categoriesGuard);
    if (value === this._hiddenCategoriesSource) return;
    const revision = ++this._hiddenCategoriesRevision;
    this._hiddenCategoriesSource = value;
    if (value === this._hiddenCategories) return;
    const previous = this._hiddenCategories;
    const normalized = normalizeMapHiddenCategories(value);
    if (revision !== this._hiddenCategoriesRevision) return;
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
    const element = this.markerElementById(id);
    if (!this.isConnected || !element?.isConnected) return false;
    element.focus({ preventScroll: true });
    return activeElementIn(this.shadowRoot) === element;
  }

  private markerElementById(id: unknown): HTMLElement | undefined {
    const normalized = typeof id === 'string' ? id.trim() : '';
    return normalized ? this._markerInstances.get(`id:${normalized}`)?.getElement?.() : undefined;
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

  private trackAllowsEqualTimestamps = false;
  private trackPoints: readonly LyraMapTrackPoint[] = Object.freeze([]);
  private readonly trackGroupKey = Symbol('playback');
  private trackPlayer?: ReturnType<typeof createTrackPlayback>;
  private trackRate = 1;
  private trackTime = 0;
  /** Re-renders the transport for a clock tick without the full invalidation of a bare update. */
  private trackHead?: [number, number];
  private trackIndex = 0;
  private trackPaint = projectTrackPlaybackPaint(undefined);

  /** Up to 16,384 timestamped WGS84 observations, in strictly increasing millisecond order.
   * Assignment snapshots the points, pauses playback and resets to the start. Invalid or empty tracks clear playback. */
  @property({ attribute: false })
  get playbackTrack(): readonly LyraMapTrackPoint[] { return this.trackPoints; }
  set playbackTrack(input: readonly LyraMapTrackPoint[]) {
    this.setPlaybackTrack(input);
  }

  /** Snapshots the observations and resets playback. Enable allowEqualTimestamps to retain tied
   * observations in input order. At a tied time, progress reports the last index in its group. */
  setPlaybackTrack(input: readonly LyraMapTrackPoint[], options?: LyraMapPlaybackTrackOptions): void {
    const allowEqualTimestamps = mapOwnValue(options, 'allowEqualTimestamps') === true;
    if (input === this.trackPoints && allowEqualTimestamps === this.trackAllowsEqualTimestamps) return;
    const previous = this.trackPoints;
    this.trackPoints = admitPlaybackTrack(input, allowEqualTimestamps);
    this.trackAllowsEqualTimestamps = allowEqualTimestamps;
    this.resetTrackPlayback();
    this.requestUpdate('playbackTrack', previous);
  }
  /** Playback rate multiplier, clamped to 0.0625–64. Nonfinite input restores normal speed. */
  @property({ attribute: 'playback-speed', converter: blankNumberConverter(1) })
  get playbackSpeed(): number { return this.trackRate; }
  set playbackSpeed(value: number) {
    const previous = this.trackRate;
    this.trackRate = finiteRange(value, 1, 1 / 16, 64);
    this.trackPlayer?.setRate(this.trackRate);
    this.requestUpdate('playbackSpeed', previous);
  }
  /** Trail and head paint. Assignment snapshots the styling without repositioning playback. */
  @property({ attribute: false })
  get playbackPaint(): LyraMapPlaybackPaint { return this.trackPaint; }
  set playbackPaint(value: LyraMapPlaybackPaint | undefined) {
    const previous = this.trackPaint;
    const paint = projectTrackPlaybackPaint(value);
    if (paint === previous) return;
    this.trackPaint = paint;
    this.paintTrack();
    this.requestUpdate('playbackPaint', previous);
  }
  /** Shows route playback controls below the canvas. A track with a positive duration enables them. */
  @property({ attribute: 'playback-controls', type: Boolean, reflect: true }) playbackControls = false;

  /** Whether the connected map's track clock is currently running. */
  get playbackPlaying(): boolean { return this.isConnected && (this.trackPlayer?.playing ?? false); }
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
  playTrack(): boolean { return this.isConnected && (this.trackPlayer?.play() ?? false); }
  /** Pause at the current track time. */
  pauseTrack(): void { this.trackPlayer?.pause(); }
  /** Seek to a timestamp in milliseconds, clamped to the track range. A playing track continues unless it reaches the end. */
  seekTrack(time: number): boolean {
    if (!this.isConnected || !this.trackPlayer || !Number.isFinite(time)) return false;
    this.trackPlayer.seek(time);
    return true;
  }
  private followTrackHead(): void {
    if (!this.playbackFollow || !this.trackHead || !this.isConnected) return;
    // Native camera events synchronously reflect center and zoom onto the host.
    if (this.mapUpdateActive) {
      this.scheduleAfterUpdate(() => this.followTrackHead(), 'map-playback-camera');
      return;
    }
    let zoom = this.playbackFollowZoom;
    if (!isFiniteCoordinate(zoom) && isFiniteCoordinate(this.playbackFollowMinZoom)) {
      const camera = this._map ? readPeerCamera(this._map) : undefined;
      if ((camera?.zoom ?? this.safeZoom) < this.playbackFollowMinZoom) zoom = this.playbackFollowMinZoom;
    }
    const options = { center: this.trackHead, zoom };
    const duration = finiteRange(this.playbackFollowDuration, 0, 0, 1_000);
    // The shared camera path turns ease requests into jumps under reduced motion.
    if (duration > 0) this.easeTo({ ...options, duration });
    else this.jumpTo(options);
  }
  private paintTrack(): void {
    if (!this.isConnected || !this.trackHead) return;
    const group = trackOverlay(this.trackPoints, this.trackIndex, this.trackHead, this.trackPaint);
    this.overlayGroups.set(this.trackGroupKey, { group, order: 0, sequence: -1 });
    this.overlayGroupsChanged();
  }

  private resetTrackPlayback(): void {
    this.trackPlayer?.dispose();
    this.trackPlayer = undefined;
    this.trackHead = undefined;
    this.trackTime = this.trackPoints[0]?.time ?? 0;
    if (!this.isConnected || !this.trackPoints.length) {
      if (this.overlayGroups.delete(this.trackGroupKey)) this.overlayGroupsChanged();
      return;
    }
    const points = this.trackPoints;
    this.trackPlayer = createTrackPlayback(points, this.trackRate, (detail, moved, tick, ended) => {
      if (!this.isConnected || this.trackPoints !== points) return;
      const reduced = prefersReducedMotion(this);
      if (!tick || moved || !reduced) {
        this.trackHead = trackPosition(points, detail, reduced);
        this.trackIndex = detail.index;
        this.paintTrack();
        this.followTrackHead();
      }
      if (!this.isConnected || this.trackPoints !== points) return;
      this.trackTime = detail.time;
      if (this.playbackControls) this.requestUpdate('trackUiRevision', null);
      this.emit('lr-map-playback-progress', detail);
      if (ended && this.isConnected && this.trackPoints === points) this.emit('lr-map-playback-ended', detail);
    }, this.ownerDocument.defaultView);
    this.trackPlayer.start();
  }
  private readonly overlayGroups = new Map<string | symbol, { readonly order: number; readonly sequence: number; readonly group: LyraMapOverlayGroup }>();
  private overlayGroupSequence = 0;
  private overlayGroupRevision = 0;
  private ownedInputCache?: { readonly key: readonly unknown[]; readonly value: { readonly overlays: LyraMapOverlays; readonly images: readonly LyraMapImage[]; readonly styleOverrides: readonly LyraMapStyleOverride[] } };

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
    if (typeof key !== 'string' || !key || !isPlainDataRecord(group)) return false;
    const requestedOrder = mapOwnValue(options, 'order');
    const order = typeof requestedOrder === 'number' && Number.isFinite(requestedOrder) ? requestedOrder : 0;
    const previous = this.overlayGroups.get(key);
    if (previous?.group === group && previous.order === order) return true;
    this.overlayGroups.set(key, { order, sequence: previous?.sequence ?? this.overlayGroupSequence++, group });
    this.overlayGroupsChanged();
    return true;
  }

  /** Removes a keyed contribution and only its sources, layers, images and overrides. Returns
   *  whether the key was present. */
  removeOverlayGroup(key: string): boolean {
    if (!this.overlayGroups.delete(key)) return false;
    this.overlayGroupsChanged();
    return true;
  }

  private sameOwnedOverlayInput(overlays: unknown, images: unknown, styleOverrides: unknown): boolean {
    const current = this.ownedOverlayInput();
    return current.overlays === overlays && current.images === images && current.styleOverrides === styleOverrides;
  }

  private ownedFeatureInputRequested(): boolean {
    const { overlays, images, styleOverrides } = this.ownedOverlayInput();
    return ownedFeaturesRequested(overlays, images, styleOverrides);
  }

  private overlayGroupsChanged(): void {
    this.overlayGroupRevision += 1;
    this.requestUpdate('overlays', OVERLAY_GROUP_CHANGE);
  }

  /** `overlays`, `images` and `styleOverrides` with every group merged in; the properties
   *  themselves while no group is set. Stable until any of them changes. */
  private ownedOverlayInput(): { readonly overlays: LyraMapOverlays; readonly images: readonly LyraMapImage[]; readonly styleOverrides: readonly LyraMapStyleOverride[] } {
    const { overlays, images, styleOverrides } = this;
    if (!this.overlayGroups.size) return { overlays, images, styleOverrides };
    const key = [overlays, images, styleOverrides, this.overlayGroupRevision];
    const cached = this.ownedInputCache;
    if (cached && cached.key.every((value, index) => value === key[index])) return cached.value;
    const groups = [...this.overlayGroups.values()].sort((a, b) => a.order - b.order || a.sequence - b.sequence).map(entry => entry.group);
    const value = mergeOwnedOverlayGroups(overlays, images, styleOverrides, groups);
    this.ownedInputCache = { key, value };
    return value;
  }

  private _canonicalChoroplethSource: unknown = UNPROJECTED_MAP_VALUE;
  private _canonicalChoropleth: CanonicalMapChoropleth | undefined;
  private _canonicalDataLayersSource: unknown = UNPROJECTED_MAP_VALUE;
  private _canonicalDataLayersBase = '';
  private _canonicalDataLayersOrigin = '';
  private _canonicalExternalLayers: readonly CanonicalMapExternalLayer[] = [];
  private invalidDataLayerModel = false;
  @state() private dataLayerIssue = false;
  private pendingDataLayerIssue = false;
  /** A basemap replacement the engine reported an error for while it loaded. The previous
   * engine, camera and caller-owned state stay live; the next loaded style clears it. */
  @state() private styleIssue = false;

  private setStyleIssue(issue: boolean): void {
    if (issue === this.styleIssue) return;
    this.styleIssue = issue;
    if (issue && this.isConnected) this.announcements.announceAssertive(this.localize('mapInitializationFailed'));
  }

  private setDataLayerIssue(issue: boolean): void {
    this.pendingDataLayerIssue = issue;
    this.scheduleAfterUpdate(() => {
      const next = this.pendingDataLayerIssue;
      if (next === this.dataLayerIssue) return;
      this.dataLayerIssue = next;
      if (next && this.isConnected) this.announcements.announceAssertive(this.localize('mapInitializationFailed'));
    }, 'map-data-layer-feedback');
  }
  /** The pending projection-runtime import for `dataLayers`/`choropleth`, until it settles. */
  private dataLayerRuntimeLoad?: Promise<void>;
  private dataLayerRuntimeFailed = false;

  /** Starts the projection runtime once; its arrival re-applies both inputs as a fresh assignment. */
  private requestDataLayerRuntime(): void {
    if (this.dataLayerRuntimeLoad || this.dataLayerRuntimeFailed) return;
    const load = this.dataLayerRuntimeLoad = loadMapDataLayerRuntime().then(() => undefined, () => {
      this.dataLayerRuntimeFailed = true;
      this.setDataLayerIssue(true);
    }).then(() => {
      if (this.dataLayerRuntimeLoad === load) this.dataLayerRuntimeLoad = undefined;
      if (dataLayersRequested(this.dataLayers)) this.requestUpdate('dataLayers', EMPTY_CANONICAL_MAP_DATA_LAYERS);
      if (isSafeNonArrayObject(this.choropleth)) this.requestUpdate('choropleth', null);
      if (this.isConnected) this.tryConstructMap();
    });
    this.trackFeatureLoad(load);
  }

  /** Whether a requested `dataLayers` or `choropleth` cannot be shown because its runtime failed to load. */
  private dataLayerRuntimeUnavailable(): boolean {
    return this.dataLayerRuntimeFailed && !loadMapDataLayerRuntime.loaded &&
      (dataLayersRequested(this.dataLayers) || isSafeNonArrayObject(this.choropleth));
  }

  /** Projects both inputs, which starts their runtime when needed; true while it is still loading. */
  private dataLayerRuntimePending(): boolean {
    void this.canonicalDataLayers; void this.canonicalChoropleth;
    return this.dataLayerRuntimeLoad !== undefined;
  }

  /** Settles after the projection runtime and the update its arrival schedules. */
  protected override async getUpdateComplete(): Promise<boolean> {
    let complete = await super.getUpdateComplete();
    while (this.dataLayerRuntimeLoad) {
      await this.dataLayerRuntimeLoad;
      complete = await super.getUpdateComplete();
    }
    return complete;
  }

  private committedDataLayers: readonly CanonicalMapDataLayer[] = EMPTY_CANONICAL_MAP_DATA_LAYERS;
  private committedExternalLayers: readonly CanonicalMapExternalLayer[] = [];
  private groupOrderActive = false;
  private basemapOrder?: MapBasemapOrder;
  private readonly plannedDataLayerIds = new Map<string, string>();
  private _canonicalDataLayers: readonly CanonicalMapDataLayer[] = EMPTY_CANONICAL_MAP_DATA_LAYERS;
  private _canonicalMarkersSource: unknown = UNPROJECTED_MAP_VALUE;
  private _canonicalMarkers: readonly CanonicalMapMarker[] = EMPTY_CANONICAL_MAP_MARKERS;

  /** A property assignment gets one descriptor projection; every subsequent map path uses it. */
  private get canonicalChoropleth(): CanonicalMapChoropleth | undefined {
    const source = this.choropleth;
    if (Object.is(source, this._canonicalChoroplethSource)) return this._canonicalChoropleth;
    const runtime = loadMapDataLayerRuntime.loaded;
    if (!runtime && isSafeNonArrayObject(source)) { this.requestDataLayerRuntime(); return undefined; }
    this._canonicalChoroplethSource = source;
    this._canonicalChoropleth = runtime?.projectMapChoropleth(source);
    return this._canonicalChoropleth;
  }

  private get canonicalDataLayers(): readonly CanonicalMapDataLayer[] {
    const source = this.dataLayers;
    // Server rendering has no owner document; relative URLs then resolve against no base, and the
    // hydrated client re-projects once its document supplies one.
    const document = this.ownerDocument as Document | null | undefined;
    const base = document?.baseURI ?? '', origin = document?.defaultView?.origin ?? 'null';
    if (Object.is(source, this._canonicalDataLayersSource) && base === this._canonicalDataLayersBase && origin === this._canonicalDataLayersOrigin) return this._canonicalDataLayers;
    const runtime = loadMapDataLayerRuntime.loaded;
    // Until the projection runtime arrives the map shows no rows; its arrival re-runs this update.
    if (!runtime && dataLayersRequested(source)) { this.requestDataLayerRuntime(); return EMPTY_CANONICAL_MAP_DATA_LAYERS; }
    this._canonicalDataLayersSource = source;
    this._canonicalDataLayersBase = base; this._canonicalDataLayersOrigin = origin;
    const model = runtime?.projectMapDataLayers(source, base, origin) ?? { ok: true, geojson: EMPTY_CANONICAL_MAP_DATA_LAYERS, external: [] };
    this.invalidDataLayerModel = !model.ok;
    if (model.ok) {
      this._canonicalDataLayers = model.geojson;
      this._canonicalExternalLayers = model.external;
    }
    return this._canonicalDataLayers;
  }

  private get canonicalMarkers(): readonly CanonicalMapMarker[] {
    const source = this.markers;
    if (Object.is(source, this._canonicalMarkersSource)) return this._canonicalMarkers;
    this._canonicalMarkersSource = source;
    this._canonicalMarkers = projectMapMarkers(source);
    return this._canonicalMarkers;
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

  // Scheduler admission is connection-owned and does not construct while detached.
  private visible = false;
  private constructionScheduler?: MapConstructionScheduler;
  private constructionMode: LyraMapInitialization = 'visible';
  private constructionDelay?: number;

  @query('[part="container"]') private containerEl?: HTMLElement;
  @query('[part="anchor"]') private anchorEl?: HTMLElement;
  @query('.anchor-boundary') private anchorBoundaryEl?: HTMLElement;
  private _map?: MapLibreMapCapability;
  // Tracks whether the style has fired its initial 'load' (i.e. addSource/
  // addLayer/setPaintProperty are now safe to call), rather than re-querying
  // `this._map.isStyleLoaded()`: that also reflects in-flight *tile* loading
  // for every source, so it flips back to `false` as soon as the choropleth's
  // own GeoJSON source is added — which would wrongly block subsequent
  // choropleth updates from ever re-running.
  private _styleLoaded = false;
  // Tracks the currently-applied choropleth's sourceId/fillLayerId so a
  // clear (`choropleth = undefined`) or a sourceId change can remove the
  // previous layer/source instead of leaking it. A declarative light-DOM-
  // children model (where removing a child removes its layer) would avoid
  // this class of bug entirely, but that would be a larger redesign.
  private _appliedChoroplethSourceId?: string;
  private _appliedFillLayerId?: string;
  private noDataOutlineId?: string;
  private noDataOutlineField?: string;
  // Maps the declarative public source id to the component-owned MapLibre id used for it. The
  // generated ids prevent a base style from being updated or removed merely because it happens to
  // use the same id as one of this component's data layers.
  private _appliedDataLayerIds = new Map<string, string>();
  /**
   * The rendering shape (`'auto'`, a cluster signature, `'heatmap'`) each applied data layer was
   * built with, keyed identically to `_appliedDataLayerIds`.
   *
   * MapLibre bakes `cluster`/`clusterRadius`/`clusterMaxZoom` into a GeoJSON source at `addSource()`
   * time and exposes no setter for them, and a kind change swaps the layer set entirely. Neither
   * can be updated in place, so a shape that no longer matches forces a full teardown and rebuild
   * of that one entry instead of a silently stale source.
   */
  private _appliedDataLayerShapes = new Map<string, string>();
  /** Last GeoJSON applied per resolved source id, so an update can be diffed against it rather
   *  than replacing the whole source. Holds a reference, not a copy -- it is only ever compared. */
  private _appliedGeoJson = new Map<string, CanonicalGeoJsonProjection>();
  private readonly sourceDataRevisions = new WeakMap<MapLibreGeoJsonSource, number>();
  private _nextDataLayerId = 0;
  private nextPointIconId = 0;
  private appliedPointPaint = new Set<string>();
  /** Layer ids whose paint currently carries a muting opacity, so the first paint after the last
   *  category is un-hidden can restore it -- and a layer that was never muted keeps its paint
   *  object free of the key entirely. Keyed by layer id, not source id, because one source's
   *  circle and point-icon layers mute independently on different fields. */
  private appliedPointMuting = new Set<string>();
  private pointImages?: import('./map-point-images.js').MapPointImages;
  private appliedPointIcons = new Map<string, {
    signature: string;
    color: string;
    icons: readonly { id: string; icon: CanonicalPointIcon }[];
  }>();
  // Cached once connectedCallback's loadMaplibre().then() resolves, and always
  // set before `_map` itself is (see that closure) -- so any code path gated
  // on `this._map` being truthy can rely on this being set too, without
  // re-awaiting the (already-settled) loadMaplibre() promise.
  private cameraSessionConfigurationRevision = 0;
  private cameraSessionConfigurationApplied = 0;
  private cameraSessionConfigurationApplying = 0;
  private cameraSession?: MapCameraSessionOwner;
  private unregisterCameraSession?: () => void;
  private unregisterCustomLayers?: () => void;
  /** Custom layers added through `addMapCustomLayer()`, in insertion order. */
  private readonly customLayerCallbacks = new Set<MapCustomLayerCallbacks>();
  private readonly customLayerActivations = new WeakSet<object>();
  private _maplibreModule?: MaplibreModule;
  /** True only after WebGL2 has been proved in the current owner-document realm. */
  private _webglReady = false;
  private _markerInstances = new Map<string, MapLibreMarkerCapability>();
  private _markerLabels = new Map<string, string | undefined>();
  private _markerPopupIds = new Map<string, string>();
  private readonly markerActivationDetails = new WeakMap<
    HTMLElement,
    Omit<LyraMapMarkerActivationDetail, 'source'>
  >();
  /** The marker owning each activation element whose popup toggle this component gates. */
  private readonly markerByElement = new WeakMap<HTMLElement, MapLibreMarkerCapability>();
  /** One activation's outcome, consumed by the popup toggle that follows it in the same input. */
  private readonly markerToggleDecisions = new WeakMap<HTMLElement, MarkerToggleDecision>();
  private _configuredPopups = new WeakSet<object>();
  private _nextPopupId = 0;
  private peerChromeObserver?: MutationObserver;
  private observedPeerContainer?: HTMLElement;
  private mapResizeObserver?: ResizeObserver;
  private observedMapContainer?: HTMLElement;
  /** The canonical marker each live instance last rendered, keyed like `_markerInstances`. */
  private _markerSources = new Map<string, CanonicalMapMarker>();
  // Bumped on every connectedCallback and captured by value in its
  // loadMaplibre().then() closure below. A disconnect immediately followed
  // by a reconnect (fast remounts, route/tab switches, etc.) before that
  // cached promise settles would otherwise let *every* connect attempt's
  // closure construct its own maplibregl.Map against the same container —
  // only the last one written to `this._map` survives, and the earlier
  // ones leak their WebGL context/canvas/event listeners forever. Each
  // closure compares its captured generation against the current value
  // before doing anything observable, and bails if a newer
  // connectedCallback has since superseded it.
  private _connectGeneration = 0;
  private _styleGeneration = 0;
  private readonly readiness = new MapReadiness();
  private readonly controlsReadiness = new MapControlsReadiness();
  /** Native resource owners, created once their runtime has loaded for requested resources. */
  private ownedFeatures?: MapOwnedFeatures;
  private externalFeatures?: MapOwnedFeatures;
  private externalFeatureWorkStarted = false;
  private externalIdStyle = -1;
  private externalIdCounter = 0;
  private readonly externalSourceIds = new Map<string, string>();
  private readonly appliedGeoLabels = new Map<string, string>();
  private readonly peerEvents = new MapEngineEvents();
  private optionalFeatureWorkStarted = false;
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
  private coordinateWriting = false;

  /** Pick coordinates by clicking the map or using the localized center-pick button. */
  @property({ type: Boolean, attribute: 'pick-mode' })
  get pickMode(): boolean { return this._pickMode; }
  set pickMode(value: boolean) {
    markVetoGuardWrite(this.pickGuard);
    const previous = this._pickMode;
    this._pickMode = value;
    this.requestUpdate('pickMode', previous);
  }
  private _pickMode = false;
  private readonly pickGuard = new VetoWriteGuard();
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
  /** Bumped whenever a rendered value owned by the drawing controller changes. */
  /** Coalesced polite progress for the drawing controls: the vertex count and the measured total
   *  are separate messages, so each keeps its own throttle window while a vertex is dragged. */
  private readonly drawingProgressAnnouncers = [0, 1].map(() => new Announcer({
    onFlush: (text) => { this.announcements.announcePolite(text); },
  }));
  /** Last observed vertex count and vertex signature; `undefined` while no drawing controls render.
   *  State, not text, so a strings or locale change alone never re-announces. */
  private drawingProgressState: [string | undefined, string | undefined] = [undefined, undefined];
  /** Sessions, editing and temporary resources, once the drawing runtime has loaded. */
  private drawingController?: MapDrawingController;
  /** `loading` while the drawing runtime imports; `failed` until drawing is requested again. */
  private drawingLoad?: 'loading' | 'failed';
  private suppressDrawingClick = false;
  private drawingResetting = false;
  /** Advances when a drawing or armed mode ends; an image export in progress is tied to it. */
  private drawingEpoch = 0;
  private get drawingPending(): boolean { return this.drawingController?.pending === true; }
  private get drawingWork(): Promise<void> { return this.drawingController?.work ?? NO_DRAWING_WORK; }
  @state() private featureStateIssue = false;
  @state() private interactionBlocked = false;
  /** Hit-target routing over the accepted routes, so every hit can name its target. */
  private readonly stateRouter = new MapFeatureStateRouter();
  /** Desired feature state, created by the first write once its runtime has loaded. */
  private featureStates?: MapFeatureStateRoutes;
  /** `loading` while the state runtime imports; `failed` until a new style or connection. */
  private featureStateLoad?: 'loading' | 'failed';
  private stateRequested = false;
  private stateRoutingAvailable = true;
  private stateRoutes: readonly MapFeatureStateRoute[] = [];
  private readonly sourceIdentities = new Map<string, { readonly data: unknown; readonly shape: string; readonly token: object }>();
  private interactions: readonly AppliedMapInteraction[] = [];
  /** Per-layer lookups derived from the current `interactions` and committed data layers, rebuilt
   *  only when one of those arrays is replaced, so a pointer move does no linear scans. */
  private interactionLookupCache?: MapInteractionLookup;
  private interactionGeneration = 0;
  private interactionQuery = 0;
  private queryingMap = false;
  private hovered?: { readonly key: string; readonly detail: LyraMapInteractionDetail };
  private readonly mapCursor = new MapCursorOwner();
  private pointerCleanup?: () => void;
  private interactionObserver?: OwnedMutationObserver;

  private featureWork: Promise<void> = Promise.resolve();
  private finishFeatureWork?: () => void;
  private featureGeneration = 0;
  private featureAbort?: AbortController;
  private preparingFeatures = false;
  private retainedOverlayInteractions = false;
  private committedInteractionInputs?: readonly unknown[];
  private preparedFeatureSignature?: string;
  private pendingMapLoad = false;
  private mapLoadEmitted = false;
  private rebuildGeneratedLayers = false;

  /** The underlying runtime `maplibregl.Map`, declared through Lyra's peer-neutral common-method
   * subset so consumers do not acquire a mandatory `maplibre-gl` type dependency. Consumers that
   * install the optional peer may explicitly narrow this value to its full `Map` type. */
  get map(): LyraMapInstance | undefined {
    return this._map as unknown as LyraMapInstance | undefined;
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
    return this.readiness.whenStyleReady();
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
    return this.controlsReadiness.whenReady();
  }

  /**
   * Resolves when the current style, camera, sources and component preparation are idle. Each
   * call checks current work; the first idle is not reused after a later update. Rejects with
   * AbortError on disconnect/style replacement and MapReadinessError on a current peer or
   * preparation failure. Peers without a loaded() probe require a subsequent idle event.
   */
  whenIdle(): Promise<void> {
    return this.readiness.whenIdle();
  }

  /**
   * Reads a page of original GeoJSON point features from an applied clustered `dataLayers` source.
   * Pass the logical `sourceId` and numeric `feature.properties.cluster_id` from a cluster
   * `lr-map-click`. The limit defaults to 100 and the zero-based offset defaults to 0.
   * Features are detached from the engine and returned in its cluster order. Resolves to an
   * empty array for an invalid page, missing cluster or source, unavailable lookup or stale
   * result. Cluster IDs are valid only for the current source data.
   */
  async getClusterLeaves(
    sourceId: string,
    clusterId: number,
    options: { readonly limit?: number | undefined; readonly offset?: number | undefined } = {},
  ): Promise<Feature[]> {
    const map = this._map;
    if (!map || !this._styleLoaded || !this.isConnected || typeof sourceId !== 'string' ||
      !Number.isSafeInteger(clusterId) || clusterId < 0) return [];
    try {
      const { limit = 100, offset = 0 } = options;
      if (!Number.isSafeInteger(limit) || limit <= 0 || !Number.isSafeInteger(offset) || offset < 0) return [];
      const publicId = sourceId.trim();
      const layer = this.canonicalDataLayers.find(entry => entry.sourceId === publicId);
      const resolved = this._appliedDataLayerIds.get(publicId);
      if (!layer?.cluster || !resolved || this._appliedDataLayerShapes.get(publicId) !== dataLayerShape(layer)) return [];
      const source = map.getSource(resolved);
      const lookup = source?.getClusterLeaves;
      if (!source || typeof lookup !== 'function') return [];
      const projection = this._appliedGeoJson.get(resolved);
      if (projection && projection !== layer.geojsonProjection) return [];
      const revision = this.sourceDataRevisions.get(source);
      const connection = this._connectGeneration;
      const generation = this._styleGeneration;
      const style = this.activeMapStyle;
      const dataLayers = this.dataLayers;
      const leaves = await new Promise<Feature[] | undefined>((resolve, reject) => {
        const pending = lookup.call(source, clusterId, limit, offset, (error, result) => {
          if (error == null) resolve(result);
          else reject(error);
        });
        if (pending) void pending.then(resolve, reject);
      });
      if (!this.isConnected || !this._styleLoaded || this._map !== map ||
        this._connectGeneration !== connection || this._styleGeneration !== generation ||
        this.activeMapStyle !== style || this.dataLayers !== dataLayers ||
        this._appliedDataLayerIds.get(publicId) !== resolved || map.getSource(resolved) !== source ||
        this._appliedGeoJson.get(resolved) !== projection || this.sourceDataRevisions.get(source) !== revision) return [];
      return Array.isArray(leaves) ? structuredClone(leaves.slice(0, limit)) : [];
    } catch {
      // A stale cluster can disappear before the engine's worker reads it.
      return [];
    }
  }

  /** Pushes `geojson` into an existing source, preferring an incremental update over a
   *  whole-source replace. `setData()` always re-tiles everything; `updateData()` (maplibre-gl 3+)
   *  re-tiles only what a stable-id diff touches (property changes, `newGeometry` coordinate
   *  moves, additions, removals), which is the difference between a smooth animated choropleth
   *  or tracked-point layer and a heavy one. Any id-unsafe or inexpressible change, or a peer
   *  without `updateData`, keeps the `setData()` replacement. */
  private pushGeoJson(
    source: MapLibreGeoJsonSource,
    resolvedSourceId: string,
    geojson: unknown,
    projection: CanonicalGeoJsonProjection,
  ): void {
    const previous = this._appliedGeoJson.get(resolvedSourceId);
    if (previous === projection) return;
    const diff =
      typeof source.updateData === 'function' && previous !== undefined
        ? layerRuntime().buildProjectedGeoJsonPropertyDiff(previous, projection)
        : null;
    if (diff === null || typeof source.updateData !== 'function') source.setData(geojson);
    else if (diff.update.length > 0 || diff.add?.length || diff.remove?.length)
      source.updateData(diff);
    this._appliedGeoJson.set(resolvedSourceId, projection);
  }

  /** Forwards a caller-authored diff to an applied dataLayers or choropleth public sourceId, or to
   * an applied `overlays` GeoJSON source ID. Returns false before the source is ready, after
   * disconnect, or if the engine lacks updateData. An overlay source replays its assigned `data`
   * after a `mapStyle` swap, so fold the diff into that data before the next swap or assignment.
   * The diff is passed through without cloning; the caller owns feature IDs and validity. This
   * route bypasses the automatic 10,000-feature comparison ceiling. It does not rewrite public
   * properties; reassigning controlled GeoJSON later replaces this imperative state in full. */
  updateSourceData(sourceId: string, diff: LyraMapSourceDataDiff): boolean {
    if (!this._map || !this._styleLoaded || !this.isConnected || typeof sourceId !== 'string') return false;
    const publicId = sourceId.trim();
    const resolved = this._appliedDataLayerIds.get(publicId) ??
      (this.canonicalChoropleth?.sourceId === publicId ? this._appliedChoroplethSourceId : undefined) ??
      (this.ownedFeatures?.ownsGeoJsonSource(publicId) ? publicId : undefined);
    if (!resolved) return false;
    const source = this._map.getSource(resolved) as MapLibreGeoJsonSource | undefined;
    if (typeof source?.updateData !== 'function') return false;
    this._appliedGeoJson.delete(resolved);
    this.sourceDataRevisions.set(source, (this.sourceDataRevisions.get(source) ?? 0) + 1);
    this.readiness.invalidate();
    source.updateData(diff);
    this.readiness.check();
    return true;
  }

  /** Normalized `maxBounds`, or `null` when unset or unusable. Rejects rather than clamps a
   *  malformed box: a silently corrected constraint is harder to debug than none at all. */
  private get safeMaxBounds(): LyraMapBounds | null {
    const box = ownBox(this.maxBounds);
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

  /**
   * Applies `maxBounds`, then verifies the peer's camera survived it.
   *
   * maplibre-gl constrains the camera when bounds are set, and that constrain pass can fail in two
   * different ways at the same conditions -- sub-1 fractional zooms in wide containers:
   *
   *  * It can leave the transform in a state where `getZoom()` returns a non-number. There is no
   *    exception at the call site, so the only reliable signal is to read the camera back
   *    afterwards.
   *  * It can THROW synchronously out of `setMaxBounds()` itself (maplibre-gl 6.x raises
   *    `TypeError: Cannot read properties of null (reading '0')` at a full-world box). That
   *    happens *before* the readback line, so the readback guard alone never ran in the case it
   *    was written for -- and with no `try`/`catch` the exception escaped `updated()` into the
   *    consumer's render cycle, degenerating into repeated throws from the peer's own matrix math
   *    on every later `resize`/`setZoom` and a canvas that never paints again.
   *  * Once that transform is already damaged, the defensive `getZoom()`/`getCenter()` snapshots
   *    can throw too. They therefore belong to the same boundary as the mutation and readback.
   *
   * A camera below zoom 1 is tolerated: the rejected box is retried once from zoom 1 and the zoom
   * and centre that were shown are restored, so a box constraining a map that currently shows
   * the whole world (fractional zoom 0.3, say) applies instead of being dropped.
   *
   * Otherwise the answer is the same: drop the constraint and restore the camera -- an
   * unconstrained map is a far smaller defect than a blank one -- and say so once, naming the
   * property. Both failures therefore share one revert path.
   */
  private applyMaxBounds(): void {
    const map = this._map;
    if (!map || typeof map.setMaxBounds !== 'function') return;
    const bounds = this.safeMaxBounds;
    let zoomBefore: number | undefined;
    let centerBefore: { lng: number; lat: number } | undefined;
    try {
      zoomBefore = map.getZoom();
      centerBefore = map.getCenter();
      if (this.constrainTo(map, bounds)) return;
      // The failure the peer shows at a sub-1 fractional zoom in a wide container is specific to
      // that zoom, so retry the same box once from zoom 1 and put the camera back afterwards. A box
      // that still fails there, or a camera that does not survive the restore, takes the revert
      // below.
      if (
        bounds !== null && typeof zoomBefore === 'number' && Number.isFinite(zoomBefore) && zoomBefore < 1 &&
        this.constrainFromWholeZoom(map, bounds, zoomBefore, centerBefore)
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
  private constrainTo(map: MapLibreMapCapability, bounds: LyraMapBounds | null): boolean {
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
  private applyZoomLimits(): void {
    const map = this._map;
    if (!map || typeof map.setMinZoom !== 'function' || typeof map.setMaxZoom !== 'function') return;
    const revision = ++this.zoomLimitRevision;
    const authoredZoom = this.zoom, minZoom = this.minZoom, maxZoom = this.maxZoom;
    const connection = this._connectGeneration, generation = this._styleGeneration, style = this.activeMapStyle;
    const [min, max] = this.zoomLimits;
    const current = (): boolean => this.isConnected && this._map === map && this.zoomLimitRevision === revision &&
      this._connectGeneration === connection && this._styleGeneration === generation && this.activeMapStyle === style &&
      Object.is(this.zoom, authoredZoom) && Object.is(this.minZoom, minZoom) && Object.is(this.maxZoom, maxZoom);
    this.writeCamera(() => {
      try {
        const currentMax = map.getMaxZoom?.();
        if (typeof currentMax === 'number' && min > currentMax) { map.setMaxZoom!(max); map.setMinZoom!(min); }
        else { map.setMinZoom!(min); map.setMaxZoom!(max); }
      } catch { /* A peer that rejects the limits keeps its previous ones. */ }
    });
    if (!current() || (this.zoom >= min && this.zoom <= max)) return;
    // Native constraints apply immediately; reactive normalization waits until Lit has finished.
    this.scheduleAfterUpdate(() => {
      if (!current()) return;
      const shown = readPeerCamera(map);
      if (!current() || !shown || this.zoom === shown.zoom) return;
      this.reflectedCamera = { center: shown.center, zoom: shown.zoom };
      this.reflectingCamera = true;
      try { this.zoom = shown.zoom; } finally { this.reflectingCamera = false; }
    }, `map-zoom-limits-${revision}`);
  }

  /** Installs the current `imageProvider` on the live engine, loading the owned-resource runtime
   *  once a provider is first assigned; a map that never sets one never loads it. */
  private syncImageProvider(): void {
    const map = this._map, provider = this.imageProvider;
    if (!map) return;
    const apply = (runtime: NonNullable<typeof loadMapOwnedFeatureRuntime.loaded>): void => {
      if (this._map !== map || !this.isConnected || this.imageProvider !== provider) return;
      if (typeof provider !== 'function' && !this.ownedFeatures) return;
      (this.ownedFeatures ??= new runtime.MapOwnedFeatures()).configureImageProvider(map, provider, this);
    };
    const runtime = loadMapOwnedFeatureRuntime.loaded;
    if (runtime) { apply(runtime); return; }
    if (typeof provider !== 'function') { this.ownedFeatures?.configureImageProvider(map, undefined, this); return; }
    this.trackFeatureLoad(loadMapOwnedFeatureRuntime().then(apply, () => {
      if (DEV_DIAGNOSTICS) devWarnOnce('lyra-map-image-provider-runtime', `<${this.localName}>: the imageProvider runtime could not be loaded; missing images stay missing.`);
    }));
  }

  /** Retries a rejected constraint from zoom 1, then restores the zoom and centre that were shown. */
  private constrainFromWholeZoom(
    map: MapLibreMapCapability,
    bounds: LyraMapBounds,
    zoom: number,
    center: { lng: number; lat: number },
  ): boolean {
    try {
      map.setMaxBounds?.(null);
      map.setZoom(1);
      if (!this.constrainTo(map, bounds)) return false;
      map.setZoom(zoom);
      map.setCenter([center.lng, center.lat]);
      return Number.isFinite(map.getZoom());
    } catch {
      return false;
    }
  }

  /** `zoom` normalized to a finite value clamped into the zoom limits -- `minZoom`/`maxZoom` when
   *  set, otherwise maplibre-gl's own defaults `[0, 22]`, the bounds the underlying map itself
   *  enforces when neither option is passed. A non-finite value would otherwise
   *  reach the constructor's initial `zoom` option or a live `setZoom()` call unnormalized. */
  private get safeZoom(): number {
    const [min, max] = this.zoomLimits;
    return finiteRange(this.zoom, 2, min, max);
  }

  /** Longitude/latitude normalized before reaching MapLibre's constructor or live setter. */
  private get safeCenter(): [number, number] {
    const center = ownPair(this.center);
    return [
      finiteRange(coordinateNumber(center?.[0]), 0, -180, 180),
      finiteRange(coordinateNumber(center?.[1]), 0, -90, 90),
    ];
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
    const box = normalizeFitBounds(bounds);
    if (!box) {
      if (DEV_DIAGNOSTICS) devWarnOnce(
        'lyra-map-fit-bounds-rejected',
        `<${this.localName}>: fitBounds() ignored a box that is not [[west, south], [east, north]] `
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
    if (this._map && !this.isConnected) return false;
    if (!this.interruptCameraSession('external', true)) return false;
    this.clusterZoomToken += 1;
    if (this.deferUntilCameraSettled(() => this.executeFit(fit))) return true;
    return this.executeFit(fit);
  }

  private executeFit(fit: MapFitRequest): boolean {
    const map = this._map;
    // A removed element's engine is about to be torn down; it takes no new camera work.
    if (map && !this.isConnected) return false;
    if (!map) {
      this.pendingCommand = undefined;
      this.pendingFit = Object.freeze({ fit, center: snapshotCenter(this.center), zoom: this.zoom });
      return true;
    }
    // A live fit is newer than anything still queued from before construction.
    this.pendingFit = undefined;
    this.pendingCommand = undefined;
    return this.applyFit(map, fit, fit.animate && !prefersReducedMotion(this));
  }

  /**
   * Runs `run` after the update that is about to push an assigned `center`/`zoom`, or reports
   * `false` when no such update is pending and the caller should run it now. A camera command that
   * ran first would be undone by that update, which pushes the assigned camera over the command's
   * result; running after it makes the command the newest intent, which it is.
   */
  private deferUntilCameraSettled(run: () => void): boolean {
    if (!this.cameraUpdatePending) return false;
    // A disconnect retires the queue, and a `center`/`zoom` assigned after the call is the newer
    // intent, exactly as for a command queued before construction.
    const epoch = this.deferredCameraEpoch, revision = this.authoredCameraRevision;
    this.deferredCameraWork.push(() => {
      if (epoch === this.deferredCameraEpoch && revision === this.authoredCameraRevision) run();
    });
    if (this.deferredCameraWork.length === 1) {
      const batch = this.deferredCameraWork;
      // A rejected update still drains, so the queue (and `cameraSessionReady()`) never wedges.
      const drain = (): void => {
        if (this.deferredCameraWork === batch) this.deferredCameraWork = [];
        for (const task of batch) task();
      };
      void this.updateComplete.then(drain, drain);
    }
    return true;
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
    return this.runCameraCommand('flyTo', options);
  }

  /** Like `flyTo()`, but with the engine's `easeTo`: a straight, eased animation. */
  easeTo(options: LyraMapCameraOptions): boolean {
    return this.runCameraCommand('easeTo', options);
  }

  /**
   * Like `flyTo()`, but without animation: the camera is at `options` at once. This is the explicit
   * way to re-centre the map on a `center` the host already assigned (re-assigning an equal
   * `center` is a no-op).
   */
  jumpTo(options: LyraMapCameraOptions): boolean {
    return this.runCameraCommand('jumpTo', options);
  }

  private acquireCameraSession(callbacks: MapCameraSessionCallbacks): MapCameraSessionLease {
    if (this.cameraSession) throw cameraSessionFailure('already-bound');
    const map = this._map;
    if (!map || !this.cameraSessionReady() || typeof map.getBearing !== 'function' || typeof map.getPitch !== 'function') {
      throw cameraSessionFailure('unavailable');
    }
    const owner: MapCameraSessionOwner = { map, callbacks, connection: this._connectGeneration, revision: 0,
      released: false, interrupted: false, markers: new WeakSet(), stopMotion: () => {}, stopContext: () => {} };
    const current = (): boolean => this.cameraSession === owner && !owner.released && this.isConnected &&
      this._map === map && this._connectGeneration === owner.connection;
    const prepared = new WeakMap<MapCameraPreparedCommand, { revision: number; style: number; reduced: boolean }>();
    const capture = (): MapViewpoint => {
      if (!current() || typeof map.getBearing !== 'function' || typeof map.getPitch !== 'function') throw cameraSessionFailure('unavailable');
      try {
        const camera = readPeerCamera(map);
        if (!camera) throw cameraSessionFailure('unavailable');
        const result = admitMapViewpoint({ ...camera, bearing: map.getBearing(), pitch: map.getPitch() });
        if (!current()) throw cameraSessionFailure('unavailable');
        return result;
      } catch { throw cameraSessionFailure('unavailable'); }
    };
    const retire = (action: object, stopAnimation: boolean): void => {
      if (!current()) return;
      if (owner.pendingAction === action) { owner.pendingAction = undefined; owner.interrupted = true; }
      const active = owner.active;
      if (active?.action !== action) return;
      owner.active = undefined;
      if (stopAnimation && active.animated && typeof map.stop === 'function') {
        owner.stopping = active.marker;
        try { map.stop(); } finally { if (owner.stopping === active.marker) owner.stopping = undefined; }
      }
    };
    const lease: MapCameraSessionLease = {
      current, capture, reducedMotion: () => prefersReducedMotion(this),
      start: action => {
        if (!current() || !this.cameraSessionReady() || owner.contextLost || owner.active ||
          (owner.pendingAction !== undefined && owner.pendingAction !== action)) return false;
        owner.pendingAction = action; owner.interrupted = false;
        return true;
      },
      prepare: (action, input, transition) => {
        if (!current() || !this.cameraSessionReady() || owner.contextLost) throw cameraSessionFailure('unavailable');
        const revision = owner.revision, style = this._styleGeneration, pending = owner.pendingAction;
        const valid = (): boolean => current() && this.cameraSessionReady() && !owner.contextLost &&
          owner.revision === revision && this._styleGeneration === style && owner.pendingAction === pending;
        const accepted = admitMapViewpoint(input), reduced = prefersReducedMotion(this);
        const kind = reduced ? 'jump' : transition.kind;
        const method = kind === 'jump' ? 'jumpTo' : kind === 'ease' ? 'easeTo' : 'flyTo';
        const readMoving = map.isMoving;
        if (typeof readMoving !== 'function' || !valid()) throw cameraSessionFailure('unavailable');
        const moving = readMoving.call(map);
        if (typeof moving !== 'boolean' || !valid()) throw cameraSessionFailure('unavailable');
        const move = map[method];
        if (typeof move !== 'function' || !valid()) throw cameraSessionFailure('unavailable');
        if (moving || kind !== 'jump') {
          const stop = map.stop;
          if (typeof stop !== 'function' || !valid()) throw cameraSessionFailure('unavailable');
        }
        const command: MapCameraPreparedCommand = Object.freeze({ action,
          view: Object.freeze({ ...accepted, zoom: finiteRange(accepted.zoom, 2, ...this.zoomLimits) }), kind,
          ...(transition.duration === undefined ? {} : { duration: transition.duration }) });
        prepared.set(command, { revision: owner.revision, style: this._styleGeneration, reduced });
        return command;
      },
      commit: command => {
        const admission = prepared.get(command);
        if (!admission) return false;
        const pending = owner.pendingAction;
        if (pending !== undefined && pending !== command.action) return false;
        const valid = (): boolean => current() && this.cameraSessionReady() && !owner.contextLost && admission.revision === owner.revision &&
          admission.style === this._styleGeneration && admission.reduced === prefersReducedMotion(this) &&
          owner.pendingAction === pending;
        if (!valid()) return false;
        prepared.delete(command);
        const method = command.kind === 'jump' ? 'jumpTo' : command.kind === 'ease' ? 'easeTo' : 'flyTo';
        let move: MapLibreMapCapability[typeof method];
        try {
          let readMoving = map.isMoving;
          if (typeof readMoving !== 'function' || !valid()) return false;
          const moving = readMoving.call(map);
          if (typeof moving !== 'boolean' || !valid()) return false;
          if (moving || command.kind !== 'jump') {
            const stop = map.stop;
            if (typeof stop !== 'function' || !valid()) return false;
            if (moving) {
              // Native camera commands stop their previous animation before writing. Perform
              // that implied replacement first so a newer action from its event wins.
              stop.call(map);
              if (!valid()) return false;
              readMoving = map.isMoving;
              if (typeof readMoving !== 'function' || !valid()) return false;
              if (readMoving.call(map) !== false || !valid()) return false;
            }
          }
          move = map[method];
          if (typeof move !== 'function' || !valid()) return false;
        } catch { return false; }
        owner.pendingAction = undefined; owner.revision += 1; owner.interrupted = false;
        const marker = {}; owner.markers.add(marker);
        const active = { action: command.action, marker, animated: command.kind !== 'jump', invoking: true, completionPending: false };
        owner.active = active;
        this.pendingCommand = undefined; this.pendingFit = undefined; this.clusterZoomToken += 1;
        this.readiness.invalidate();
        try {
          move.call(map, { ...command.view, center: [...command.view.center],
            ...(command.kind !== 'jump' && command.duration !== undefined ? { duration: command.duration } : {}) },
          { [SESSION_COMMAND_EVENT_KEY]: marker });
        } catch { if (owner.active === active) owner.active = undefined; return false; }
        finally { active.invoking = false; }
        if (current() && owner.active === active && active.completionPending) {
          owner.active = undefined; callbacks.complete(active.action);
        }
        return true;
      },
      retire,
      release: () => {
        if (!current()) return;
        owner.pendingAction = undefined;
        const active = owner.active;
        if (active) retire(active.action, true);
        // stop() may synchronously release/reacquire through a reflected camera callback.
        if (!current()) return;
        owner.released = true; owner.stopMotion(); owner.stopContext(); this.cameraSession = undefined;
      },
    };
    owner.lease = lease; this.cameraSession = owner;
    try { capture(); } catch (error) { lease.release(); throw error; }
    try {
      owner.stopMotion = observeReducedMotion(this, reduced => { if (current()) callbacks.motion(reduced); });
      const canvas = map.getCanvas();
      if (!current()) throw cameraSessionFailure('unavailable');
      if (!canvas || typeof canvas.addEventListener !== 'function' || typeof canvas.removeEventListener !== 'function') throw cameraSessionFailure('unavailable');
      const lost = (): void => { owner.contextLost = true; if (current()) this.interruptCameraSession('engine', false); };
      const restored = (): void => { owner.contextLost = false; };
      owner.stopContext = () => { canvas.removeEventListener('webglcontextlost', lost); canvas.removeEventListener('webglcontextrestored', restored); };
      canvas.addEventListener('webglcontextlost', lost);
      if (!current()) throw cameraSessionFailure('unavailable');
      canvas.addEventListener('webglcontextrestored', restored);
      if (!current()) throw cameraSessionFailure('unavailable');
      return lease;
    } catch {
      // Installation can reenter disconnect. Clean this attempt even after its lease is stale;
      // never clear a replacement owner that a callback acquired in the meantime.
      owner.stopMotion(); owner.stopContext(); owner.released = true;
      if (this.cameraSession === owner) this.cameraSession = undefined;
      throw cameraSessionFailure('unavailable');
    }
  }

  private cameraSessionReady(): boolean {
    return this.isConnected && !!this._map && this._styleLoaded && !this.failure && !this.preparingFeatures &&
      !this.mapUpdateActive && !this.cameraUpdatePending && this.deferredCameraWork.length === 0 &&
      this.cameraSessionConfigurationRevision === this.cameraSessionConfigurationApplied &&
      !this.sceneControlsRequestPending && this.sceneConfiguration?.pending !== true;
  }

  private interruptCameraSession(reason: CameraOwnerReason, stopAnimation: boolean): boolean {
    const owner = this.cameraSession;
    if (!owner || owner.released) return true;
    const revision = ++owner.revision;
    owner.pendingAction = undefined;
    // One action may produce several start events or property notifications. They all retire
    // the same ownership once; a later committed action opens a new interruption lifetime.
    if (owner.interrupted && reason !== 'disconnect' && reason !== 'engine') return true;
    owner.interrupted = true;
    const active = owner.active;
    // Retire both owners before stop can synchronously deliver a reflected event. A callback
    // that starts a newer action wins and must not have its animation stopped by this one.
    owner.active = undefined;
    const retired = owner.callbacks.interrupt(reason) === true;
    if (this.cameraSession === owner && !owner.released && owner.revision === revision && !owner.active && owner.pendingAction === undefined &&
      stopAnimation && active?.animated && typeof owner.map.stop === 'function') {
      owner.stopping = active.marker;
      try { owner.map.stop(); } finally { if (owner.stopping === active.marker) owner.stopping = undefined; }
    }
    // A listener can start a newer action or disconnect the map.
    if (retired && reason !== 'disconnect' && this.isConnected) {
      this.emit('lr-map-camera-interrupt', Object.freeze({ reason }) satisfies LyraMapCameraInterruptDetail);
    }
    return this.isConnected && (!this.cameraSession || (this.cameraSession === owner && owner.revision === revision && owner.pendingAction === undefined));
  }

  private cameraSessionMovement(event: Readonly<Record<string, unknown>> | undefined): void {
    const owner = this.cameraSession;
    if (!owner || this.writingCamera) return;
    const marker = event?.[SESSION_COMMAND_EVENT_KEY];
    if (typeof marker === 'object' && marker !== null && owner.markers.has(marker)) return;
    this.interruptCameraSession(event?.['originalEvent'] ? 'user' : 'external', false);
  }

  private runCameraCommand(kind: MapCommandKind, options: LyraMapCameraOptions): boolean {
    const target = normalizeCameraOptions(options, this.zoomLimits);
    if (!target) {
      if (DEV_DIAGNOSTICS) devWarnOnce(
        'lyra-map-camera-command-rejected',
        `<${this.localName}>: ${kind}() ignored options with no usable center, zoom, bearing or `
          + 'pitch (center is [longitude, latitude]; every number must be finite).',
      );
      return false;
    }
    if (this._map && !this.isConnected) return false;
    if (!this.interruptCameraSession('external', true)) return false;
    this.clusterZoomToken += 1;
    if (this.deferUntilCameraSettled(() => this.executeCameraCommand(kind, target))) return true;
    return this.executeCameraCommand(kind, target);
  }

  private executeCameraCommand(kind: MapCommandKind, target: MapCameraTarget): boolean {
    const map = this._map;
    if (map && !this.isConnected) return false;
    // A command is newer than a fit or command still queued from before construction.
    this.pendingFit = undefined;
    this.pendingCommand = undefined;
    if (!map) {
      this.pendingCommand = Object.freeze({
        kind,
        target,
        center: snapshotCenter(this.center),
        zoom: this.zoom,
      });
      return true;
    }
    return this.applyCameraCommand(map, kind, target, kind !== 'jumpTo' && !prefersReducedMotion(this));
  }

  private applyCameraCommand(
    map: MapLibreMapCapability,
    kind: MapCommandKind,
    target: MapCameraTarget,
    animate: boolean,
  ): boolean {
    const method = animate ? kind : 'jumpTo';
    const command = map[method];
    if (typeof command !== 'function') return false;
    const { duration, ...camera } = target;
    this.readiness.invalidate();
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

  private applyPendingCommand(): void {
    const map = this._map;
    const pending = this.pendingCommand;
    if (!map || !pending) return;
    this.pendingCommand = undefined;
    // A camera assigned a different value after the call is the newer intent.
    if (!sameCenterValue(this.center, pending.center) || !Object.is(this.zoom, pending.zoom)) return;
    this.applyCameraCommand(map, pending.kind, pending.target, false);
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
    const extent = emptyExtent();
    for (const marker of this.canonicalMarkers) extendExtent(extent, marker.lngLat[0], marker.lngLat[1]);
    for (const layer of this.canonicalDataLayers) extendExtentWithGeoJson(extent, layer.geojson);
    const choropleth = this.canonicalChoropleth;
    if (choropleth) extendExtentWithGeoJson(extent, choropleth.geojson);
    const bounds = extentToBounds(extent);
    if (!bounds) return false;
    // Read as own data properties, like `fitBounds()`; an explicit `undefined` still lifts the ceiling.
    const maxZoom = getOwnDataDescriptor(options ?? {}, 'maxZoom');
    return this.fitBounds(bounds, {
      padding: mapOwnValue(options, 'padding') as LyraMapFitBoundsOptions['padding'],
      animate: mapOwnValue(options, 'animate') as boolean | undefined,
      maxZoom: maxZoom === MISSING_OWN_DATA_DESCRIPTOR || maxZoom === UNSAFE_OWN_DATA_DESCRIPTOR
        ? FIT_TO_DATA_MAX_ZOOM : maxZoom.value as number | undefined,
    });
  }

  /**
   * The position in the map's container, `[x, y]` CSS pixels from its top-left corner, of a
   * `[longitude, latitude]`: what an overlay needs to sit on a coordinate. Reads the camera as it
   * is now (so combine it with `lr-map-move` to follow a moving map), and is relative to the
   * container, not to `cameraPadding`. Returns `undefined` when the map does not exist yet, the
   * engine cannot project, or the input has no two finite own numbers.
   */
  project(lngLat: readonly [number, number]): LyraMapPoint | undefined {
    const map = this.isConnected ? this._map : undefined;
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

  /**
   * The inverse of `project()`: the `[longitude, latitude]`, longitude wrapped into
   * `[-180, 180]`, under a container position `[x, y]` in CSS pixels. Returns `undefined` when the
   * map does not exist yet, the engine cannot unproject, or the input has no two finite own numbers.
   */
  unproject(point: LyraMapPoint): readonly [number, number] | undefined {
    const map = this.isConnected ? this._map : undefined;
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

  /** Native control ownership, loaded once the engine first needs a control (attribution by default). */
  private controlLifecycle?: MapControlsLifecycle;
  private controlPeer?: { readonly map: MapLibreMapCapability; readonly adapter: MapControlLifecyclePeer };
  private layersControl?: { readonly control: MapLayersControl; readonly position: LyraMapControlPosition };
  private layersConfig?: {
    readonly source: unknown;
    readonly label: string;
    readonly basemapLabel: string;
    readonly disabled: boolean;
  };

  private removeLayersControl(): void {
    const installed = this.layersControl;
    this.layersControl = undefined;
    if (!installed) return;
    try { this._map?.removeControl?.(installed.control); } catch { /* Still release the control's DOM. */ }
    installed.control.onRemove();
  }

  private syncLayersControl(): void {
    const map = this._map;
    if (!map?.addControl || !map.removeControl) return;
    const source = isSafeNonArrayObject(this.controls)
      ? readOwnDataValue(this.controls, 'layers')
      : undefined;
    if (!source && !this.layersControl) return;
    const label = this.localize('mapLayers'), basemapLabel = this.localize('mapBasemap');
    const disabled = this.interactionBlocked;
    const previous = this.layersConfig;
    if (previous && previous.source === source && previous.label === label && previous.basemapLabel === basemapLabel &&
        previous.disabled === disabled) return;
    this.layersConfig = { source, label, basemapLabel, disabled };
    const options = projectMapLayers(source, label, basemapLabel, disabled);
    if (!options || this.layersControl?.position !== options.position) this.removeLayersControl();
    if (!options) return;
    const installed = this.layersControl;
    if (installed) {
      installed.control.update(options);
      return;
    }
    // @renderController MapLayersControl
    const control = new MapLayersControl(this, detail => {
      if (this.isConnected && !this.mapInteractionBlocked() && this._map === map && this.layersControl?.control === control) {
        this.emit('lr-map-layer-change', detail);
      }
    });
    control.update(options);
    this.layersControl = { control, position: options.position };
    try { map.addControl(control, options.position); }
    catch { this.removeLayersControl(); }
  }

  private readonly scaleLabels = new Map<string, 'ft' | 'm' | 'km' | 'mi' | 'nm'>();

  private scaleUnits() {
    return { ft: this.localize('mapScaleFeet'), m: this.localize('mapScaleMeters'), km: this.localize('mapScaleKilometers'),
      mi: this.localize('mapScaleMiles'), nm: this.localize('mapScaleNauticalMiles') };
  }

  private controlLocale(): Record<string, string> {
    const units = this.scaleUnits();
    for (const native of ['ft', 'm', 'km', 'mi', 'nm'] as const) {
      this.scaleLabels.set(native, native);
      this.scaleLabels.set(units[native], native);
    }
    return {
      'GeolocateControl.FindMyLocation': this.localize('mapGeolocateFindLocation'),
      'GeolocateControl.LocationNotAvailable': this.localize('mapGeolocateUnavailable'),
      'ScaleControl.Feet': escapeHtml(units.ft),
      'ScaleControl.Meters': escapeHtml(units.m),
      'ScaleControl.Kilometers': escapeHtml(units.km),
      'ScaleControl.Miles': escapeHtml(units.mi),
      'ScaleControl.NauticalMiles': escapeHtml(units.nm),
    };
  }

  /** Owns default attribution as well as explicit controls, so live configuration cannot duplicate it. */
  private syncControls(): void {
    const map = this._map;
    if (!map) return;
    this.syncLayersControl();
    const ready = this.controlsReadiness.begin();
    const input = this.controls, connection = this._connectGeneration;
    const projected = normalizeMapControlOptions(input);
    this.setSceneControlIssue(false);
    const wanted = new Map(projected.controls);
    const attribution = isSafeNonArrayObject(input) ? getOwnDataDescriptor(input, 'attribution') : MISSING_OWN_DATA_DESCRIPTOR;
    const defaultAttribution = attribution === MISSING_OWN_DATA_DESCRIPTOR ||
      (attribution !== UNSAFE_OWN_DATA_DESCRIPTOR && attribution.value === undefined);
    if (defaultAttribution || projected.diagnostics.some(issue => issue.kind === 'attribution')) wanted.set('attribution', normalizeMapControlOptions({ attribution: true }).controls.get('attribution')!);
    this.setControlIssue(projected.diagnostics.length ? 'mapControlUnavailable' : undefined);
    const current = () => ready.isCurrent() && this.isConnected && this._map === map && this.controls === input && this._connectGeneration === connection;
    // Explicitly requested controls keep their decorative outlines until installation settles.
    const requested = [...projected.controls.values()].sort((a, b) => a.order - b.order);
    this.setControlOutlines(this.controlLifecycle ? [] : requested);
    if (projected.diagnostics.length) ready.fail();
    if (typeof map.addControl !== 'function' || typeof map.removeControl !== 'function') {
      this.setControlOutlines([]);
      if (wanted.size === 0) ready.resolve();
      else ready.fail();
      return;
    }
    if (this.controlPeer?.map !== map) this.controlPeer = { map, adapter: {
      addControl: (control, position) => map.addControl!(control, position),
      removeControl: control => map.removeControl!(control),
      controlContainer: position => this.containerEl?.querySelector<HTMLElement>(`.maplibregl-ctrl-${position}`) ?? undefined,
    } };
    const peer = this.controlPeer.adapter;
    const run = ({ MapControlsLifecycle }: NonNullable<typeof loadMapControlRuntime.loaded>): Promise<void> => {
      if (!current()) return Promise.resolve();
      const lifecycle = this.controlLifecycle ??= new MapControlsLifecycle(kind => loadMapControl(kind, this.engine, this._maplibreModule));
      const synchronized = lifecycle.sync(peer, wanted, {
      isCurrent: current,
      attribution: { map, document: this.ownerDocument },
      scene: {
        isCurrent: current,
        state: kind => ({ ready: this._styleLoaded && !this.failure,
          busy: !this._styleLoaded || this.sceneControlsRequestPending || this.sceneConfiguration?.pending === true,
          label: this.localize(kind === 'globe' ? 'mapGlobe' : 'mapTerrain') }),
        unavailable: (kind, unavailable) => { if (current() && kind === 'terrain') this.setSceneControlIssue(unavailable); },
      },
      onEvent: event => {
        if (!current()) return;
        if (event.kind === 'scene-action') {
          if (event.action.kind === 'globe') {
            const projection = event.action.pressed === true ? 'mercator' : 'globe';
            const detail = Object.freeze({ projection, source: 'control' } satisfies LyraMapProjectionChangeDetail);
            requestThenCommit({
              guard: this.projectionGuard, requestDetail: detail,
              emitRequest: (proposal, init: { cancelable: true }) => this.emit('lr-map-projection-change-request', proposal, init),
              commit: () => {
                if (!current() || this.mapInteractionBlocked()) return;
                this.projection = projection;
                this.emit('lr-map-projection-change', detail);
              },
            });
          } else {
            const terrain = event.action.pressed === true ? null : event.action.terrain;
            if (terrain === undefined) return;
            const detail = Object.freeze({ terrain, source: 'control' } satisfies LyraMapTerrainChangeDetail);
            requestThenCommit({
              guard: this.terrainGuard, requestDetail: detail,
              emitRequest: (proposal, init: { cancelable: true }) => this.emit('lr-map-terrain-change-request', proposal, init),
              commit: () => {
                if (!current() || this.mapInteractionBlocked()) return;
                this.terrain = terrain;
                this.emit('lr-map-terrain-change', detail);
              },
            });
          }
          return;
        }
        if (event.kind === 'geolocate-success') {
          if (this.pendingControlIssue !== 'mapControlUnavailable') this.setControlIssue(undefined);
          if (event.lngLat && event.accuracy !== undefined) {
            this.emit('lr-map-geolocate', { lngLat: event.lngLat, accuracy: event.accuracy } satisfies LyraMapGeolocateDetail);
          }
          return;
        }
        const issue = event.kind === 'geolocate-out-of-bounds' ? 'mapGeolocateOutOfBounds'
          : event.code === 'permission-denied' ? 'mapGeolocatePermissionDenied'
          : event.code === 'position-unavailable' ? 'mapGeolocatePositionUnavailable'
          : event.code === 'timeout' ? 'mapGeolocateTimeout' : 'mapGeolocateError';
        this.setControlIssue(issue);
        this.announcements.announceAssertive(this.configurationMessage(issue));
        if (event.kind === 'geolocate-out-of-bounds') this.emit('lr-map-geolocate-out-of-bounds', { code: event.code });
        else this.emit('lr-map-geolocate-error', { code: event.code });
      },
      onFailure: failure => {
        if (!current()) return;
        ready.fail();
        this.setControlOutlines(this.pendingControlOutlines.filter(outline => outline.kind !== failure.kind));
        if (defaultAttribution && failure.kind === 'attribution') return;
        this.setControlIssue('mapControlUnavailable');
        this.announcements.announceAssertive(this.localize('mapControlUnavailable'));
      },
      });
      // Retention and new pending entries are settled synchronously, before the first import resolves.
      if (current()) {
        const pending = lifecycle.pendingKinds();
        this.setControlOutlines(requested.filter(outline => pending.has(outline.kind)));
      }
      return synchronized;
    };
    const runtime = loadMapControlRuntime.loaded;
    // Without a previously owned control, an empty request needs no control runtime at all.
    const sync = !this.controlLifecycle && wanted.size === 0 ? Promise.resolve() : runtime ? run(runtime) : loadMapControlRuntime().then(run, () => {
      // Fail closed exactly like a control whose own code cannot load; default attribution stays silent.
      if (!current()) return;
      ready.fail();
      if (![...wanted.keys()].some(kind => !defaultAttribution || kind !== 'attribution')) return;
      this.setControlIssue('mapControlUnavailable');
      this.announcements.announceAssertive(this.localize('mapControlUnavailable'));
    });
    this.trackFeatureLoad(Promise.race([ready.cancelled, sync.then(() => {
      if (!current()) return;
      this.syncPeerChromeParts();
      if (!current()) return;
      this.setControlOutlines([]);
      this.syncAttributionState();
      this.controlLifecycle?.refreshSceneControls();
      if (current()) ready.resolve();
    }).catch(() => { if (current()) { this.setControlOutlines([]); ready.fail(); } })]));
  }

  /** Placement and close ownership, once a requested coordinate has loaded the anchor runtime. */
  private anchorController?: MapAnchorController;
  /** `loading` while the anchor runtime imports; `failed` until a coordinate is requested again
   * or the map reconnects. */
  private anchorLoad?: 'loading' | 'failed';
  private anchorSyncRequested = false;
  /** `lr-map-anchor` children rendered through the `anchors` slot. */
  private readonly childAnchorSet = new Set<MapAnchorChild>();
  private readonly openChildAnchors = new Set<MapAnchorChild>();
  /** Discovers assignments before the optional slot exists, without adding chrome to unused maps. */
  private readonly anchorSlotPresence = new SlotPresenceController(this, { observeLightDom: true });
  /** Their placement, once one has opened and the shared anchor runtime has loaded. */
  private childAnchors?: MapAnchorChildren;

  private exportController?: MapImageExportController;
  @state() private exportIssue = false;
  private pendingExportIssue = false;

  private publishExportIssue(value: boolean): void {
    this.pendingExportIssue = value;
    this.scheduleAfterUpdate(() => { this.exportIssue = this.pendingExportIssue; }, 'map-export-feedback');
  }

  /** Localized feedback for a failed export, plus its frozen sanitized public event. */
  private reportExportFailure(code: LyraMapImageExportErrorCode): void {
    // A rejected concurrent call is not a failed export: the admitted one is still running.
    if (code !== 'cancelled' && code !== 'busy') {
      this.publishExportIssue(true);
      this.announcements.announceAssertive(this.localize('mapExportUnavailable'));
    }
    this.emit('lr-map-export-error', Object.freeze({ code } satisfies LyraMapImageExportErrorDetail));
  }

  private cancelImageExport(): void {
    this.exportController?.cancel();
  }

  /** Exports a fresh current-style WebGL frame as PNG (default), JPEG or WebP. Attribution
   * defaults to true and includes all admitted source/provider and custom credits in a footer.
   * DOM controls, markers and anchored content are excluded. Rejects with a sanitized
   * LyraMapImageExportError code; disconnect or style replacement cancels the operation.
   * The first call loads the export runtime on demand; options are admitted synchronously
   * either way. If that runtime cannot be loaded, the call rejects with `capture-failed`. */
  exportImage(options?: LyraMapImageExportOptions): Promise<Blob> {
    const map = this._map, style = this._styleGeneration, connection = this._connectGeneration;
    if (!map || !this.isConnected) {
      if (this.isConnected) this.reportExportFailure('not-ready');
      return Promise.reject(new LyraMapImageExportError('not-ready'));
    }
    let admitted: unknown, invalid = false;
    if (options !== undefined) {
      try {
        if (!isPlainDataRecord(options)) throw new TypeError('Invalid export options.');
        const keys = Reflect.ownKeys(options);
        if (keys.length > 2 || keys.some(key => key !== 'type' && key !== 'attribution')) throw new TypeError('Invalid export options.');
        const snapshot: Record<string, unknown> = {};
        for (const key of keys) {
          const descriptor = getOwnDataDescriptor(options, key);
          if (descriptor === MISSING_OWN_DATA_DESCRIPTOR || descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) throw new TypeError('Invalid export options.');
          snapshot[String(key)] = descriptor.value;
        }
        admitted = Object.freeze(snapshot);
      } catch { invalid = true; }
    }
    const request: MapImageExportRequest = { map, style, connection, options: admitted, invalid };
    const run = (runtime: NonNullable<typeof loadMapImageExportRuntime.loaded>): Promise<Blob> =>
      (this.exportController ??= new runtime.MapImageExportController(this.imageExportHost())).export(request);
    const runtime = loadMapImageExportRuntime.loaded;
    if (runtime) return run(runtime);
    return loadMapImageExportRuntime().then(run, () => {
      const current = this.isConnected && this._map === map && this._styleGeneration === style && this._connectGeneration === connection;
      if (current) this.reportExportFailure('capture-failed');
      throw new LyraMapImageExportError(current ? 'capture-failed' : 'cancelled');
    });
  }

  private imageExportHost(): MapImageExportHost {
    return {
      element: this,
      current: (map, style, connection) => this.isConnected && this._map === map && this._styleGeneration === style && this._connectGeneration === connection,
      generations: () => [this.featureGeneration, this.drawingEpoch],
      pending: () => this.isUpdatePending || this.preparingFeatures || this.drawingPending,
      onRender: (map, listener) => this.peerEvents.subscribe(map, 'render', listener),
      clearFeedback: () => { this.publishExportIssue(false); },
      fail: code => { this.reportExportFailure(code); },
    };
  }

  /** Closes an actually placed anchor, restoring its prior focus only while it still owns focus.
   * Returns false without dispatch when already hidden, unplaced, inert or closed. */
  closeAnchor(): boolean { return this.anchorController?.close('api') ?? false; }

  /** Explicitly focuses the first eligible rendered anchor action. Returns false for a hidden,
   * stale, inert or not-yet-placed anchor, or when no eligible target exists. Never queues focus. */
  focusAnchor(): boolean { return this.anchorController?.focus() ?? false; }

  /** The anchor controller. A requested coordinate loads its runtime once; nothing can be placed
   * before it exists, so without one the anchor simply stays hidden. */
  private anchorRuntime(): MapAnchorController | undefined {
    if (this.anchorController) return this.anchorController;
    if (this.anchorLngLat === null || this.anchorLngLat === undefined) return undefined;
    const runtime = this.anchorPlacementRuntime();
    return runtime && (this.anchorController = new runtime.MapAnchorController(this.anchorHost()));
  }

  /** The anchor runtime, imported on first use; the slot anchor and every child anchor share one import. */
  private anchorPlacementRuntime(): typeof loadMapAnchorRuntime.loaded {
    const runtime = loadMapAnchorRuntime.loaded;
    if (runtime || this.anchorLoad) return runtime;
    this.anchorLoad = 'loading';
    void loadMapAnchorRuntime().then(() => {
      this.anchorLoad = undefined;
      if (this.isConnected) this.scheduleAnchorSync();
    }, (error: unknown) => {
      this.anchorLoad = 'failed';
      if (DEV_DIAGNOSTICS) devWarnOnce('lyra-map-anchor-runtime', `<${this.localName}>: the anchor runtime could not be loaded; anchors stay hidden until a new coordinate, open request or reconnect retries it.`, error);
    });
    return undefined;
  }

  /** Child-anchor placement, created once a registered child opens and the runtime has loaded. */
  private anchorChildren(): MapAnchorChildren | undefined {
    if (this.childAnchors || this.openChildAnchors.size === 0) return this.childAnchors;
    const runtime = this.anchorPlacementRuntime();
    return this.childAnchors = runtime && new runtime.MapAnchorChildren({
      ...this.anchorMapHost(),
      // Children stay placed through a same-engine style replacement and re-place once it is restored.
      engineReady: () => this._styleLoaded || this.mapLoadEmitted,
      canvas: () => { try { return (this._map?.getCanvas?.() as HTMLCanvasElement | undefined) ?? null; } catch { return null; } },
    }, this.childAnchorSet);
  }

  /** @internal The registry child anchors use: attachment, changes, and their close and focus requests. */
  [MAP_ANCHOR_SEAM](anchor: MapAnchorChild, operation: MapAnchorOwnerOperation, value?: unknown): unknown {
    if (operation === 'disconnect') {
      this.emit('lr-map-anchor-disconnect', { anchor, reason: value === 'map-removed' ? 'map-removed' : 'disconnect' });
      return;
    }
    if (operation === 'attach') this.childAnchorSet.add(anchor);
    if (operation === 'detach') this.childAnchorSet.delete(anchor);
    if (anchor.open && this.childAnchorSet.has(anchor)) this.openChildAnchors.add(anchor);
    else this.openChildAnchors.delete(anchor);
    // A new open request retries a runtime whose import failed.
    if (operation === 'request' && this.anchorLoad === 'failed') this.anchorLoad = undefined;
    return this.anchorChildren()?.run(anchor, operation, value);
  }

  private syncAnchor(): void { this.anchorRuntime()?.sync(); this.anchorChildren()?.sync(); }

  /** Places the anchors on the next animation frame, once however many callers ask. */
  private scheduleAnchorSync(): void { this.anchorRuntime()?.schedule(); this.anchorChildren()?.schedule(); }

  private onAnchorFocus = (event: FocusEvent): void => { this.anchorController?.focusIn(event); };

  private onAnchorSlotChange = (): void => { this.scheduleAnchorSync(); };

  /** Re-checks registered children and lets newly assigned ones, or ones inside an assigned wrapper, attach. */
  private onAnchorsSlotChange = (event: Event): void => {
    const refresh = (node: Element): void => { (node as Partial<MapAnchorChild>)[MAP_ANCHOR_SEAM]?.('refresh'); };
    this.childAnchorSet.forEach(refresh);
    for (const node of (event.target as HTMLSlotElement).assignedElements({ flatten: true })) {
      if (node.localName === tag('map-anchor') && !customElements.get(node.localName)) {
        if (DEV_DIAGNOSTICS) devWarnOnce('lyra-map-anchor-undefined', `<${this.localName}>: import @aceshooting/lyra-ui/components/${node.localName}.js to place <${node.localName}> children.`);
      }
      refresh(node); node.querySelectorAll(tag('map-anchor')).forEach(refresh);
    }
  };

  private anchorMapHost(): MapAnchorMapHost {
    return {
      element: this,
      container: () => this.containerEl,
      map: () => this._map,
      generations: () => [this._styleGeneration, this._connectGeneration],
      updateActive: () => this.mapUpdateActive,
      afterUpdate: (callback, key) => { this.scheduleAfterUpdate(callback, key); },
      interactionBlocked: () => this.mapInteractionBlocked(),
      direction: () => this.effectiveDirection,
      mapSafeArea: () => this.effectiveAnchorSafeArea(),
    };
  }

  private anchorHost(): MapAnchorHost {
    return {
      ...this.anchorMapHost(),
      key: 'map-anchor',
      overlayHost: this,
      wrapper: () => this.anchorEl,
      fence: () => this.anchorBoundaryEl,
      content: () => this.shadowRoot?.querySelector<HTMLSlotElement>('slot[name="anchor"]'),
      styleLoaded: () => this._styleLoaded,
      request: () => this.anchorLngLat,
      boundary: () => this.anchorBoundary,
      safeArea: () => this.effectiveAnchorSafeArea(),
      closable: () => this.anchorClosable,
      pending: () => this.isUpdatePending,
      requestClose: detail => !this.emit('lr-map-anchor-close-request', detail, { cancelable: true }).defaultPrevented,
      retire: () => { this.anchorLngLat = null; },
      emitClose: detail => { this.emit('lr-map-anchor-close', detail); },
    };
  }

  /**
   * Eases the camera into a clicked cluster when its entry opted in with `cluster.zoomOnClick`.
   * The expansion zoom comes from the cluster's own source; a peer without that capability, a
   * cluster that has vanished, or a click that a newer one superseded leaves the camera alone.
   */
  private zoomIntoCluster(publicSourceId: string, hit: Feature | undefined): void {
    const map = this._map;
    const layer = this.canonicalDataLayers.find((entry) => entry.sourceId === publicSourceId);
    if (!map || !layer?.cluster?.zoomOnClick) return;
    const clusterId = hit?.properties?.['cluster_id'];
    const geometry = hit?.geometry;
    if (typeof clusterId !== 'number' || geometry?.type !== 'Point') return;
    const [lng, lat] = geometry.coordinates;
    const resolvedId = this._appliedDataLayerIds.get(publicSourceId);
    const source = resolvedId === undefined ? undefined : map.getSource(resolvedId);
    if (!source || typeof source.getClusterExpansionZoom !== 'function') return;
    const token = ++this.clusterZoomToken;
    const connection = this._connectGeneration, style = this._styleGeneration;
    let eased = false;
    const ease = (zoom: unknown): void => {
      if (eased || token !== this.clusterZoomToken || this._map !== map || !isFiniteCoordinate(zoom)) return;
      // The lookup resolves later: the map must still be connected, on the same style, and
      // interactive, since this zoom stands in for the user's click.
      if (!this.isConnected || this._connectGeneration !== connection || this._styleGeneration !== style ||
        !this._styleLoaded || this.mapInteractionBlocked()) return;
      // The source and its admitted configuration must still be the ones that were clicked.
      // A pending lookup must not move the camera after its overlay was replaced or disabled.
      if (this.canonicalDataLayers.find((entry) => entry.sourceId === publicSourceId) !== layer ||
        this._appliedDataLayerIds.get(publicSourceId) !== resolvedId || map.getSource(resolvedId!) !== source) return;
      eased = true;
      this.easeTo({ center: [lng!, lat!], zoom });
    };
    try {
      const pending = source.getClusterExpansionZoom(clusterId, (error, zoom) => {
        if (!error) ease(zoom);
      });
      if (pending && typeof (pending as Promise<number>).then === 'function') {
        (pending as Promise<number>).then(ease, () => undefined);
      }
    } catch {
      // A cluster that disappeared between the hit test and the lookup is not an error to surface.
    }
  }

  /** Supersedes an earlier cluster zoom still waiting for its expansion zoom. */
  private clusterZoomToken = 0;

  /** Pushes `cameraPadding` into the engine when it differs from what the engine already has. */
  private applyCameraPadding(): void {
    const map = this._map;
    if (!map || typeof map.setPadding !== 'function') return;
    const authored = normalizeFitPadding(this.cameraPadding);
    const allocation = this.canvasAllocation;
    this.canvasPaddingUsable = !allocation || authored.left + authored.right < allocation.width - allocation.padding.left - allocation.padding.right &&
      authored.top + authored.bottom < allocation.height - allocation.padding.top - allocation.padding.bottom;
    // A collapsed authored region is unreadable/unfittable; keep valid automatic native padding
    // until the author supplies a usable region again, without forwarding an invalid box.
    const extra = this.canvasPaddingUsable ? authored : ZERO_CAMERA_PADDING;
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
        if (this._map === map && this.appliedPadding === next) this.appliedPadding = current;
      }
    });
  }

  /**
   * Synchronously reads the current visible box as frozen `[[west, south], [east, north]]`: by
   * default inside the applied `cameraPadding` (the box `lr-map-move` and `lr-map-view-change`
   * report), or the whole viewport with `{ padded: false }`. `west` is wrapped into [-180, 180]
   * and `east` keeps the span, so it can exceed 180 across the antimeridian; latitudes are clamped
   * to [-90, 90]. Returns `null` before the engine exists or when the peer cannot report a box.
   */
  getVisibleBounds(options?: LyraMapVisibleBoundsOptions): LyraMapBounds | null {
    const map = this._map;
    let padded = true;
    try { padded = options?.padded !== false; } catch { /* An unreadable option keeps the default. */ }
    return map ? this.readVisibleBounds(map, padded) ?? null : null;
  }

  /** The visible box inside the applied `cameraPadding`, or `undefined` when it cannot be read. */
  private readVisibleBounds(map: MapLibreMapCapability, padded = true): LyraMapBounds | undefined {
    const generation = this._connectGeneration, document = this.ownerDocument;
    const current = (): boolean => this.isConnected && this._map === map &&
      this._connectGeneration === generation && this.ownerDocument === document;
    this.syncCanvasAllocation();
    if (!current() || padded && this.canvasAllocation && !this.canvasPaddingUsable) return undefined;
    try {
      const { top, right, bottom, left } = padded ? this.appliedPadding : { top: 0, right: 0, bottom: 0, left: 0 };
      const container = this.containerEl;
      let west: number;
      let south: number;
      let east: number;
      let north: number;
      const width = container?.clientWidth ?? 0;
      const height = container?.clientHeight ?? 0;
      if (
        (top || right || bottom || left) && typeof map.unproject === 'function' &&
        width - right > left && height - bottom > top
      ) {
        const corners = [
          [left, top], [width - right, top], [width - right, height - bottom], [left, height - bottom],
        ] as const;
        west = south = Infinity;
        east = north = -Infinity;
        for (const [x, y] of corners) {
          const { lng, lat } = map.unproject([x, y]);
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
  private scheduleMoveReport(map: MapLibreMapCapability): void {
    if (this.moveFrame.pending) return;
    const view = ownerWindow(this);
    if (!view || typeof view.requestAnimationFrame !== 'function') {
      this.reportMove(map);
      return;
    }
    this.moveFrame.schedule(() => {
      this.reportMove(map);
    });
  }

  /** Reports a queued move now: the camera has stopped, and its last position must not wait. */
  private flushMoveReport(map: MapLibreMapCapability): void {
    if (!this.moveFrame.pending) return;
    this.cancelMoveReport();
    this.reportMove(map);
  }

  private cancelMoveReport(): void {
    if (!this.moveFrame.pending) return;
    this.moveFrame.cancel();
  }

  private reportMove(map: MapLibreMapCapability): void {
    const generation = this._connectGeneration, document = this.ownerDocument;
    const current = (): boolean => this.isConnected && this._map === map &&
      this._connectGeneration === generation && this.ownerDocument === document;
    if (!current()) return;
    this.syncAnchor();
    if (!current()) return;
    const camera = readPeerCamera(map);
    if (!current() || !camera) return;
    const bounds = this.readVisibleBounds(map);
    if (!current()) return;
    this.emit('lr-map-move', bounds ? { ...camera, bounds } : { ...camera });
  }

  private applyFit(map: MapLibreMapCapability, fit: MapFitRequest, animate: boolean): boolean {
    const generation = this._connectGeneration, document = this.ownerDocument;
    this.syncCanvasAllocation();
    if (!this.isConnected || this._map !== map || this._connectGeneration !== generation || this.ownerDocument !== document) return false;
    const allocation = this.canvasAllocation, padding = this.appliedPadding;
    if (allocation && (!this.canvasPaddingUsable ||
      padding.left + padding.right + fit.padding.left + fit.padding.right >= allocation.width ||
      padding.top + padding.bottom + fit.padding.top + fit.padding.bottom >= allocation.height)) return false;
    if (typeof map.fitBounds !== 'function') return false;
    const [[west, south], [east, north]] = fit.bounds;
    // Limits apply when the fit runs: a queued fit honours limits assigned after it was requested.
    const [minZoom, maxZoom] = this.zoomLimits;
    const fitMaxZoom = fit.maxZoom !== undefined ? finiteRange(fit.maxZoom, maxZoom, minZoom, maxZoom)
      : this.zoomLimitsRequested ? maxZoom : undefined;
    this.readiness.invalidate();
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

  private applyPendingFit(): void {
    const map = this._map;
    const pending = this.pendingFit;
    if (!map || !pending) return;
    this.pendingFit = undefined;
    // A camera assigned a different value after the call is the newer intent. Compared by value, so
    // an equal array rebuilt by a re-render does not count as one.
    if (!sameCenterValue(this.center, pending.center) || !Object.is(this.zoom, pending.zoom)) return;
    this.applyFit(map, pending.fit, false);
  }

  /** Writes the peer's settled camera into `center`/`zoom`, then reports it. */
  private reflectCamera(map: MapLibreMapCapability, source: LyraMapViewChangeSource): void {
    const generation = this._connectGeneration, document = this.ownerDocument;
    const current = (): boolean => this.isConnected && this._map === map &&
      this._connectGeneration === generation && this.ownerDocument === document;
    if (!current()) return;
    const camera = readPeerCamera(map);
    if (!current() || !camera) return;
    const center = Object.freeze(camera.center);
    const { zoom } = camera;
    this.reflectedCamera = { center, zoom };
    // Past the collection boundary, so a host re-committing its own array stays a no-op.
    const previousCenter = this._center;
    this.reflectingCamera = true;
    try {
      this._center = center;
      this.requestUpdate('center', previousCenter);
      this.zoom = zoom;
    } finally {
      this.reflectingCamera = false;
    }
    if (!current()) return;
    const bounds = this.readVisibleBounds(map);
    if (!current()) return;
    this.emit('lr-map-view-change', bounds ? { center, zoom, source, bounds } : { center, zoom, source });
  }

  /**
   * Pushes assigned `center`/`zoom` into the peer.
   *
   * An axis the peer already shows is skipped: both the camera just read back into `center`/`zoom`
   * and a host echoing a reported camera, however late, would otherwise push a redundant jump, and
   * a jump stops any animation or gesture in flight. A push that does interrupt a movement applies
   * the whole declared camera, because the interrupted movement would otherwise leave the axis that
   * was not assigned wherever it stopped. With nothing in flight, only the assigned axis moves.
   */
  private pushCamera(changed: PropertyValues): void {
    const reflected = this.reflectedCamera;
    this.reflectedCamera = undefined;
    const map = this._map;
    if (!map || (!changed.has('center') && !changed.has('zoom'))) return;
    const center = this.safeCenter;
    const zoom = this.safeZoom;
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
  private writeCamera(write: () => void): void {
    const previous = this.writingCamera;
    this.readiness.invalidate();
    this.writingCamera = true;
    try {
      write();
    } finally {
      this.writingCamera = previous;
    }
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.selectBasemap();
    if (!this.trackPlayer && this.trackPoints.length) this.resetTrackPlayback();
    // A same-task DOM move keeps the native map, its camera, markers and custom layers.
    if (this.detached.cancel()) { this.resumeAfterMove(); return; }
    const ownerWindow = this.ownerDocument.defaultView;
    if (ownerWindow) for (const announcer of this.drawingProgressAnnouncers) announcer.setTimerHost(ownerWindow);
    const generation = ++this._connectGeneration;
    // A reconnect retries an anchor runtime whose import failed.
    if (this.anchorLoad === 'failed') this.anchorLoad = undefined;
    this.observeMapInteractionState();
    this.syncAnchorAvoidance();
    this.syncControlsAvoidance();
    this.unregisterCameraSession?.();
    this.unregisterCameraSession = registerMapCameraSession(this, { acquire: callbacks => this.acquireCameraSession(callbacks) });
    this.unregisterCustomLayers?.();
    this.unregisterCustomLayers = registerMapCustomLayers(this, { acquire: callbacks => this.acquireCustomLayer(callbacks) });
    // A reconnect is a new, owner-realm initialization transaction: the scene it connects next
    // must not report the previous connection's failure.
    this.failure = undefined;
    this.loading = true;
    this._webglReady = false;
    this.connectGeographicScene();
    this.readiness.reset();
    this.controlsReadiness.reset();
    this.initializationFailedControls = false;
    this.hashRuntimeFailed = false;
    this.dataLayerRuntimeFailed = false;
    this.syncHash();
    this.visible = false;
    this.constructionScheduler?.disconnect();
    const scheduler = createMapConstructionScheduler(this, () => {
      if (!this.isConnected || this._connectGeneration !== generation || this.constructionScheduler !== scheduler) return;
      this.visible = true;
      const activator = activeElementIn(this.shadowRoot)?.matches?.('[part="initialization-activate"]') === true;
      this.tryConstructMap();
      // The activation button is about to disappear; hand its focus to the map region it started.
      if (activator && this._map) { try { this._map.getCanvas()?.focus?.({ preventScroll: true }); } catch { /* Focus stays put. */ } }
      this.scheduleAfterUpdate(() => {
        if (this.isConnected && this._connectGeneration === generation && this.constructionScheduler === scheduler) this.requestUpdate('constructionRevision', null);
      }, `map-construction-${generation}`);
    }, () => {
      // Deferral only changes the busy state; the next render reports it. A reconfiguration from
      // updated() reports it after that update rather than scheduling one inside it.
      const refresh = (): void => {
        if (this.isConnected && this._connectGeneration === generation && this.constructionScheduler === scheduler) this.requestUpdate('constructionRevision', null);
      };
      if (this.mapUpdateActive) this.scheduleAfterUpdate(refresh, `map-construction-deferral-${generation}`);
      else refresh();
    });
    this.constructionScheduler = scheduler;
    this.constructionMode = this.initializationMode;
    this.constructionDelay = this.safeInitializationDelay;
    scheduler.connect(this.constructionMode, this.constructionDelay);
    void (async () => {
      let mod: Awaited<ReturnType<typeof loadMaplibre>>;
      try {
        mod = await this.loadLibrary(this.engine);
      } catch {
        if (generation === this._connectGeneration && this.isConnected) {
          this.failInitialization('missing-peer');
        }
        return;
      }
      // A newer connectedCallback (disconnect + reconnect) already
      // superseded this attempt while loadLibrary()'s cached promise was
      // in flight — bail before touching any state, let the newer attempt's
      // own closure (already queued behind this one on the same promise)
      // take over instead.
      if (generation !== this._connectGeneration || !this.isConnected) return;
      this.loading = false;
      // WebGL2 support doesn't depend on visibility or timing, so it's checked here -- alongside
      // the "did the library even load" check, in the same synchronous block as `this.loading =
      // false` -- rather than later inside tryConstructMap(). tryConstructMap() also runs from
      // updated()'s visibility-triggered path, a post-render hook where setting reactive state
      // schedules a whole extra update cycle (a real regression: it broke strict-console tests
      // elsewhere that construct <lr-map> in a WebGL2-less environment). Failing this closed as
      // early as possible avoids that entirely, and is also just more correct: there's no reason
      // to wait for visibility to report an environment limitation that visibility can't fix.
      if (!mod) {
        this.failInitialization('missing-peer');
        return;
      }
      // Retain the successfully-loaded peer even when configuration is not ready yet, so assigning
      // `mapStyle` later can retry without a second import or reconnect.
      this._maplibreModule = mod;
      if (!hasMapStyle(this.activeMapStyle)) {
        this.failInitialization('style-required');
        return;
      }
      if (!supportsWebGL2(this)) {
        this.failInitialization('webgl-unavailable');
        return;
      }
      this._webglReady = true;
      // `[part="container"]` only exists once `loading` flips to `false` and
      // Lit re-renders — wait for that render to land before querying it.
      await this.updateComplete;
      // Re-check after the await: the element may have been removed from
      // the DOM entirely while this loadMaplibre()/updateComplete window
      // was in flight — don't spin up a maplibre Map (WebGL context + event
      // listeners) for a detached instance (disconnectedCallback's cleanup
      // already ran) — or superseded by yet another disconnect+reconnect
      // cycle that happened during the `await` above.
      if (generation !== this._connectGeneration || !this.containerEl || !this.isConnected) return;
      this.constructionScheduler?.setReady(true);
    })();
  }

  private readonly detached = new DeferredTeardown(() => this.releaseConnection());

  /** A same-task move keeps the connection; only state derived from the new ancestry is re-read. */
  private resumeAfterMove(): void {
    const blocked = this.interactionBlocked;
    this.observeMapInteractionState();
    const observer = this.interactionObserver;
    if (this.interactionBlocked !== blocked) this.applyMapInteractionState(() => this.isConnected && this.interactionObserver === observer);
    if (this.canvasAllocationController) { this.releaseCanvasAllocation(); this.syncCanvasAllocation(); }
    this.anchorAvoidance?.refresh();
    this.controlsAvoidance?.refresh();
  }

  override disconnectedCallback(): void {
    this.dismissCoordinateMenu();
    this.hoverReadout.clear();
    super.disconnectedCallback();
    this.detached.schedule();
  }

  /** A genuine disconnect's teardown; a same-task DOM move cancels it. */
  private releaseConnection(): void {
    this.deferredCameraEpoch += 1;
    this.deferredCameraWork = [];
    this.trackPlayer?.dispose();
    this.trackPlayer = undefined;
    this.anchorAvoidance?.disconnect();
    this.controlsAvoidance?.disconnect();
    for (const announcer of this.drawingProgressAnnouncers) announcer.cancel();
    this.drawingProgressState = [undefined, undefined];
    this.releaseCanvasAllocation();
    this.stopObservingMapInteractionState();
    this.interruptCameraSession('disconnect', false);
    const session = this.cameraSession;
    if (session) { session.released = true; session.active = undefined; session.stopMotion(); session.stopContext(); this.cameraSession = undefined; }
    this.unregisterCameraSession?.(); this.unregisterCameraSession = undefined;
    this.unregisterCustomLayers?.(); this.unregisterCustomLayers = undefined;
    // Disconnection removes custom layers permanently, before the native map is disposed.
    this.notifyCustomLayers(callbacks => callbacks.released());
    this.customLayerCallbacks.clear();
    this.closeGeographicScene();
    this.hashOwner?.dispose();
    this.disposeMap();
    this.constructionScheduler?.disconnect();
    this.constructionScheduler = undefined;
    // A reconnect loads the engine for the then-current `engine` again; a module retained from
    // this connection must not construct a map before that load settles.
    this._maplibreModule = undefined;
    this.initializationFailedControls = false;
  }

  /** Markers belong to the engine instance they were added to; a replacement engine re-adds them. */
  private releaseMarkers(): void {
    for (const marker of this._markerInstances.values()) {
      try {
        const markerElement = marker.getElement?.();
        if (markerElement) this.markerActivationDetails.delete(markerElement);
        marker.remove();
      } catch {
        // Best-effort: a marker of a peer that failed partway may not remove cleanly.
      }
    }
    this._markerInstances.clear();
    this._markerLabels.clear();
    this._markerPopupIds.clear();
    this._markerSources.clear();
  }

  private failureMessage(reason: MapFailureReason = this.failure ?? 'initialization-failed'): string {
    switch (reason) {
      case 'missing-peer': return this.localize('mapMissingLibrary', undefined, {
        package: this.engine === 'maplibre' ? 'maplibre-gl' : '@aceshooting/lyra-map',
      });
      case 'style-required': return this.localize('mapStyleRequired');
      case 'webgl-unavailable': return this.localize('mapWebglUnavailable');
      case 'initialization-failed': return this.localize('mapInitializationFailed');
    }
  }

  /** Whether the controls barrier was failed by initialization rather than by a control itself. */
  private initializationFailedControls = false;

  private failInitialization(reason: MapFailureReason, partialMap?: MapLibreMapCapability): void {
    const connection = this._connectGeneration, generation = this._styleGeneration, style = this.activeMapStyle;
    this.readiness.fail();
    this.controlsReadiness.fail();
    this.initializationFailedControls = true;
    try {
      if (partialMap) this.peerEvents.clear(partialMap);
      partialMap?.remove();
    } catch {
      // A partially-created peer instance may not have completed enough setup to remove cleanly.
    }
    this.disposeMap(false);
    const publish = (): void => {
      if (!this.isConnected || this._connectGeneration !== connection || this._styleGeneration !== generation || this.activeMapStyle !== style || this._map) return;
      this.loading = false;
      this.failure = reason;
      this.announcements.announceAssertive(this.failureMessage(reason));
    };
    if (this.mapUpdateActive) this.scheduleAfterUpdate(publish, `map-initialization-failure-${connection}-${generation}`);
    else publish();
  }

  private scheduleStyleRequiredFailure(): void {
    const generation = this._connectGeneration;
    const module = this._maplibreModule;
    this.scheduleAfterUpdate(() => {
      if (!this.isConnected || generation !== this._connectGeneration || module !== this._maplibreModule || hasMapStyle(this.activeMapStyle)) return;
      this.failInitialization('style-required');
    }, 'map-style-required');
  }

  private disposeMap(cancelReadiness = true): void {
    this.stopGeographicSceneRender();
    this.notifyCustomLayers(callbacks => callbacks.mapRemoved());
    this.interruptCameraSession('engine', false);
    const session = this.cameraSession;
    if (session) { session.released = true; session.stopMotion(); session.stopContext(); this.cameraSession = undefined; }
    this.sceneConfiguration?.cancel();
    this.sceneControlsRequestPending = false;
    this.setSceneControlIssue(false);
    this.cancelImageExport();
    this.pendingExportIssue = false;
    if (!this.isConnected) this.exportIssue = false;
    else this.publishExportIssue(false);
    this.cancelMapDrawing('disconnect');
    this.drawingController?.cancelResources();
    if (cancelReadiness) { this.readiness.cancel(); this.controlsReadiness.cancel(); }
    this.cancelFeaturePreparation();
    this.pointerCleanup?.(); this.pointerCleanup = undefined;
    this.committedInteractionInputs = undefined;
    this.mapCursor.clear(); this.hovered = undefined; this.endPointerReports(false);
    this.featureStates?.dispose(); this.featureStates = undefined; this.stateRouter.configure([]);
    if (this.featureStateLoad === 'failed') this.featureStateLoad = undefined;
    this.stateRequested = false; this.stateRoutes = []; this.interactions = []; this.sourceIdentities.clear(); this.featureStateIssue = false;
    this.preparedFeatureSignature = undefined;
    this.pendingMapLoad = false;
    this.mapLoadEmitted = false;
    this.rebuildGeneratedLayers = false;
    this.stopObservingMapAllocation();
    this.stopObservingPeerChrome();
    this.optionalFeatureWorkStarted = false;
    this.controlLifecycle?.dispose();
    this.removeLayersControl();
    this.layersConfig = undefined;
    this.controlPeer = undefined;
    this.attributionState = undefined;
    this.setControlOutlines([]);
    this.pointImages?.clear();
    this.pointImages = undefined;
    if (this._map) this.peerEvents.clear(this._map);
    try {
      this._map?.remove();
    } catch {
      // Teardown is best-effort for a peer instance that failed partway through initialization.
    }
    this._map = undefined;
    this.releaseMarkers();
    this.drawingIssue = undefined;
    this.drawingController?.disposeResources();
    this.ownedFeatures?.dispose();
    this.externalFeatures?.dispose();
    this.externalSourceEffects?.dispose(); this.externalSourceEffects = undefined;
    this.externalFeatureWorkStarted = false;
    this.externalSourceIds.clear();
    this.plannedDataLayerIds.clear(); this.appliedRowRanges.clear(); this.dataLayerIssue = false; this.pendingDataLayerIssue = false; this.styleIssue = false; this.groupOrderActive = false; this.basemapOrder?.reset(); this.pendingDrawingTheme = false;
    this.setControlIssue(undefined);
    this.anchorController?.dispose(); this.childAnchors?.dispose();
    this.cancelMoveReport();
    this.appliedPadding = ZERO_CAMERA_PADDING;
    this._styleLoaded = false;
    this._styleLayers = EMPTY_STYLE_LAYERS; this._styleSources = EMPTY_STYLE_SOURCES;
    this.boxZoomSettling = false;
    this.reflectedCamera = undefined;
    this._appliedChoroplethSourceId = undefined;
    this._appliedFillLayerId = undefined;
    this.noDataOutlineId = undefined;
    this.appliedChoroplethPaintKey = undefined;
    this._appliedDataLayerIds.clear();
    this._appliedDataLayerShapes.clear();
    this.appliedLayerPaintKeys.clear();
    this.appliedPointIcons.clear();
    this.appliedPointPaint.clear();
    this.appliedGeoLabels.clear();
    this.appliedPointMuting.clear();
    this._appliedGeoJson.clear();
  }

  override adoptedCallback(): void {
    this.detached.flush();
    super.adoptedCallback();
    this.releaseCanvasAllocation();
    if (this.isConnected) this.syncCanvasAllocation();
    this.observeMapInteractionState();
    if (this.geographicSceneDocument && this.geographicSceneDocument !== this.ownerDocument) {
      this.interruptCameraSession('disconnect', false);
      const session = this.cameraSession;
      if (session) { session.released = true; session.active = undefined; session.stopMotion(); session.stopContext(); this.cameraSession = undefined; }
      this.closeGeographicScene();
      if (this.isConnected) this.connectGeographicScene();
    }
    this.hostDescription.adopted();
    this.stopObservingMapAllocation();
    this.stopObservingPeerChrome();
    this.announcements.adopted();
    const ownerWindow = this.ownerDocument.defaultView;
    if (ownerWindow) for (const announcer of this.drawingProgressAnnouncers) announcer.setTimerHost(ownerWindow);
    if (this._map && this.containerEl && this.isConnected) {
      this.observeMapAllocation(this._map, this.containerEl);
    }
  }

  /**
   * Constructs the underlying `maplibregl.Map` — called once both the
   * lazy-loaded `maplibre-gl` module has resolved and this element has been
   * observed intersecting the viewport, whichever settles last. Idempotent
   * (a no-op once `_map` already exists), so it's safe to call from both the
   * `connectedCallback()` load path and the visibility path in `updated()`
   * below without risking a double construction.
   */
  private tryConstructMap(): void {
    if (this.mapUpdateActive) {
      const connection = this._connectGeneration;
      this.scheduleAfterUpdate(() => {
        if (this.isConnected && this._connectGeneration === connection) this.tryConstructMap();
      }, `map-construct-${connection}`);
      return;
    }
    if (
      this._map ||
      !this._maplibreModule ||
      !this._webglReady ||
      !this.containerEl ||
      !this.visible ||
      !this.isConnected
    ) return;
    if (!hasMapStyle(this.activeMapStyle)) {
      this.scheduleStyleRequiredFailure();
      return;
    }
    // supportsWebGL2() is already checked before `this._maplibreModule` is ever set (see the
    // connectedCallback() load path above) -- reaching here with a set _maplibreModule means it
    // already passed. maplibre-gl doesn't fail construction cleanly when WebGL2 is unavailable
    // (it fires a GPUInitializationError internally and still returns a Map instance with no
    // `painter`, which would crash disconnectedCallback()'s `this._map.remove()`), so this must
    // stay a precondition rather than a try/catch around the constructor below.
    this.syncCanvasAllocation();
    const mod = this._maplibreModule;
    const authoredCenter = this.center, authoredZoom = this.zoom, option = this.hashOption;
    this.syncHash();
    // A requested URL field is read before construction, so wait for its ownership runtime.
    if (!this.hashOwner && this.hashRequested() && !this.hashRuntimeFailed) return;
    // Rows and the choropleth project before construction, so the first style load and the
    // initial fit see them; their runtime's arrival retries construction.
    if (this.dataLayerRuntimePending()) return;
    const initialHash = this.hashOwner?.read() ?? { status: 'disabled' as const };
    const hashCamera: MapHashCamera | undefined = initialHash.status === 'camera' ? initialHash.camera : undefined;
    let candidate: MapLibreMapCapability | undefined;
    try {
      candidate = new mod.Map({
        container: this.containerEl,
        style: this.activeMapStyle as never,
        center: hashCamera ? [...hashCamera.center] : this.safeCenter,
        zoom: hashCamera ? finiteRange(hashCamera.zoom, this.safeZoom, ...this.zoomLimits) : this.safeZoom,
        ...(this.zoomLimitsRequested ? { minZoom: this.zoomLimits[0], maxZoom: this.zoomLimits[1] } : {}),
        ...(hashCamera ? { bearing: hashCamera.bearing, pitch: hashCamera.pitch } : {}),
        attributionControl: false,
        ...(typeof this.renderWorldCopies === 'boolean'
          ? { renderWorldCopies: this.renderWorldCopies }
          : {}),
        ...(this.refreshExpiredTiles === false ? { refreshExpiredTiles: false } : {}),
        locale: {
          'Map.Title': this.effectiveMapLabel,
          'Marker.Title': this.localize('mapMarker'),
          'Popup.Close': this.localize('close'),
          'AttributionControl.ToggleAttribution': this.localize('mapToggleAttribution'),
          'AttributionControl.MapFeedback': this.localize('mapFeedback'),
          'NavigationControl.ZoomIn': this.localize('zoomIn'),
          'NavigationControl.ZoomOut': this.localize('zoomOut'),
          'NavigationControl.ResetBearing': this.localize('mapResetNorth'),
          ...this.controlLocale(),
        },
      });
      // Install every component-owned handler before publishing the instance. A constructor or
      // setup failure therefore leaves no half-live map reachable through the public getter.
      this.peerEvents.subscribe(candidate, 'error', event => {
        if (this._map !== candidate) return;
        // Only an engine that never loaded a style fails initialization. Once this instance has
        // loaded, a style, sprite, glyph or tile failure during a basemap swap keeps the map.
        if (!this._styleLoaded && !this.mapLoadEmitted) { this.failInitialization('initialization-failed'); return; }
        console.error('lr-map:', event?.error ?? event);
      });
      this.peerEvents.subscribe(candidate, 'load', () => {
        if (this._map !== candidate || this.mapLoadEmitted) return;
        this.pendingMapLoad = true;
        this.flushMapLoad(candidate);
        void this.readiness.whenStyleReady().then(() => {
          this.flushMapLoad(candidate);
        }, () => undefined);
      });
      this.peerEvents.subscribe(candidate, 'click', event => { if (this._map === candidate) this.handleMapInteraction('click', event); });
      this.peerEvents.subscribe(candidate, 'contextmenu', event => { if (this._map === candidate) this.handleMapInteraction('contextmenu', event); });
      this.peerEvents.subscribe(candidate, 'mousemove', event => {
        if (this._map !== candidate) return;
        this.keyboardReadoutCanvas = undefined;
        this.schedulePointerReport(candidate!, event);
        this.drawingController?.preview(mapCoordinates(mapOwnValue(event, 'lngLat')));
        this.handleMapInteraction('mousemove', event);
      });
      this.peerEvents.subscribe(candidate, 'mouseout', () => {
        if (this._map === candidate) { this.clearMapHover(); this.endPointerReports(); this.drawingController?.preview(undefined); }
      });
      this.peerEvents.subscribe(candidate, 'movestart', (event: Readonly<Record<string, unknown>> | undefined) => {
        if (this._map !== candidate) return;
        this.dismissCoordinateMenu(); this.hoverReadout.clear();
        if (event?.['originalEvent']) this.clusterZoomToken += 1;
        this.cameraSessionMovement(event);
      });
      this.peerEvents.subscribe(candidate, 'boxzoomstart', event => {
        if (this._map !== candidate) return;
        this.clusterZoomToken += 1; this.cameraSessionMovement(event);
      });
      for (const eventName of ['dragstart', 'zoomstart', 'rotatestart', 'pitchstart'] as const) {
        this.peerEvents.subscribe(candidate, eventName, event => { if (this._map === candidate) { this.dismissCoordinateMenu(); this.cameraSessionMovement(event); } });
      }
      this.peerEvents.subscribe(candidate, 'boxzoomend', () => {
        if (this._map === candidate) this.boxZoomSettling = true;
      });
      this.peerEvents.subscribe(candidate, 'move', () => {
        if (this._map === candidate) { this.dismissCoordinateMenu(); this.anchorController?.invalidate(); this.childAnchors?.invalidate(); this.scheduleMoveReport(candidate!); this.drawingController?.scheduleHandles(); }
      });
      this.peerEvents.subscribe(candidate, 'moveend', (event) => {
        if (this._map !== candidate) return;
        this.flushMoveReport(candidate!);
        this.writeHash(candidate!);
        if (this._map !== candidate) return;
        if (this.keyboardReadoutCanvas) this.refreshKeyboardReadout(candidate!);
        // The peer merges a fit's event data into its movement events, and attaches the DOM event
        // behind every gesture-driven move (including its own navigation buttons). The one gesture
        // it does not tag is a box zoom: `boxzoomend` carries the mouseup, then the peer animates
        // with no event data, so the next untagged `moveend` is that animation settling or being
        // stopped. Anything else -- this element's own `center`/`zoom` push, a resize, a move made
        // directly through `map` -- is not a camera change this element reports.
        const fit = event?.[FIT_EVENT_KEY] === this.fitToken;
        const session = this.cameraSession;
        const sessionMarker = event?.[SESSION_COMMAND_EVENT_KEY];
        const sessionAction = session?.active && session.active.marker === sessionMarker ? session.active : undefined;
        const sessionStopping = sessionMarker !== undefined && session?.stopping === sessionMarker;
        const command = event?.[COMMAND_EVENT_KEY] === this.commandToken || sessionAction !== undefined || sessionStopping;
        const afterBoxZoom = !fit && !command && this.boxZoomSettling;
        if (!fit && !command) this.boxZoomSettling = false;
        if (this.writingCamera) return;
        const source: LyraMapViewChangeSource | undefined =
          fit ? 'fit' : command ? 'command' : event?.['originalEvent'] || afterBoxZoom ? 'user' : undefined;
        if (source) this.reflectCamera(candidate!, source);
        if (session && sessionAction && this.cameraSession === session && session.active === sessionAction && !session.released) {
          if (sessionAction.invoking) sessionAction.completionPending = true;
          else { session.active = undefined; session.callbacks.complete(sessionAction.action); }
        }
      });
      const canvas = candidate.getCanvas?.() as HTMLCanvasElement | undefined;
      if (canvas) notifyMapCanvasReady(this, canvas);
      this._map = candidate;
      if (canvas) this.observeMapInteractions(canvas);
      this.beginStyleReadiness(candidate, true);
      if (!this.isConnected || this._map !== candidate) return;
      this.syncMapSemantics();
      this.observeMapAllocation(candidate, this.containerEl);
      this.syncGeographicSceneRender();
      if (!this.isConnected || this._map !== candidate) return;
      this.observePeerChrome();
      this.failure = undefined;
    } catch {
      this.failInitialization('initialization-failed', candidate);
      return;
    }
    // `maxBounds` is `attribute: false`, so a property binding is the only way to set it -- which
    // means its one and only appearance in `changed` is the FIRST update, long before this async
    // construction path has produced a map. `updated()`'s `&& this._map` guard therefore
    // short-circuits it, and since the property never changes again it is never retried. Applying
    // it here, on the map-ready path, is what makes a declaratively-set box reach the peer at all;
    // `updated()` still covers a later reassignment.
    this.applyMaxBounds();
    if (!this.isConnected || this._map !== candidate) return;
    if (hashCamera) {
      this.pendingFit = undefined;
      this.pendingCommand = undefined;
      // Retain the constrained initial camera immediately, then publish after the current update.
      // A newer authored camera wins; construction does not synthesize a view-change event.
      const connection = this._connectGeneration;
      const shown = readPeerCamera(this._map!);
      if (!this.isConnected || this._map !== candidate || this._connectGeneration !== connection) return;
      if (shown && this.hashOption === option && this.center === authoredCenter && this.zoom === authoredZoom) {
        this.reflectedCamera = { center: shown.center, zoom: shown.zoom };
        this.scheduleAfterUpdate(() => {
          if (!this.isConnected || this._map !== candidate || this._connectGeneration !== connection ||
            this.hashOption !== option || this.center !== authoredCenter || this.zoom !== authoredZoom) return;
          // Past the collection boundary, like any reflected camera: the hash position is the
          // engine's state, not a host assignment, so re-committing the authored array stays a no-op.
          const previousCenter = this._center;
          this.reflectingCamera = true;
          try { this._center = Object.freeze(shown.center); this.requestUpdate('center', previousCenter); this.zoom = shown.zoom; }
          finally { this.reflectingCamera = false; }
        }, `map-initial-hash-${connection}`);
      }
    }
    this.applyCameraPadding();
    this.syncControls();
    this.syncAnchor();
    this.syncImageProvider();
    // Deferred rather than applied here: this can run inside `updated()`, and the fit settles
    // synchronously, writing `center`/`zoom` -- a property write the update cycle must not see.
    const initialized = this._map;
    if (this.pendingFit) this.scheduleAfterUpdate(() => {
      if (this._map !== initialized) return;
      this.applyPendingFit(); if (initialized) this.writeHash(initialized);
    }, 'map-pending-fit');
    else if (this.pendingCommand) this.scheduleAfterUpdate(() => {
      if (this._map !== initialized) return;
      this.applyPendingCommand(); if (initialized) this.writeHash(initialized);
    }, 'map-pending-command');
    else if (initialized) this.writeHash(initialized);
  }

  private flushMapLoad(map: MapLibreMapCapability | undefined = this._map): void {
    if (!map || this._map !== map || !this.isConnected || !this.pendingMapLoad ||
      !this._styleLoaded || this.preparingFeatures || this.sceneConfiguration?.pending || this.isUpdatePending) return;
    this.pendingMapLoad = false;
    this.mapLoadEmitted = true;
    this.emit('lr-map-load');
  }

  /** Bind readiness to this exact style before its mutation can synchronously emit events. */
  private beginStyleReadiness(map: MapLibreMapCapability, initial: boolean, mutate?: () => void, waitForStyleLoad = false): void {
    const connection = this._connectGeneration;
    const styleGeneration = this._styleGeneration;
    const style = this.activeMapStyle;
    const current = (): boolean => this.isConnected && this._map === map &&
      connection === this._connectGeneration && styleGeneration === this._styleGeneration && style === this.activeMapStyle;
    let started = false, published = false, swapFailed = false;
    const startRestoration = (): void => {
      if (started || !current()) return;
      started = true;
      this._styleLoaded = true;
      this.followTrackHead();
      if (!current()) return;
      this.captureStyleCatalog(map);
      this.geographicSceneRender?.styleReady();
      if (!current()) return;
      this.notifyCustomLayers(callbacks => callbacks.styleReady(map));
      if (!current()) return;
      this.syncSceneConfiguration();
      this.controlLifecycle?.refreshSceneControls();
      if (!current()) return;
      this._appliedChoroplethSourceId = undefined;
      this._appliedFillLayerId = undefined;
      this.noDataOutlineId = undefined;
      this.appliedChoroplethPaintKey = undefined;
      this._appliedDataLayerIds.clear();
      this.plannedDataLayerIds.clear();
      this.appliedRowRanges.clear();
      this._appliedDataLayerShapes.clear();
      this.appliedLayerPaintKeys.clear();
      this.appliedPointPaint.clear();
      this.appliedGeoLabels.clear();
      this.appliedPointMuting.clear();
      this._appliedGeoJson.clear();
      this.rebuildGeneratedLayers = true;
      if (initial) this.applyMarkers();
      void this.reconcileGeneratedLayers();
      // An anchor requested before the style loaded is placed once its point can be projected.
      this.scheduleAnchorSync();
    };
    this.readiness.bind({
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
          for (const type of types) removers.push(this.peerEvents.subscribe(map, type, (payload: unknown) => {
            if (!active || !current()) return;
            // A replacement on an engine that has already loaded never retires it. A style that
            // fails before it loads rejects this style's readiness and keeps the engine for the
            // next assignment; a sprite, glyph or tile failure lets the style load and restore.
            // Errors after publication reject idle waits as before.
            if (event === 'error' && !initial && !published && this.mapLoadEmitted) {
              this.setStyleIssue(true);
              if (started || mapOwnValue(payload, 'sourceId') !== undefined) return;
              swapFailed = true;
            }
            try {
              if (event === 'style-ready') startRestoration();
              // Thumbnails are decorative: a peer failure while scanning keeps the fallback circles
              // instead of failing the map's readiness.
              if (event === 'idle') {
                try { this.pointImages?.refresh(); } catch { /* Keep the current markers. */ }
              }
              if (active && current()) listener();
            } catch { if (current()) this.readiness.fail(); }
          }));
        } catch (error) { dispose(); throw error; }
        return dispose;
      },
      mutate: initial ? mutate : () => { this.peerEvents.rotate(map); if (current()) mutate?.(); },
      isStyleReady: () => {
        // Asynchronous replacements retain the old ready style while fetching or preparing.
        // Their full-replacement style.load event is the actual commit boundary.
        if (waitForStyleLoad) return false;
        const ready = typeof map.isStyleLoaded === 'function' ? map.isStyleLoaded() === true
          : typeof map.loaded === 'function' && map.loaded() === true;
        if (ready) startRestoration();
        return ready;
      },
      isIdle: () => {
        if (typeof map.isMoving === 'function' && map.isMoving()) return false;
        return typeof map.loaded === 'function' ? map.loaded() === true : undefined;
      },
      ownerPending: () => this.isUpdatePending || this.preparingFeatures || this.drawingPending || this.sceneConfiguration?.pending === true || this.featureLoads > 0 || !current(),
      restore: async signal => {
        if (!current() || signal.aborted) return;
        startRestoration();
        let work = this.featureWork, drawingWork = this.drawingWork, sceneWork = this.sceneConfiguration?.work;
        // A same-style property update may supersede preparation while the old peer promise is
        // pending. Cancellation releases that wait, and restoration follows the newest work.
        for (;;) {
          await Promise.all([work, drawingWork, sceneWork]);
          if (!current() || signal.aborted) return;
          if (this.isUpdatePending) {
            await this.updateComplete;
            if (!current() || signal.aborted) return;
          }
          if (work === this.featureWork && drawingWork === this.drawingWork && sceneWork === this.sceneConfiguration?.work) return;
          work = this.featureWork; drawingWork = this.drawingWork; sceneWork = this.sceneConfiguration?.work;
        }
      },
      onStyleReady: generation => {
        published = true;
        this.setStyleIssue(false);
        this.emit('lr-map-style-load', { generation } satisfies LyraMapReadinessDetail);
      },
      onIdle: generation => { this.emit('lr-map-idle', { generation } satisfies LyraMapReadinessDetail); },
      onError: styleWasReady => {
        // A late tile/network failure rejects idle waits without destroying an already rendered
        // map. A new style or reconnect starts a fresh readiness transaction.
        if (styleWasReady || swapFailed || (this._styleLoaded && !this.preparingFeatures && this.mapLoadEmitted)) return;
        this.scheduleAfterUpdate(() => {
          if (current()) this.failInitialization('initialization-failed');
        }, `map-readiness-failure-${styleGeneration}`);
      },
    });
  }

  override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
    if (args[0] === undefined) this.geoJsonRefreshRequested = true;
    if (args[0] === 'zoom' && !this.reflectingCamera) this.zoomLimitRevision = (this.zoomLimitRevision ?? 0) + 1;
    super.requestUpdate(...args);
    const valueChanged = args[0] === undefined || !Object.is(args[1], Reflect.get(this, args[0]));
    if (this.isConnected && valueChanged && ['activeMapStyle', 'projection', 'terrain', 'minZoom', 'maxZoom', 'maxBounds', 'cameraPadding'].includes(String(args[0]))) {
      this.cameraSessionConfigurationRevision += 1;
    }
    if (this.cameraSession && valueChanged && !this.reflectingCamera) {
      const property = args[0];
      if (property === 'activeMapStyle' || property === 'projection' || property === 'terrain') this.interruptCameraSession('style', true);
      else if (property === 'minZoom' || property === 'maxZoom' || property === 'maxBounds' || property === 'cameraPadding') this.interruptCameraSession('external', true);
      else if (property === 'center' || property === 'zoom') {
        const shown = this._map && readPeerCamera(this._map);
        const equal = property === 'center' ? shown && sameCenterValue(this.safeCenter, shown.center) : shown?.zoom === this.safeZoom;
        if (!equal) { this.cameraUpdatePending = true; this.interruptCameraSession('external', true); }
      }
    }
    if ((args[0] === 'projection' || args[0] === 'terrain') && this.isUpdatePending) {
      this.sceneRequest += 1;
      this.sceneControlsRequestPending = true;
      this.controlLifecycle?.refreshSceneControls();
    }
    if (valueChanged && args[0] === 'activeMapStyle' && this.isUpdatePending) {
      this.sceneControlsRequestPending = true; this.controlLifecycle?.refreshSceneControls();
    }
    if (valueChanged && (args[0] === undefined || ['activeMapStyle', 'dataLayers', 'choropleth', 'overlays', 'images', 'styleOverrides', 'interactiveBasemapLayers'].includes(String(args[0])))) {
      this.drawingConfigRevision = (this.drawingConfigRevision ?? 0) + 1;
    }
    // A library context update (host aria/dir, inherited locale or direction) re-derives presentation only.
    const contextUpdate = args[0] === LYRA_CONTEXT_UPDATE;
    if (valueChanged && (args[0] === undefined || contextUpdate || ['anchorLngLat', 'anchorBoundary', 'anchorSafeArea', 'anchorClosable', 'anchorCloseAppearance', 'activeMapStyle', 'dir'].includes(String(args[0])))) {
      this.anchorSyncRequested = true;
      // A new coordinate retries an anchor runtime whose import failed.
      if (args[0] === 'anchorLngLat' && this.anchorLoad === 'failed') this.anchorLoad = undefined;
      const anchor = this.anchorController;
      if (anchor && !anchor.closing && (args[0] === 'activeMapStyle' || args[0] === 'anchorLngLat' && !this.anchorLngLat)) anchor.hide(true, true);
      else anchor?.stop();
    }
    const drawing = this.drawingController?.active === true;
    if (valueChanged && !this.drawingResetting && args[0] === 'drawMode' && (drawing || args[1] === 'line' || args[1] === 'polygon')) this.cancelMapDrawing('mode-change', true, args[1] === 'polygon' ? 'polygon' : 'line');
    // Arming again retries a drawing runtime whose import failed.
    if (valueChanged && args[0] === 'drawMode' && this.drawingLoad === 'failed') this.drawingLoad = undefined;
    if (valueChanged && args[0] === 'pickMode' && this.pickMode && (drawing || this.drawMode === 'line' || this.drawMode === 'polygon')) this.cancelMapDrawing('pick-mode');
    if (valueChanged && this.isUpdatePending && (args[0] === undefined || ['activeMapStyle', 'dataLayers', 'choropleth', 'overlays', 'images', 'styleOverrides', 'interactiveBasemapLayers'].includes(String(args[0])))) {
      this.interactionGeneration = (this.interactionGeneration ?? 0) + 1;
      this.featureStates?.cancel();
    }
    if (valueChanged && args[0] === 'controls' && this.controlsReadiness && this.isConnected && this.isUpdatePending) {
      this.controlsReadiness.reset();
      if (this.failure) this.controlsReadiness.fail();
    }
    if (valueChanged && this.readiness && this.isConnected && this.isUpdatePending) {
      if (args[0] === 'activeMapStyle' && !Object.is(args[1], this.activeMapStyle)) {
        this.sceneConfiguration?.cancel(); this.readiness.reset();
        // A style that recovers a failed initialization opens a new controls barrier too; a
        // controls failure of a live map is not the style's to clear.
        if (!this._map && this.initializationFailedControls) { this.initializationFailedControls = false; this.controlsReadiness.reset(); }
      }
      else if (args[0] === undefined || ['projection', 'terrain', 'center', 'zoom', 'minZoom', 'maxZoom', 'cameraPadding', 'maxBounds', 'dataLayers',
        'choropleth', 'markers', 'hiddenCategories', 'overlays', 'images', 'styleOverrides', 'interactiveBasemapLayers'].includes(String(args[0]))) this.readiness.invalidate();
    }
    if ((args[0] === 'center' || args[0] === 'zoom') && this.isUpdatePending && !this.reflectingCamera) {
      this.clusterZoomToken += 1;
      this.cameraUpdatePending = true;
      if (valueChanged) this.authoredCameraRevision += 1;
    }
    // A no-op property write schedules nothing and must not mark the semantics stale.
    if (this.isUpdatePending && (args[0] === undefined || contextUpdate || ['label', 'lang', 'locale', 'strings', 'markers',
      'legend', 'legendGradient', 'choropleth', 'choroplethLegend'].includes(String(args[0])))) this.semanticsStale = true;
    if (this.isUpdatePending && (args[0] === undefined || contextUpdate || ['label', 'lang', 'locale', 'strings', 'markers'].includes(String(args[0])))) this.markerSemanticsStale = true;
  }

  private mapUpdateActive = false;

  protected override performUpdate(): void {
    this.mapUpdateActive = true;
    try { super.performUpdate(); } finally {
      this.mapUpdateActive = false;
      // An update that threw never reached `updated()`; a camera write made during this one waits on.
      if (!this.isUpdatePending) this.cameraUpdatePending = false;
    }
  }

  /** Focus inside the pick or drawing action bar, captured before an update may remove or disable it. */
  private actionBarFocusRepair: ComposedFocusRepairSnapshot | null = null;

  private captureActionBarFocus(): void {
    const bar = activeElementIn(this.shadowRoot)?.closest<HTMLElement>('[part="pick-controls"], [part="drawing-controls"]');
    this.actionBarFocusRepair = bar ? captureComposedFocusRepair(bar, bar) : null;
  }

  /** A removed or disabled action-bar control hands focus to a surviving control or the map canvas. */
  private repairActionBarFocus(): void {
    const repair = this.actionBarFocusRepair;
    this.actionBarFocusRepair = null;
    if (!repair || (repair.activeElement.isConnected && !repair.activeElement.matches(':disabled'))) return;
    const survivors = this.renderRoot.querySelectorAll<HTMLElement>('[part="pick-controls"] button, [part="drawing-controls"] button');
    const canvas = this._map?.getCanvas?.() as HTMLElement | undefined;
    const activate = this.renderRoot.querySelector<HTMLElement>('[part="initialization-activate"]');
    applyComposedFocusRepair(repair, [...survivors, canvas, activate, this.containerEl]);
  }

  /** Speaks vertex-count and measured-total changes after the drawing controls first render; the
   *  first observation of a session is silent. */
  private announceDrawingProgress(): void {
    const drawing = this.drawingController;
    const shown = (this.drawMode === 'line' || this.drawMode === 'polygon' || drawing?.editing === true)
      && !this.pickMode && !this.failure && !this.loading;
    const vertices = drawing?.snapshot?.vertices ?? [];
    const next: [string | undefined, string | undefined] = shown
      ? [String(vertices.length), JSON.stringify(vertices)]
      : [undefined, undefined];
    const [count, signature] = this.drawingProgressState;
    this.drawingProgressState = next;
    if (!shown) {
      // A trailing debounced count or total must not speak after the session it described ended.
      if (count !== undefined) for (const announcer of this.drawingProgressAnnouncers) announcer.cancel();
      return;
    }
    if (count !== undefined && count !== next[0]) {
      this.drawingProgressAnnouncers[0]!.announce(this.localize('mapDrawingVertices', undefined, {
        count: this.formatLocaleNumber(vertices.length),
      }));
    }
    const summary = this.drawingMeasurements ? this.drawingSummary(drawing?.snapshot) : undefined;
    if (summary && signature !== undefined && signature !== next[1]) this.drawingProgressAnnouncers[1]!.announce(summary);
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.repairActionBarFocus();
    if (changed.has('playbackFollow') || changed.has('playbackFollowDuration') ||
      changed.has('playbackFollowZoom') || changed.has('playbackFollowMinZoom')) {
      this.followTrackHead();
    }
    this.announceDrawingProgress();
    if (changed.has('failure')) this.syncGeographicSceneStatus();
    if (this.sceneRepairFocus) {
      this.sceneRepairFocus = false;
      this.shadowRoot?.querySelector<HTMLButtonElement>('[part="scene-toggle"]')?.focus({ preventScroll: true });
    }
    this.cameraUpdatePending = false;
    const busy = String(this.constructionBusy);
    if (!this.authoredBusy && this.getAttribute('aria-busy') !== busy) {
      this.writingBusy = true;
      try { this.setAttribute('aria-busy', busy); } finally { this.writingBusy = false; }
    }
    if (this.legendCollapsed && (changed.has('legendOpen') || changed.has('legendCollapsible'))) {
      // Reset before the sticky material measures the collapsed viewport. WebKit can otherwise
      // retain the previous offset as scrollable overflow even after the legend rows disappear.
      const legend = this.shadowRoot?.querySelector<HTMLElement>('[part="legend"]');
      if (legend) legend.scrollTop = 0;
    }
    if (changed.has('choropleth') || changed.has('legendGradient')) {
      this.warnOnLegendChoroplethMismatch();
    }

    // Became visible after the maplibre-gl module had already loaded (the
    // reverse order — module loads first, visibility follows — is the
    // common case and is instead handled at the end of the
    // `loadMaplibre().then()` chain in connectedCallback() above).
    if (changed.has('activeMapStyle')) {
      this.cancelImageExport();
      this.drawingController?.styleChanging();
      this.drawingController?.cancelResources(true);
      this._styleGeneration += 1;
      this.basemapOrder?.reset();
      this.cancelFeaturePreparation();
      this.preparedFeatureSignature = undefined;
      // A new style retries a feature-state runtime whose import failed.
      if (this.featureStateLoad === 'failed') this.featureStateLoad = undefined;
    }

    if (!changed.has('activeMapStyle') && (changed.has('projection') || changed.has('terrain'))) this.syncSceneConfiguration();

    // Provider configuration replaces its image reservation; finish it before resource work
    // reserves the same atlas, including when both first load the ownership runtime.
    if (changed.has('imageProvider') && this._map) this.syncImageProvider();

    if (changed.has('activeMapStyle') && !hasMapStyle(this.activeMapStyle) && this._maplibreModule) {
      this.scheduleStyleRequiredFailure();
    } else if (changed.has('activeMapStyle') && !this._map && this._maplibreModule && hasMapStyle(this.activeMapStyle)) {
      this.tryConstructMap();
    } else if (changed.has('activeMapStyle') && this._map) {
      const replaceStyle = typeof this._map.prepareFeatures === 'function' || typeof this.activeMapStyle === 'string' || !this._styleLoaded;
      this._styleLoaded = false;
      this._styleLayers = EMPTY_STYLE_LAYERS; this._styleSources = EMPTY_STYLE_SOURCES;
      const map = this._map;
      this.beginStyleReadiness(map, false, () => {
        this.pointImages?.clear();
        for (const sourceId of this.appliedPointIcons.keys()) this.removePointIcons(sourceId);
        // Use the live peer's capability: engine changes take effect only after reconnecting.
        // Rebuild modular and URL styles so even unchanged inputs emit a committed style.load.
        // Modular object diffs prepare asynchronously while the old style still reports ready.
        // Any superseding style replaces an unloaded basemap instead of attempting to diff it.
        this.geographicSceneRender?.invalidateStyle();
        this.notifyCustomLayers(callbacks => callbacks.styleInvalidated());
        if (!this.isConnected || this._map !== map) return;
        map.setStyle(this.activeMapStyle as never, replaceStyle ? { diff: false } : undefined);
      }, replaceStyle);
    } else if (this._styleLoaded && (this.refreshingGeoJson || changed.has('dataLayers') || changed.has('choropleth') ||
      changed.has('overlays') || changed.has('images') || changed.has('styleOverrides') || changed.has('interactiveBasemapLayers') ||
      (changed.has('imageProvider') && this.preparingFeatures))) {
      void this.reconcileGeneratedLayers();
    }
    this.sceneControlsRequestPending = false;
    this.controlLifecycle?.refreshSceneControls();
    const constructionMode = this.initializationMode, constructionDelay = this.safeInitializationDelay;
    if ((changed.has('initialization') || changed.has('initializationDelay')) &&
      (constructionMode !== this.constructionMode || (constructionMode === 'interaction' && constructionDelay !== this.constructionDelay))) {
      this.constructionMode = constructionMode; this.constructionDelay = constructionDelay;
      this.constructionScheduler?.reconfigure(constructionMode, constructionDelay);
    }
    this.constructionScheduler?.setReady(!!this.containerEl && this._webglReady && !!this._maplibreModule && hasMapStyle(this.activeMapStyle));
    if (changed.has('hiddenCategories') && this._map && this._styleLoaded) this.refreshThemePaint();
    this.syncCanvasAllocation();
    if (changed.has('cameraPadding') && this._map) {
      this.applyCameraPadding();
      this.geographicSceneRender?.refreshAllocation();
    }
    this.pushCamera(changed);
    if (changed.has('maxBounds') && this._map) this.writeCamera(() => this.applyMaxBounds());
    if ((changed.has('minZoom') || changed.has('maxZoom')) && this._map) this.applyZoomLimits();
    if (changed.has('controls') && this._map) this.syncControls();
    else if (this._map) this.syncLayersControl();
    if (changed.has('drawingMeasurements')) this.drawingController?.scheduleHandles();
    if (changed.has('pickMode') || changed.has('interactionBlocked')) {
      this.hoverReadout.clear(); this.clearMapHover(); this.syncMapCursor();
    }
    if (changed.has('hoverReadoutRevision') && this.hoverReadoutDescribed !== this.hoverReadout.keyboardActive) {
      this.syncMapCanvasDescription();
    }
    if (changed.has('hash') || changed.has('hashFormat')) { this.syncHash(); this.applyHash(); }
    if (this._map && (this.anchorSyncRequested || ['anchorLngLat', 'anchorBoundary', 'anchorSafeArea', 'anchorClosable', 'anchorCloseAppearance', 'dir', 'strings', 'lang', 'locale'].some(name => changed.has(name)))) { this.anchorSyncRequested = false; this.syncAnchor(); }
    if (changed.has('markers') && this._map) this.applyMarkers();
    if (changed.has('selectedMarkerId')) {
      this.markerElementById(changed.get('selectedMarkerId'))?.removeAttribute('aria-current');
      this.markerElementById(this.selectedMarkerId)?.setAttribute('aria-current', 'location');
    }
    if (changed.has('anchorAvoid') || changed.has('anchorAvoidSides')) this.syncAnchorAvoidance();
    // Host `dir` and inherited direction changes arrive as a library context update.
    else if ((changed.has(LYRA_CONTEXT_UPDATE) || changed.has('anchorAvoidGap')) && this.anchorAvoidance) this.anchorAvoidance.refresh();
    if (changed.has('controlsAvoid')) this.syncControlsAvoidance();
    else if (changed.has(LYRA_CONTEXT_UPDATE) && this.controlsAvoidance) this.controlsAvoidance.refresh();
    if (this.semanticsStale) {
      this.semanticsStale = false;
      this.syncMapSemantics(this.markerSemanticsStale);
      this.markerSemanticsStale = false;
    }
    this.drawingConfigApplied = this.drawingConfigApplying;
    this.cameraSessionConfigurationApplied = this.cameraSessionConfigurationApplying;
    this.syncDrawing();
    this.readiness.check();
    const map = this._map;
    if (this.pendingMapLoad) queueMicrotask(() => { this.flushMapLoad(map); });
  }

  static override get observedAttributes(): string[] { return [...super.observedAttributes, 'aria-busy']; }
  private writingBusy = false;
  private authoredBusy = false;
  override attributeChangedCallback(name: string, previous: string | null, value: string | null): void {
    super.attributeChangedCallback(name, previous, value);
    if (name === 'aria-busy' && !this.writingBusy) {
      this.authoredBusy = value !== null;
      if (value === null) super.requestUpdate();
    }
  }

  protected override willUpdate(changed: PropertyValues): void {
    this.drawingConfigApplying = this.drawingConfigRevision;
    this.cameraSessionConfigurationApplying = this.cameraSessionConfigurationRevision;
    super.willUpdate(changed);
    // A disabled coordinate menu closes in this update, never by scheduling another one.
    if (!this.coordinateMenu && this.coordinateTarget) this.dismissCoordinateMenu();
    // Placement reads direction after the DOM commit. Consume it during this update too so the
    // inherited-context observer commits the new baseline before overlay style writes recheck it.
    // Avoidance maps logical inline insets through the same direction, so it subscribes too.
    if (this.anchorLngLat != null || this.openChildAnchors.size > 0 || this.anchorAvoidance || this.controlsAvoidance) void this.effectiveDirection;
    this.refreshingGeoJson = this.geoJsonRefreshRequested;
    this.geoJsonRefreshRequested = false;
    this.captureActionBarFocus();
    if (this.refreshingGeoJson) {
      const choropleth = this.canonicalChoropleth;
      if (choropleth) this._canonicalChoropleth = {
        ...choropleth, geojsonProjection: layerRuntime().projectAdmittedGeoJson(choropleth.geojson, true),
      };
      this._canonicalDataLayers = this.canonicalDataLayers.map(layer => ({
        ...layer, geojsonProjection: layerRuntime().projectAdmittedGeoJson(layer.geojson, true),
      }));
    }
    if (changed.has('legendGradient') || changed.has('dataLayers')) {
      this.legendIsLine = this.legendDescribesLine();
    }
    const legendSource = this.choroplethLegend ? this.canonicalChoropleth : undefined;
    const locale = this.effectiveLocale, noData = legendSource ? this.localize('noData') : '';
    if (legendSource !== this.legendSource || locale !== this.legendLocale || noData !== this.legendNoData) {
      this.legendSource = legendSource; this.legendLocale = locale; this.legendNoData = noData;
      this.derivedLegend = legendSource
        ? buildDerivedChoroplethLegend(legendSource, value => this.formatLocaleNumber(value), noData)
        : EMPTY_DERIVED_LEGEND;
    }
    if (
      changed.has('activeMapStyle') &&
      !this._map &&
      this._maplibreModule &&
      hasMapStyle(this.activeMapStyle)
    ) {
      if (!this._webglReady) this._webglReady = supportsWebGL2(this);
      this.failure = this._webglReady ? undefined : 'webgl-unavailable';
      if (!this._webglReady) {
        // Settle both barriers, as every other initialization failure does, so no caller waits forever.
        this.readiness.fail();
        this.controlsReadiness.fail();
        this.initializationFailedControls = true;
        this.loading = false;
        this.announcements.announceAssertive(this.failureMessage('webgl-unavailable'));
      }
    }
  }

  private legendSource?: CanonicalMapChoropleth;
  private legendLocale?: string;
  private legendNoData?: string;
  private gradientImage?: { stops: readonly (readonly [number, string])[]; interpolation?: LyraMapChoroplethInterpolation; image: string };
  private fillOpacity = DEFAULT_FILL_OPACITY;
  private hiddenOpacity = DEFAULT_HIDDEN_CATEGORY_OPACITY;
  private drawingPaint: Record<string, LyraMapStyleValue> = {};
  private paintThemeKey?: string;
  private paintThemeSources?: readonly unknown[];
  private paintThemeTokens: string[] = [];
  private syncPaintTheme(): boolean {
    // The ownership runtime is part of the key: override tokens are discovered once it can admit them.
    const owned = this.ownedOverlayInput();
    const sources = [this.dataLayers, this.choropleth, owned.styleOverrides, owned.overlays, loadMapOwnedFeatureRuntime.loaded];
    if (!this.paintThemeSources || sources.some((source, index) => source !== this.paintThemeSources![index])) {
      this.paintThemeSources = sources;
      const tokens = new Set([...Object.values(TONE_TOKEN), ...Object.values(ON_TONE_TOKEN),
        '--lr-map-choropleth-fill-opacity', '--lr-map-hidden-category-opacity', DRAWING_COLOR_TOKEN, ...Object.values(DRAWING_TOKENS)]);
      const inputs = JSON.stringify([this.canonicalDataLayers.map(({geojson: _geojson, geojsonProjection: _projection, ...paint}) => paint),
        [this.canonicalChoropleth?.stops, this.canonicalChoropleth?.stepBaseColor, this.canonicalChoropleth?.noData],
        loadMapOwnedFeatureRuntime.loaded?.projectMapStyleOverrides(owned.styleOverrides),
        this._canonicalExternalLayers.map(({ source: _source, ...paint }) => paint)]);
      const overlayPaint = loadMapOwnedFeatureRuntime.loaded?.overlayPaintText(owned.overlays) ?? '';
      for (const match of overlayPaint.matchAll(/var\(\s*(--[\w-]+)/g)) tokens.add(match[1]!);
      for (const match of inputs.matchAll(/var\(\s*(--[\w-]+)/g)) tokens.add(match[1]!);
      this.paintThemeTokens = [...tokens];
    }
    const style = ownerWindow(this)?.getComputedStyle(this);
    if (!style) return false;
    const tokens = new Set(this.paintThemeTokens);
    const values = [style.color, style.colorScheme];
    const tokenValues = new Map<string, string>();
    for (const token of tokens) {
      const value = style.getPropertyValue(token).trim(); values.push(token, value); tokenValues.set(token, value);
      if (tokens.size < 512) for (const match of value.matchAll(/var\(\s*(--[\w-]+)/g)) tokens.add(match[1]!);
    }
    const key = JSON.stringify(values);
    if (this.paintThemeKey === key) return false;
    this.paintThemeKey = key;
    this.fillOpacity = opacityToken(tokenValues.get('--lr-map-choropleth-fill-opacity'), DEFAULT_FILL_OPACITY);
    this.hiddenOpacity = opacityToken(tokenValues.get('--lr-map-hidden-category-opacity'), DEFAULT_HIDDEN_CATEGORY_OPACITY);
    const drawingPaint: Record<string, LyraMapStyleValue> = {};
    for (const [property, token] of Object.entries(DRAWING_TOKENS)) {
      const raw = tokenValues.get(token);
      if (!raw) continue;
      if (property === 'line-dasharray') {
        const dash = raw.split(/\s+/u).map(Number);
        if (dash.length === 2 && dash.every(value => Number.isFinite(value) && value > 0)) drawingPaint[property] = dash;
      } else {
        const value = Number(raw);
        if (Number.isFinite(value) && value >= 0) drawingPaint[property] = property === 'fill-opacity' ? Math.min(1, value) : value;
      }
    }
    this.drawingPaint = drawingPaint;
    paintColorCache.delete(this);
    this.appliedLayerPaintKeys.clear();
    this.appliedChoroplethPaintKey = undefined;
    return true;
  }

  /** Repaints token-derived and visibility-derived MapLibre values without touching sources,
   *  layers, or map geometry -- which is exactly what a theme change and a `hiddenCategories`
   *  change each need. */
  private readonly mapPaintBatch = new MapPaintBatch();
  private mapPaintBatchActive = false;

  private withMapPaintBatch(apply: () => void): boolean {
    const map = this._map;
    if (!map || !this._styleLoaded || !this.isConnected) return false;
    const style = this._styleGeneration, connection = this._connectGeneration, generation = this.featureGeneration;
    const styleInput = this.activeMapStyle, data = this.dataLayers, choropleth = this.choropleth, hidden = this.hiddenCategories;
    const current = () => this.isConnected && this._map === map && this._styleLoaded && this._styleGeneration === style &&
      this._connectGeneration === connection && this.featureGeneration === generation && this.activeMapStyle === styleInput &&
      this.dataLayers === data && this.choropleth === choropleth && this.hiddenCategories === hidden;
    const previous = this.mapPaintBatchActive; this.mapPaintBatchActive = true;
    try { this.mapPaintBatch.run(map, style, current, apply); return true; }
    catch (error) {
      // A native callback may supersede the batch after only its first write. Clear every
      // success cache and let the next current transaction supply missing paint and repaint.
      this.appliedLayerPaintKeys.clear(); this.appliedChoroplethPaintKey = undefined;
      if (isAbortError(error)) {
        // This scheduler keeps the first callback for its key. Read the latest owner when it
        // runs, rather than capturing a generation that another deferred request can replace.
        this.scheduleAfterUpdate(() => {
          if (this.isConnected && this._map && this._styleLoaded) void this.reconcileGeneratedLayers();
        }, 'map-paint-reconcile');
      } else if (current()) this.failInitialization('initialization-failed');
      return false;
    } finally { this.mapPaintBatchActive = previous; }
  }

  private removeMapLayer(id: string): void {
    this.mapPaintBatch.invalidate(id);
    this._map?.removeLayer(id);
  }

  private setMapPaint(id: string, property: string, value: unknown): void {
    if (this.mapPaintBatchActive) this.mapPaintBatch.write(id, property, value);
    else this.withMapPaintBatch(() => { this.mapPaintBatch.write(id, property, value); });
  }

  private pendingDrawingTheme = false;
  private refreshThemePaint(): boolean {
    if (this._canonicalExternalLayers.length || this.externalFeatureWorkStarted || this.optionalFeatureWorkStarted ||
      this.ownedFeatureInputRequested()) {
      paintColorCache.delete(this);
      this.appliedLayerPaintKeys.clear(); this.appliedChoroplethPaintKey = undefined;
      this.pendingDrawingTheme = true;
      void this.reconcileGeneratedLayers();
      return true;
    }
    this.withMapPaintBatch(() => this.refreshThemePaintBatch());
    return false;
  }

  private refreshThemePaintBatch(): void {
    paintColorCache.delete(this);
    if (!this._map || !this._styleLoaded) return;
    if (this.preparingFeatures) {
      if (this._canonicalExternalLayers.length || this.externalFeatureWorkStarted) {
        this.appliedLayerPaintKeys.clear();
      }
      return;
    }
    this.readiness.invalidate();
    const fillOpacity = this.fillOpacity;
    if (this._appliedFillLayerId) {
      const choropleth = this.canonicalChoropleth;
      if (choropleth && choropleth.stops.length > 0) {
        const fill = this.choroplethColorExpression(choropleth);
        this.setMapPaint(this._appliedFillLayerId, 'fill-color', fill as never);
        if (choropleth.noData?.strokeColor) {
          this.setMapPaint(this._appliedFillLayerId, 'fill-outline-color', (this.choroplethOutlineExpression(choropleth, fill) ?? null) as never);
          if (this._appliedChoroplethSourceId) this.syncNoDataOutline(choropleth, this._appliedChoroplethSourceId);
        }
      }
      this.setMapPaint(this._appliedFillLayerId, 'fill-opacity', fillOpacity);
    }
    const dataLayersBySourceId = new Map(
      this.canonicalDataLayers.map((layer) => [layer.sourceId, layer]),
    );
    for (const [publicSourceId, sourceId] of this._appliedDataLayerIds) {
      const dataLayer = dataLayersBySourceId.get(publicSourceId);
      if (!dataLayer) continue;
      // Re-runs the entry's own kind rather than assuming fill/line/circle: a clustered or heatmap
      // entry never created those, and MapLibre reports a paint write to a layer that does not
      // exist as an error event on this component's own handler.
      this.paintDataLayer(sourceId, dataLayer);
      const {geojson: _geojson, geojsonProjection: _projection, ...paint} = dataLayer;
      this.appliedLayerPaintKeys.set(sourceId, JSON.stringify(paint));
    }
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
    if (!this.canWriteFeatureState()) return false;
    const states = this.featureStateRuntime();
    if (!states) return false;
    const accepted = states.set(target, patch).accepted;
    if (accepted) { this.stateRequested = true; this.flushFeatureState(); }
    return accepted;
  }

  /** Returns frozen own-data desired state, never caller-owned or native state references. */
  getFeatureState(target: LyraMapFeatureStateTarget): LyraMapFeatureState | undefined {
    return this.featureStates?.get(target);
  }

  /** Records removal of owned keys only; admission and idle semantics match setFeatureState(). */
  removeFeatureState(target: LyraMapFeatureStateTarget, key?: string): boolean {
    if (!this.canWriteFeatureState()) return false;
    const states = this.featureStateRuntime();
    if (!states) return false;
    const accepted = states.remove(target, key).accepted;
    if (accepted) { this.stateRequested = true; this.flushFeatureState(); }
    return accepted;
  }

  /** The desired-state owner, configured with the accepted routes. Without its runtime, the first
   * call starts that load once and returns undefined. */
  private featureStateRuntime(): MapFeatureStateRoutes | undefined {
    if (this.featureStates) return this.featureStates;
    const runtime = loadMapFeatureStateRuntime.loaded;
    if (runtime) {
      const states = new runtime.MapFeatureStateRoutes();
      states.configure(this.stateRoutes);
      return this.featureStates = states;
    }
    if (this.featureStateLoad) return undefined;
    this.featureStateLoad = 'loading';
    this.trackFeatureLoad(loadMapFeatureStateRuntime().then(() => { this.featureStateLoad = undefined; }, () => {
      this.featureStateLoad = 'failed';
      if (this.isConnected) this.featureStateIssue = true;
    }));
    return undefined;
  }

  private canWriteFeatureState(): boolean {
    const map = this._map, generation = this.interactionGeneration;
    return Boolean(map && this.isConnected && this._styleLoaded && !this.preparingFeatures &&
      !this.isUpdatePending && featureStatePeer(map) && this._map === map && generation === this.interactionGeneration && !this.isUpdatePending);
  }

  private flushFeatureState(): void {
    const map = this._map, generation = this.interactionGeneration;
    if (!map) return;
    this.readiness.invalidate();
    this.replayFeatureStates(map, () => this.isConnected && this._map === map && generation === this.interactionGeneration && !this.isUpdatePending);
    this.readiness.check();
  }

  private replayFeatureStates(map: MapLibreMapCapability, current: () => boolean, signal?: AbortSignal): void {
    if (!this.stateRequested || !current()) return;
    if (!this.stateRoutingAvailable) { this.featureStateIssue = true; this.readiness.fail(); return; }
    const states = this.featureStates;
    const result = states && featureStatePeer(map) ? states.replay(map, this._styleGeneration, signal, current) : undefined;
    if (!current()) return;
    if (!result?.accepted || result.diagnostics.length) {
      this.featureStateIssue = true; this.readiness.fail(); return;
    }
    this.featureStateIssue = false;
    if (result.applied) {
      try { map.triggerRepaint?.(); } catch { if (current()) { this.featureStateIssue = true; this.readiness.fail(); } }
    }
  }

  private sourceToken(origin: LyraMapFeatureOrigin, source: string, data: unknown, shape: string): object {
    const key = JSON.stringify([origin, source]), previous = this.sourceIdentities.get(key);
    if (previous && Object.is(previous.data, data) && previous.shape === shape) return previous.token;
    const token = Object.freeze({}); this.sourceIdentities.set(key, { data, shape, token }); return token;
  }

  /** Explicit `interactiveBasemapLayers` ids, then every current style layer a selector matches. */
  private basemapInteractionTargets(): readonly (CanonicalMapInteraction & { readonly layerId: string })[] | undefined {
    const opted = projectMapBasemapInteractions(this.interactiveBasemapLayers);
    if (!opted) return undefined;
    return expandMapStyleLayerTargets(opted, this._styleLayers, entry => entry)
      .map(({ layerId, entry }) => ({ layerId, interactive: entry.interactive, priority: entry.priority }));
  }

  private _styleLayers: readonly LyraMapStyleLayer[] = EMPTY_STYLE_LAYERS;
  private _styleSources: readonly LyraMapStyleSource[] = EMPTY_STYLE_SOURCES;
  /**
   * The layers of the current `mapStyle` as the engine loaded it, in paint order, before this
   * element added its own: `{ id, type, source?, sourceLayer? }`, frozen. Read it after
   * `lr-map-style-load` (or `whenStyleReady()`) to discover basemap layers for
   * `interactiveBasemapLayers`, `styleOverrides` or an overlay that targets a basemap source. Empty
   * before the style has loaded; replaced on every style swap. At most 4,096 layers are listed.
   */
  get styleLayers(): readonly LyraMapStyleLayer[] { return this._styleLayers; }
  set styleLayers(_value: readonly LyraMapStyleLayer[]) { /* read-only output */ }
  /** The sources of the current `mapStyle`, `{ id, type }`, frozen, with the same timing as
   *  `styleLayers`. At most 1,024 sources are listed. */
  get styleSources(): readonly LyraMapStyleSource[] { return this._styleSources; }
  set styleSources(_value: readonly LyraMapStyleSource[]) { /* read-only output */ }

  /** Records the basemap catalog when a style becomes ready, before generated resources exist. */
  private captureStyleCatalog(map: MapLibreMapCapability): void {
    let layers: LyraMapStyleLayer[] = [], sources: LyraMapStyleSource[] = [];
    try {
      const style = map.getStyle?.();
      const rawLayers = mapOwnValue(style, 'layers'), rawSources = mapOwnValue(style, 'sources');
      if (Array.isArray(rawLayers)) for (const layer of rawLayers.slice(0, 4096)) {
        const id = mapOwnValue(layer, 'id'), type = mapOwnValue(layer, 'type');
        const source = mapOwnValue(layer, 'source'), sourceLayer = mapOwnValue(layer, 'source-layer');
        if (typeof id !== 'string' || typeof type !== 'string') continue;
        layers.push(Object.freeze({ id, type, ...(typeof source === 'string' ? { source } : {}),
          ...(typeof sourceLayer === 'string' ? { sourceLayer } : {}) }));
      }
      if (isPlainDataRecord(rawSources)) for (const id of Object.keys(rawSources).slice(0, 1024)) {
        const type = mapOwnValue(mapOwnValue(rawSources, id), 'type');
        if (typeof type === 'string') sources.push(Object.freeze({ id, type }));
      }
    } catch { layers = []; sources = []; }
    this._styleLayers = layers.length ? Object.freeze(layers) : EMPTY_STYLE_LAYERS;
    this._styleSources = sources.length ? Object.freeze(sources) : EMPTY_STYLE_SOURCES;
  }

  private mapStateDefinitions(owned: MapOwnedOverlaySnapshot): readonly MapFeatureStateRoute[] {
    const routes: MapFeatureStateRoute[] = [], map = this._map;
    this.stateRoutingAvailable = true;
    let identityText = 0;
    if (!map) return routes;
    const generation = this.interactionGeneration;
    const current = (): boolean => this._map === map && generation === this.interactionGeneration && this.isConnected;
    const add = (origin: LyraMapFeatureOrigin, source: string, nativeSource: string, data: unknown, shape: string, sourceLayers?: readonly string[]): void => {
      identityText += typeof data === 'string' ? data.length : 0;
      if (routes.length >= 256 || identityText > 1048576) { this.stateRoutingAvailable = false; return; }
      routes.push({ origin, source, nativeSource, identity: this.sourceToken(origin, source, data, shape), ...(sourceLayers ? { sourceLayers } : {}) });
    };
    const choropleth = this.canonicalChoropleth;
    if (choropleth) add('choropleth', choropleth.sourceId, this._appliedChoroplethSourceId ?? '', choropleth.geojson, 'geojson');
    for (const row of this.canonicalDataLayers) add('data-layer', row.sourceId, this._appliedDataLayerIds.get(row.sourceId) ?? '', row.geojson, dataLayerShape(row));
    for (const row of this._canonicalExternalLayers) if (row.sourceLayer) {
      add('data-layer', row.sourceId, this.externalSourceIds.get(row.sourceId) ?? '', JSON.stringify(row.source), row.sourceLayer, [row.sourceLayer]);
    }
    for (const source of owned.sources) {
      if (!this.stateRoutingAvailable) break;
      const type = source.source['type'];
      const layers = [...new Set(owned.layers.filter(row => row.layer['source'] === source.id)
        .map(row => row.layer['source-layer']).filter((value): value is string => typeof value === 'string'))].sort();
      if (type === 'geojson' || type === 'vector' && layers.length) add('overlay', source.id, source.id, ...sourceIdentity(source.source, layers), type === 'vector' ? layers : undefined);
    }
    const opted = this.basemapInteractionTargets();
    if (opted?.length && this.stateRoutingAvailable) {
      const nativeOwned = new Set([...routes.map(route => route.nativeSource), ...owned.sources.map(source => source.id), ...this.externalSourceIds.values(), ...[...this.externalSourceIds.values()].map(id => `${id}-hit-source`), ...(this.drawingController?.sourceId ? [this.drawingController.sourceId] : [])]);
      const style = map.getStyle?.() ?? this.activeMapStyle;
      if (!current()) return [];
      const sources = mapOwnValue(style, 'sources');
      const groups = new Map<string, Set<string>>();
      for (const option of opted) {
        const layer = map.getLayer(option.layerId);
        if (!current()) return [];
        const source = mapOwnValue(layer, 'source'), sourceLayer = mapOwnValue(layer, 'source-layer');
        if (!option.interactive || typeof source !== 'string' || nativeOwned.has(source)) continue;
        let group = groups.get(source); if (!group) groups.set(source, group = new Set());
        if (typeof sourceLayer === 'string') group.add(sourceLayer);
      }
      for (const [id, group] of groups) {
        if (!this.stateRoutingAvailable) break;
        const raw = mapOwnValue(sources, id);
        // Reuse the source admission boundary before retaining any peer-owned style data.
        let snapshot: MapOwnedFeatureInput;
        // A basemap opt-in loads the ownership runtime before routes are defined; without it, skip.
        const admit = loadMapOwnedFeatureRuntime.loaded?.snapshotMapOwnedFeatureInput;
        if (!admit) continue;
        try { snapshot = admit({ overlays: { sources: [{ id, source: raw }], layers: [] }, images: [], styleOverrides: [] }); }
        catch { if (!current()) return []; else continue; }
        if (!current()) return [];
        const source = (snapshot.overlays as MapOwnedOverlaySnapshot).sources[0]?.source;
        const type = source?.['type'], layers = [...group].sort();
        if (source && (type === 'geojson' || type === 'vector' && layers.length)) add('basemap', id, id, ...sourceIdentity(source, layers), type === 'vector' ? layers : undefined);
      }
    }
    return this.stateRoutingAvailable ? routes : [];
  }

  private prepareStateRetirement(owned: MapOwnedOverlaySnapshot): void {
    const generation = this.interactionGeneration, map = this._map;
    const desired = this.mapStateDefinitions(owned);
    if (generation !== this.interactionGeneration || map !== this._map) return;
    for (const old of this.stateRoutes) {
      const next = desired.find(route => route.origin === old.origin && route.source === old.source);
      if (!next || next.identity !== old.identity) this.featureStates?.invalidateNative(old.origin, old.nativeSource);
    }
    const keys = new Set(desired.map(route => JSON.stringify([route.origin, route.source])));
    for (const key of this.sourceIdentities.keys()) if (!keys.has(key)) this.sourceIdentities.delete(key);
  }

  private configureMapInteractions(owned: MapOwnedOverlaySnapshot, external: ReturnType<typeof buildMapExternalLayers>): void {
    const generation = this.interactionGeneration, map = this._map;
    const current = (): boolean => generation === this.interactionGeneration && map === this._map && this.isConnected;
    const routes = this.mapStateDefinitions(owned);
    if (!current()) return;
    const states = this.featureStates;
    if (states ? states.configure(routes).accepted && this.stateRouter.configure(routes) : this.stateRouter.configure(routes)) this.stateRoutes = routes;
    else {
      states?.configure([]); this.stateRouter.configure([]); this.stateRoutes = [];
      if (this.stateRequested) { this.featureStateIssue = true; this.readiness.fail(); }
    }
    const rules: AppliedMapInteraction[] = [];
    const add = (layerId: string, origin: LyraMapFeatureOrigin, source: string, options: LyraMapInteractionOptions, sourceLayer?: string, cluster = false): void => {
      rules.push({ layerId, owner: origin === 'basemap' ? 'basemap' : 'overlay', origin, source,
        interactive: options.interactive ?? true, priority: options.priority ?? 0, ...(sourceLayer ? { sourceLayer } : {}), ...(cluster ? { cluster } : {}) });
    };
    const choropleth = this.canonicalChoropleth;
    if (choropleth && this._appliedFillLayerId) add(this._appliedFillLayerId, 'choropleth', choropleth.sourceId, choropleth);
    for (const row of this.canonicalDataLayers) {
      const native = this._appliedDataLayerIds.get(row.sourceId); if (!native) continue;
      for (const suffix of QUERYABLE_DATA_LAYER_SUFFIXES) add(`${native}${suffix}`, 'data-layer', row.sourceId, row, undefined, suffix === '-cluster');
    }
    for (const [layerId, hit] of external.hits) {
      const row = this._canonicalExternalLayers.find(entry => entry.sourceId === hit.sourceId);
      if (row) add(layerId, 'data-layer', row.sourceId, { ...row, interactive: row.interactive && !(row.category && this.hiddenCategories.includes(row.category)) }, hit.sourceLayer);
    }
    for (const row of owned.layers) {
      const source = row.layer['source'], sourceLayer = row.layer['source-layer'];
      if (typeof source === 'string') add(row.layer.id, 'overlay', source, row, typeof sourceLayer === 'string' ? sourceLayer : undefined);
    }
    const opted = this.basemapInteractionTargets();
    if (opted) for (const row of opted) {
      if (this.drawingController?.ownsLayer(row.layerId) === true || rules.some(rule => rule.layerId === row.layerId)) continue;
      const layer = map?.getLayer(row.layerId);
      if (!current()) return;
      const source = mapOwnValue(layer, 'source'), sourceLayer = mapOwnValue(layer, 'source-layer');
      if (typeof source === 'string' && !routes.some(route => route.origin !== 'basemap' && route.nativeSource === source)) add(row.layerId, 'basemap', source, row, typeof sourceLayer === 'string' ? sourceLayer : undefined);
    }
    if (current()) this.interactions = Object.freeze(rules);
  }

  private drawingConfigRevision = 0;
  private drawingConfigApplying = 0;
  private drawingConfigApplied = 0;

  private drawingActionAllowed(): boolean {
    return this.isConnected && !!this._map && this._styleLoaded && !this.preparingFeatures &&
      this.drawingConfigRevision === this.drawingConfigApplied && !this.mapInteractionBlocked();
  }

  private mapInteractionAllowed(): boolean {
    if (!this.isConnected || !this._map || !this._styleLoaded ||
      (this.preparingFeatures && !this.retainedOverlayInteractions) || this.isUpdatePending) return false;
    return !this.mapInteractionBlocked();
  }

  private mapInteractionBlocked(): boolean {
    for (let node: Element | null = this; node; node = flattenedParentElement(node)) if (node.hasAttribute('inert') || node === this && node.hasAttribute('disabled')) return true;
    return false;
  }

  private syncMapCursor(): void {
    const map = this._map, generation = this.interactionGeneration;
    if (!map || !this.mapInteractionAllowed()) { this.mapCursor.clear(); return; }
    try {
      const canvas = map.getCanvas();
      if (this._map !== map || generation !== this.interactionGeneration || !this.mapInteractionAllowed()) return;
      this.mapCursor.set(canvas, this.pickMode ? 'pick' : this.drawingController?.active ? 'drawing' : this.hovered ? 'hover' : undefined);
    } catch { if (this._map === map && generation === this.interactionGeneration) this.mapCursor.clear(); }
  }

  private stopObservingMapInteractionState(): void {
    const observer = this.interactionObserver;
    this.interactionObserver = undefined;
    observer?.disconnect();
  }

  /** Applies a changed `inert`/`disabled` ancestry: blocking retires drawing, hover and anchors. */
  private applyMapInteractionState(current: () => boolean): void {
    const blocked = this.mapInteractionBlocked(), map = this._map;
    this.interactionBlocked = blocked;
    const unchanged = (): boolean => current() && this._map === map && this.mapInteractionBlocked() === blocked;
    if (blocked) {
      this.dismissCoordinateMenu(); this.hoverReadout.clear();
      this.cancelMapDrawing('disabled');
      if (!unchanged()) return;
      this.clearMapHover();
      if (!unchanged()) return;
      this.anchorController?.hide();
      if (!unchanged()) return;
      this.childAnchors?.hide();
    } else {
      this.syncMapCursor();
      if (unchanged()) this.scheduleAnchorSync();
    }
  }

  private observeMapInteractionState(): void {
    this.stopObservingMapInteractionState();
    if (!this.isConnected) return;
    this.interactionBlocked = this.mapInteractionBlocked();
    const current = (): boolean => this.isConnected && this.interactionObserver === observer;
    const observer = new OwnedMutationObserver(this, () => this.applyMapInteractionState(current));
    this.interactionObserver = observer;
    for (let node: Element | null = this; node; node = flattenedParentElement(node)) {
      observer.observe(node, { attributes: true, attributeFilter: ['inert', 'disabled'] });
    }
  }

  private observeMapInteractions(canvas: HTMLCanvasElement): void {
    const map = this._map;
    const current = (): boolean => this._map === map && this.isConnected;
    const cancel = (): void => { if (current()) { this.hoverReadout.clear(); this.cancelMapDrawing('pointercancel'); if (!this.drawingController?.active) { this.clearMapHover(); this.mapCursor.clear(); } } };
    const down = (): void => { this.suppressDrawingClick = false; };
    const click = (event: MouseEvent): void => { if (this.suppressDrawingClick) { this.suppressDrawingClick = false; event.preventDefault(); event.stopImmediatePropagation(); } };
    const key = (event: KeyboardEvent): void => {
      if (current() && this.coordinateMenu && !event.repeat && !event.isComposing && !event.defaultPrevented &&
        !event.ctrlKey && !event.altKey && !event.metaKey && (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))) {
        this.activateMapCenter('contextmenu', event);
        return;
      }
      if (!current() || !this.keyboardActivation || (event.key !== 'Enter' && event.key !== ' ') || event.repeat || event.isComposing || event.keyCode === 229 ||
        event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (this.pickMode || this.drawMode !== 'none' || this.drawingController?.active || !this.mapInteractionAllowed()) return;
      event.preventDefault();
      this.activateMapCenter();
    };
    canvas.addEventListener('pointercancel', cancel, true);
    canvas.addEventListener('pointerdown', down, true); canvas.addEventListener('click', click, true);
    canvas.addEventListener('keydown', key);
    const inspect = (event: FocusEvent): void => {
      if (!current() || !this.hoverFormatter || !isKeyboardFocusEvent(event)) return;
      this.keyboardReadoutCanvas = canvas;
      this.refreshKeyboardReadout(map!);
    };
    const blur = (): void => { this.keyboardReadoutCanvas = undefined; this.hoverReadout.clear(); };
    const dismiss = (event: KeyboardEvent): void => { if (event.key === 'Escape' && !shouldIgnoreNavigationKey(event)) blur(); };
    canvas.addEventListener('focus', inspect);
    canvas.addEventListener('blur', blur);
    canvas.addEventListener('keydown', dismiss);
    this.pointerCleanup = () => { canvas.removeEventListener('pointercancel', cancel, true); canvas.removeEventListener('pointerdown', down, true);
      canvas.removeEventListener('click', click, true); canvas.removeEventListener('keydown', key);
      canvas.removeEventListener('focus', inspect); canvas.removeEventListener('blur', blur);
      canvas.removeEventListener('keydown', dismiss); blur(); };
  }

  private refreshKeyboardReadout(map: MapLibreMapCapability): void {
    const canvas = this.keyboardReadoutCanvas;
    const formatter = this.hoverFormatter;
    if (!canvas || !formatter) return;
    this.hoverReadout.clear();
    void this.updateComplete.then(() => {
      if (this._map !== map || this.hoverFormatter !== formatter || this.keyboardReadoutCanvas !== canvas ||
        this.shadowRoot !== null && this.renderRoot === this.shadowRoot && shadowFocusTarget(this) !== canvas) return;
      try {
        const lngLat = mapCoordinates(map.getCenter());
        const point = lngLat && this.project(lngLat);
        if (point && lngLat) this.handleMapInteraction('inspect', {
          point: { x: point[0], y: point[1] }, lngLat: { lng: lngLat[0], lat: lngLat[1] },
        });
      } catch { /* The peer could not report a view center. */ }
    });
  }

  private readonly pointerFrame = new OwnedFrame(this);
  private pendingPointer?: LyraMapPointerDetail;
  /** An `lr-map-pointer-move` was reported since the last `lr-map-pointer-leave`. */
  private pointerInside = false;

  /** Queues one `lr-map-pointer-move` per animation frame, carrying the latest position. */
  private schedulePointerReport(map: MapLibreMapCapability, event: unknown): void {
    const lngLat = mapCoordinates(mapOwnValue(event, 'lngLat'));
    const point = mapOwnValue(event, 'point');
    const x = mapOwnValue(point, 'x'), y = mapOwnValue(point, 'y');
    if (!lngLat || !isFiniteCoordinate(x) || !isFiniteCoordinate(y)) return;
    this.pendingPointer = Object.freeze({ lngLat: Object.freeze([wrapLongitude(lngLat[0]), lngLat[1]] as const), point: Object.freeze([x, y] as const) });
    if (this.pointerFrame.pending) return;
    const report = (): void => {
      const detail = this.pendingPointer; this.pendingPointer = undefined;
      if (!detail || this._map !== map || !this.isConnected || this.mapInteractionBlocked()) return;
      this.pointerInside = true;
      this.emit('lr-map-pointer-move', detail);
    };
    const view = ownerWindow(this);
    if (!view || typeof view.requestAnimationFrame !== 'function') { report(); return; }
    this.pointerFrame.schedule(report);
  }

  /** Drops a queued pointer report and reports the leave of a pointer that was reported inside. */
  private endPointerReports(emit = true): void {
    this.hoverReadout.clear();
    this.pointerFrame.cancel(); this.pendingPointer = undefined;
    const inside = this.pointerInside; this.pointerInside = false;
    if (inside && emit && this.isConnected) this.emit('lr-map-pointer-leave');
  }

  private clearMapHover(): void {
    const previous = this.hovered; this.hovered = undefined; this.mapCursor.clear();
    if (previous && this.isConnected) this.emit('lr-map-feature-leave', previous.detail);
  }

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
    if (!this.isConnected) return false;
    if (this.drawingLoad === 'failed') this.drawingLoad = undefined;
    return this.drawingRuntime()?.edit(snapshot) ?? false;
  }

  /** Removes the last accepted vertex. Returns false when drawing is unavailable or empty. */
  undoDrawing(): boolean {
    return this.drawingController?.undo() ?? false;
  }

  /** Emits a frozen valid geometry with spherical metrics, then exits drawing mode.
   * Returns false for an incomplete/invalid shape. Completed geometry is not retained on the map;
   * assign it to dataLayers to keep it. Reentrant replacement belongs to the new drawing. */
  completeDrawing(): boolean {
    return this.drawingController?.complete() ?? false;
  }

  /** Cancels an armed or started drawing and clears its temporary resources and mode. An armed
   * mode whose drawing runtime is still loading is cancelled synchronously as well. */
  cancelDrawing(): boolean { return this.cancelMapDrawing('cancel'); }

  private cancelMapDrawing(reason: LyraMapDrawingCancelReason, keepMode = false, armedMode = this.drawMode): boolean {
    const drawing = this.drawingController;
    if (drawing) return drawing.cancel(reason, keepMode, armedMode);
    // Before the runtime loads, an armed mode has no session, gesture lease or resources to retire.
    if (armedMode !== 'line' && armedMode !== 'polygon') return false;
    this.drawingIssue = undefined;
    if (!keepMode && !(reason === 'cancel' && this.drawingSticky)) this.resetDrawingMode();
    this.drawingEpoch++; this.syncMapCursor();
    this.emit('lr-map-draw-cancel', Object.freeze({ mode: armedMode, phase: 'cancelled', vertices: Object.freeze([]), reason } satisfies LyraMapDrawingCancelDetail));
    return true;
  }

  private resetDrawingMode(): void {
    this.drawingResetting = true;
    try { this.drawMode = 'none'; } finally { this.drawingResetting = false; }
  }

  private syncDrawing(): void {
    if (this.mapUpdateActive) {
      this.scheduleAfterUpdate(() => this.syncDrawing(), 'map-sync-drawing');
      return;
    }
    const drawing = this.drawingController;
    if (drawing) { drawing.sync(); return; }
    if (this.pickMode) { this.cancelMapDrawing('pick-mode'); return; }
    if (this.mapInteractionBlocked()) { this.cancelMapDrawing('disabled'); return; }
    if (this.drawMode === 'line' || this.drawMode === 'polygon') this.drawingRuntime()?.sync();
  }

  /** The drawing controller. Without its runtime, starts loading it once and returns undefined;
   * a failed load is retried only when drawing is requested again. */
  private drawingRuntime(): MapDrawingController | undefined {
    if (this.drawingController) return this.drawingController;
    const runtime = loadMapDrawingRuntime.loaded;
    if (runtime) return this.drawingController = new runtime.MapDrawingController(this.drawingHost());
    if (this.drawingLoad) return undefined;
    this.drawingLoad = 'loading';
    this.trackFeatureLoad(loadMapDrawingRuntime().then(() => {
      this.drawingLoad = undefined;
      if (this.isConnected) this.syncDrawing();
    }, () => {
      this.drawingLoad = 'failed';
      if (this.isConnected) this.showDrawingError();
    }));
    return undefined;
  }

  private drawingHost(): MapDrawingHost {
    return {
      element: this,
      basemap: () => this.activeMapStyle,
      map: () => this._map,
      styleLoaded: () => this._styleLoaded,
      generations: () => [this._styleGeneration, this._connectGeneration],
      usable: () => !this.loading && !this.failure,
      epoch: () => this.drawingEpoch,
      advanceEpoch: () => { this.drawingEpoch++; },
      actionAllowed: () => this.drawingActionAllowed(),
      interactionAllowed: () => this.mapInteractionAllowed(),
      interactionBlocked: () => this.mapInteractionBlocked(),
      updateActive: () => this.mapUpdateActive,
      afterUpdate: (callback, key) => { this.scheduleAfterUpdate(callback, key); },
      emit: (type: 'lr-map-draw-start' | 'lr-map-draw-change' | 'lr-map-draw-complete', state) => { this.emit(type, state); },
      emitCancel: detail => { this.emit('lr-map-draw-cancel', detail); },
      emitVertexEnd: detail => { this.emit('lr-map-draw-vertex-end', detail); },
      showError: error => { this.showDrawingError(error); },
      clearError: () => { this.drawingIssue = undefined; },
      resetMode: () => { this.resetDrawingMode(); },
      overlays: () => this.ownedOverlayInput().overlays,
      rearm: mode => {
        this.drawingResetting = true;
        try { this.drawMode = mode; } finally { this.drawingResetting = false; }
      },
      suppressClick: () => { this.suppressDrawingClick = true; },
      syncCursor: () => { this.syncMapCursor(); },
      changed: () => { this.requestUpdate('drawingRevision', null); },
      invalidate: () => { this.readiness.invalidate(); },
      check: () => { this.readiness.check(); },
      fail: () => { this.readiness.fail(); },
      accentColor: () => resolvedLayerColor(this, `var(${DRAWING_COLOR_TOKEN})`, 'accent'),
      resolve: (value, property) => this.drawingPaint[property] ?? this.resolveStyleOverride(value, property),
    };
  }

  private showDrawingError(error?: MapDrawingError): void {
    this.drawingIssue = error ?? 'inactive';
    this.announcements.announceAssertive(this.drawingErrorMessage());
  }

  private drawingErrorMessage(): string {
    switch (this.drawingIssue) {
      case 'invalid-coordinate': return this.localize('mapDrawingInvalidCoordinate');
      case 'duplicate-vertex': return this.localize('mapDrawingDuplicateVertex');
      case 'vertex-limit': return this.localize('mapDrawingVertexLimit', undefined, { count: this.formatLocaleNumber(512) });
      case 'empty':
      case 'too-few-vertices': return this.localize('mapDrawingTooFewVertices', undefined, {
        count: this.formatLocaleNumber((this.drawingController?.snapshot?.mode ?? this.drawMode) === 'polygon' ? 3 : 2),
      });
      case 'inactive': return this.localize('mapDrawingUnavailable');
      default: return this.localize('mapDrawingInvalidGeometry');
    }
  }

  private drawMapCenter = (): void => { this.drawingController?.addCenter(); };
  private cancelMapPick = (): void => {
    if (!this.pickMode || this.mapInteractionBlocked()) return;
    const map = this._map, generation = this._connectGeneration;
    const detail = Object.freeze({ source: 'control' } as const);
    requestThenCommit({
      guard: this.pickGuard, requestDetail: detail,
      emitRequest: (proposal, init: { cancelable: true }) => this.emit('lr-map-pick-cancel-request', proposal, init),
      commit: () => {
        if (!this.isConnected || this._connectGeneration !== generation || this._map !== map || this.mapInteractionBlocked()) return;
        this.pickMode = false;
        this.clearMapHover();
        this.emit('lr-map-pick-cancel', detail);
      },
    });
  };
  private pickMapCenter = (): void => {
    const map = this._map, generation = this.interactionGeneration;
    if (!map || !this.pickMode || !this.mapInteractionAllowed()) return;
    try {
      const lngLat = mapCoordinates(map.getCenter());
      if (!lngLat || this._map !== map || generation !== this.interactionGeneration || !this.mapInteractionAllowed()) return;
      const [x, y] = this.project(lngLat) ?? [];
      this.emit('lr-map-pick', Object.freeze({ lngLat, ...this.interactionPosition({ x, y }), trigger: 'keyboard' } satisfies LyraMapPickDetail));
    } catch { /* An unavailable center does not produce a pick. */ }
  };

  /** A keyboard click at the camera centre, through the same hit query and dispatch as a pointer click. */
  private activateMapCenter(kind: 'click' | 'contextmenu' = 'click', originalEvent?: KeyboardEvent): void {
    const map = this._map;
    if (!map) return;
    try {
      const lngLat = mapCoordinates(map.getCenter());
      if (!lngLat || this._map !== map) return;
      const point = map.project?.([lngLat[0], lngLat[1]]) as { readonly x?: unknown; readonly y?: unknown } | undefined;
      const x = point?.x, y = point?.y;
      if (this._map !== map || (kind === 'click' && (!isFiniteCoordinate(x) || !isFiniteCoordinate(y)))) return;
      const position = isFiniteCoordinate(x) && isFiniteCoordinate(y) ? { x, y } :
        { x: this.containerEl!.clientWidth / 2, y: this.containerEl!.clientHeight / 2 };
      this.handleMapInteraction(kind, { point: position, lngLat: { lng: lngLat[0], lat: lngLat[1] }, originalEvent }, 'keyboard');
    } catch { /* An unavailable centre does not produce a click. */ }
  }

  /** Container point and client coordinates of a native interaction point; the container centre
   *  stands in for a point the engine could not report. */
  private interactionPosition(point: unknown): LyraMapInteractionPosition {
    // Interactions only arrive from a constructed engine, which always has its container.
    const container = this.containerEl!, rect = container.getBoundingClientRect();
    let x = mapOwnValue(point, 'x'), y = mapOwnValue(point, 'y');
    if (!isFiniteCoordinate(x) || !isFiniteCoordinate(y)) { x = container.clientWidth / 2; y = container.clientHeight / 2; }
    const px = x as number, py = y as number;
    return { point: Object.freeze([px, py] as const), clientX: rect.left + container.clientLeft + px, clientY: rect.top + container.clientTop + py };
  }

  private dismissCoordinateMenu(): void {
    if (!this.coordinateTarget) return;
    this.coordinateTarget = undefined;
    this.coordinateWriting = false;
    this.coordinateFeedback = '';
  }

  private async openCoordinateMenu(target: LyraMapInteractionDetail): Promise<void> {
    let shown = false;
    try {
      await this.updateComplete;
      await loadLazyChildren('map', this.renderRoot);
      const menu = this.renderRoot.querySelector<HTMLElement & {
        updateComplete: Promise<boolean>;
        showAt(point: { x: number; y: number; contextElement: HTMLElement }, options: { returnFocusTo: HTMLElement }): void;
      }>('[data-coordinate-menu]');
      await menu?.updateComplete;
      if (this.coordinateTarget !== target || !this.coordinateMenu || !this.mapInteractionAllowed() || typeof menu?.showAt !== 'function') return;
      const canvas = this._map?.getCanvas();
      if (!canvas) return;
      menu.showAt({ x: target.clientX, y: target.clientY, contextElement: canvas }, { returnFocusTo: canvas });
      shown = true;
    } catch {
      // A menu that could not load or open is dismissed below like one that was superseded.
    } finally {
      // Never strand an unopened menu target: its `lr-after-hide` would never arrive.
      if (!shown && this.coordinateTarget === target) this.dismissCoordinateMenu();
    }
  }

  /** The private coordinate menu's lifecycle events are internal to the map. */
  private readonly stopCoordinateMenuEvent = (event: Event): void => { event.stopPropagation(); };

  private async copyMapCoordinates(target: LyraMapInteractionDetail): Promise<void> {
    if (this.coordinateWriting) return;
    this.coordinateWriting = true;
    const menu = this.renderRoot.querySelector<HTMLElement & { open: boolean }>('[data-coordinate-menu]');
    const accepted = (): boolean => !!menu?.open && this.coordinateMenu && this.isConnected &&
      this.coordinateTarget === target && !this.mapInteractionBlocked();
    // The copied text stays locale-neutral (dot decimals) so it pastes into any coordinate field;
    // longitude is wrapped into [-180, 180] after the camera has crossed a world copy.
    const lngLat = Object.freeze([wrapLongitude(target.lngLat[0]), target.lngLat[1]] as const);
    const text = `${lngLat[1].toFixed(6)}, ${lngLat[0].toFixed(6)}`;
    const outcome = await writeAcceptedClipboardText(this.ownerDocument.defaultView, text, accepted);
    if (!outcome || !accepted()) return;
    this.coordinateWriting = false;
    this.coordinateFeedback = this.localize(outcome.ok ? 'copiedToClipboard' : 'copyFailed');
    this.announcements.announcePolite(this.coordinateFeedback);
    this.emit('lr-map-coordinate-copy', Object.freeze({ lngLat, text, success: outcome.ok }));
  }

  /** The `anchorClosable` action: localized text, or an icon button named by the same string. */
  private renderAnchorClose(): TemplateResult {
    const onClick = (): void => { this.anchorController?.close('close-button'); };
    return this.anchorCloseAppearance === 'icon'
      ? html`<button type="button" part="anchor-close" data-appearance="icon" aria-label=${this.localize('close')} @click=${onClick}
          ><span part="anchor-close-icon" aria-hidden="true"><slot name="anchor-close-icon">${closeIcon()}</slot></span></button>`
      : html`<button type="button" part="anchor-close" @click=${onClick}>${this.localize('close')}</button>`;
  }

  private renderCoordinateMenu(target: LyraMapInteractionDetail): TemplateResult {
    const lng = wrapLongitude(target.lngLat[0]), lat = target.lngLat[1];
    const url = typeof this.mapsUrlTemplate === 'string' && safeDocumentNavigationUrl(this.mapsUrlTemplate
      .replaceAll('{lat}', lat.toFixed(6)).replaceAll('{lng}', lng.toFixed(6)));
    const format = getNumberFormat(this.effectiveLocale, { minimumFractionDigits: 6, maximumFractionDigits: 6 });
    const stop = this.stopCoordinateMenuEvent;
    return html`<lr-context-menu data-coordinate-menu exportparts="popup:coordinate-menu-popup" .strings=${this.strings}
      @lr-show=${stop} @lr-after-show=${stop} @lr-hide=${stop}
      @lr-after-hide=${(event: Event) => { event.stopPropagation(); if (this.coordinateTarget === target) this.dismissCoordinateMenu(); }}
      @lr-select=${(event: CustomEvent<{ item: HTMLElement }>) => {
        event.stopPropagation();
        if (event.detail.item.hasAttribute('data-copy-coordinates')) {
          event.preventDefault();
          void this.copyMapCoordinates(target);
        }
      }}>
      <lr-menu-item data-copy-coordinates>${this.coordinateFeedback || this.localize('mapCopyCoordinates', undefined, { lat: format.format(lat), lng: format.format(lng) })}</lr-menu-item>
      ${url ? html`<lr-menu-item href=${url} target="_blank" rel="noopener noreferrer">${this.localize('mapOpenInMaps')}</lr-menu-item>` : nothing}
    </lr-context-menu>`;
  }

  private handleMapInteraction(kind: 'click' | 'contextmenu' | 'mousemove' | 'inspect', event: { readonly point: unknown; readonly lngLat: unknown; readonly originalEvent?: unknown },
    trigger: 'pointer' | 'keyboard' = 'pointer'): void {
    const previous = this.coordinateTarget;
    try {
      this.dispatchMapInteraction(kind, event, trigger);
    } finally {
      if (previous && previous === this.coordinateTarget && (kind === 'click' || kind === 'contextmenu')) this.dismissCoordinateMenu();
    }
  }

  private interactionLookup(): MapInteractionLookup {
    const rules = this.interactions, dataLayers = this.committedDataLayers, externalLayers = this.committedExternalLayers;
    const cached = this.interactionLookupCache;
    if (cached && cached.rules === rules && cached.dataLayers === dataLayers && cached.externalLayers === externalLayers) return cached;
    const byLayer = new Map<string, AppliedMapInteraction>();
    for (const rule of rules) if (!byLayer.has(rule.layerId)) byLayer.set(rule.layerId, rule);
    // Data layers win over external layers for one source, matching their lookup order.
    const zoomBySource = new Map<string, { readonly minZoom: number; readonly maxZoom: number }>();
    for (const row of [...dataLayers, ...externalLayers]) if (!zoomBySource.has(row.sourceId)) zoomBySource.set(row.sourceId, row);
    const hitRules = Object.freeze(rules.map(({ layerId, owner, interactive, priority }) => ({ layerId, owner, interactive, priority })));
    return this.interactionLookupCache = Object.freeze({ rules, dataLayers, externalLayers, byLayer, hitRules, zoomBySource });
  }

  private dispatchMapInteraction(kind: 'click' | 'contextmenu' | 'mousemove' | 'inspect',
    event: { readonly point: unknown; readonly lngLat: unknown; readonly originalEvent?: unknown }, trigger: 'pointer' | 'keyboard'): void {
    const drawing = this.drawingController;
    if (kind === 'click' && trigger === 'pointer' && (this.suppressDrawingClick || drawing?.consumeClick())) { this.suppressDrawingClick = false; return; }
    if (drawing?.dispatching) return;
    if (this.queryingMap) { this.interactionQuery++; return; }
    if (!this.mapInteractionAllowed()) { this.hoverReadout.clear(); this.clearMapHover(); return; }
    const map = this._map!;
    const generation = this.interactionGeneration, query = ++this.interactionQuery, style = this.activeMapStyle;
    const current = (): boolean => this._map === map && generation === this.interactionGeneration && query === this.interactionQuery && style === this.activeMapStyle && this.mapInteractionAllowed();
    let lngLat: readonly [number, number] | undefined;
    let hit: LyraMapFeatureHit | undefined, rule: AppliedMapInteraction | undefined, raw: Feature | undefined;
    this.queryingMap = true;
    try {
      lngLat = mapCoordinates(mapOwnValue(event, 'lngLat'));
      if (!lngLat || !current()) { if (kind === 'mousemove') this.hoverReadout.clear(); return; }
      if (kind === 'click' && drawing?.active && !this.pickMode) { if (!drawing.editing) drawing.add(lngLat); return; }
      let features: unknown;
      const rules = this.interactions;
      const lookup = this.interactionLookup();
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
      if (result.status !== 'hit' && result.status !== 'none') { if (kind === 'mousemove') this.hoverReadout.clear(); return; }
      if (result.status === 'hit') {
        rule = rules === lookup.rules ? lookup.byLayer.get(result.hit.layerId) : rules.find(row => row.layerId === result.hit.layerId); if (!rule) return;
        const native = result.hit;
        const target = native.id === undefined ? undefined : this.stateRouter.resolve({ origin: rule.origin, source: rule.source, id: native.id, ...(rule.sourceLayer ? { sourceLayer: rule.sourceLayer } : {}) });
        hit = Object.freeze({ layerId: native.layerId, origin: rule.origin, source: rule.source, properties: native.properties,
          ...(native.id === undefined ? {} : { id: native.id }), ...(rule.sourceLayer ? { sourceLayer: rule.sourceLayer } : {}), ...(target ? { target } : {}) });
        raw = mapOwnValue(features, String(result.featureIndex)) as Feature | undefined;
      }
      if (!current()) return;
    } finally { this.queryingMap = false; }
    if (!lngLat) return;
    if (kind === 'mousemove' || kind === 'inspect') {
      const formatter = this.hoverFormatter, container = this.containerEl;
      if (formatter && container) {
        const point = mapOwnValue(event, 'point'), x = mapOwnValue(point, 'x'), y = mapOwnValue(point, 'y');
        if (!isFiniteCoordinate(x) || !isFiniteCoordinate(y)) this.hoverReadout.clear();
        else {
          const detail = Object.freeze({ lngLat: Object.freeze([wrapLongitude(lngLat[0]), lngLat[1]] as const),
            point: Object.freeze([x, y] as const), ...(hit ? { hit } : {}) });
          const readingCurrent = (): boolean => current() && this.hoverFormatter === formatter && this.containerEl === container;
          if (kind === 'inspect') this.hoverReadout.sample(container, formatter, detail, readingCurrent, true);
          else this.hoverReadout.queue(container, formatter, detail, readingCurrent);
        }
      }
      if (kind === 'inspect') return;
    }
    // The detached feature is built only for a detail that is dispatched, never per pointer move.
    const interaction = (): LyraMapInteractionDetail => Object.freeze({ lngLat, ...this.interactionPosition(mapOwnValue(event, 'point')),
      ...(hit ? { hit, feature: detachedMapFeature(raw, hit) } : {}) });
    if (kind === 'mousemove') {
      const key = hit ? JSON.stringify([hit.origin, hit.source, hit.sourceLayer ?? null, hit.layerId, hit.id === undefined ? ['anonymous', query] : ['id', hit.id]]) : undefined;
      if (key !== this.hovered?.key) {
        this.clearMapHover(); if (!current()) return;
        if (hit && key) { const detail = interaction(); this.hovered = { key, detail }; this.emit('lr-map-feature-enter', detail); }
      }
      if (current()) this.syncMapCursor(); return;
    }
    if (kind === 'contextmenu') {
      const detail = interaction();
      const request = this.emit('lr-map-contextmenu', detail, { cancelable: true });
      if (this.coordinateMenu && !request.defaultPrevented && current()) {
        const original = event.originalEvent as Event | undefined;
        original?.preventDefault?.();
        this.coordinateFeedback = '';
        this.coordinateWriting = false;
        this.coordinateTarget = detail;
        void this.openCoordinateMenu(detail);
      }
      return;
    }
    if (this.pickMode) { this.emit('lr-map-pick', Object.freeze({ ...interaction(), trigger: 'pointer' } satisfies LyraMapPickDetail)); return; }
    const clickToken = ++this.clusterZoomToken;
    const origin = rule?.cluster ? 'cluster' : rule?.origin;
    const choropleth = this.canonicalChoropleth;
    const noData = origin === 'choropleth' && choropleth?.noData !== undefined && typeof hit?.properties[choropleth.field] !== 'number';
    this.emit('lr-map-click', { lngLat, ...this.interactionPosition(mapOwnValue(event, 'point')), feature: raw, origin, sourceId: origin === 'choropleth' ? undefined : rule?.source,
      ...(rule?.sourceLayer ? { sourceLayer: rule.sourceLayer } : {}), ...(hit ? { hit, ...(hit.target ? { target: hit.target } : {}) } : {}), ...(noData ? { noData: true } : {}),
      ...(trigger === 'keyboard' ? { trigger } : {}) });
    if (origin === 'cluster' && rule && clickToken === this.clusterZoomToken && current()) this.zoomIntoCluster(rule.source, raw);
  }

  private cancelFeaturePreparation(): void {
    this.dismissCoordinateMenu();
    this.hoverReadout.clear();
    this.retainedOverlayInteractions = false;
    this.interactionGeneration++; this.featureStates?.cancel(); this.clearMapHover();
    this.ownedFeatures?.cancel();
    this.externalFeatures?.cancel();
    this.finishFeatureWork?.();
    this.finishFeatureWork = undefined;
    this.featureGeneration += 1;
    this.featureAbort?.abort();
    this.featureAbort = undefined;
    this.preparingFeatures = false;
  }

  /** Source specifications and only the layer families this component is about to render. */
  private generatedFeatureRequirements(): LyraMapFeatureRequirements {
    const sources: Record<string, unknown> = {};
    const layers: { id: string; type: string; source: string }[] = [];
    const add = (source: string, types: readonly string[]): void => {
      for (const [index, type] of types.entries()) layers.push({ id: `${source}-${type}-${index}`, type, source });
    };
    const choropleth = this.canonicalChoropleth;
    if (choropleth) {
      sources['choropleth'] = { type: 'geojson', data: choropleth.geojson };
      if (choropleth.stops.length) add('choropleth', choropleth.noData?.strokeColor && (choropleth.noData.strokeWidth ?? 0) > 0 ? ['fill', 'line'] : ['fill']);
    }
    for (const [index, layer] of this.canonicalDataLayers.entries()) {
      const source = `data-${index}`;
      const cluster = layer.cluster;
      sources[source] = { type: 'geojson', data: layer.geojson,
        ...(cluster ? { cluster: true, clusterRadius: cluster.radius, clusterMaxZoom: cluster.maxZoom } : {}),
      };
      if (layer.kind === 'heatmap') add(source, ['heatmap']);
      else {
        add(source, cluster ? ['circle'] : ['fill', 'line', 'circle']);
        if (layer.label || layer.point?.image || (cluster && this.styleProvidesGlyphs()) || (layer.point?.iconField && layer.point.icons.length)) {
          add(source, ['symbol']);
        }
      }
    }
    return { sources, layers };
  }

  private externalSourceEffects?: MapExternalSourceEffects;

  private externalLayerInput(build: typeof buildMapExternalLayers | undefined, owned: MapOwnedOverlaySnapshot, identities: MapLayerIdentityDraft): ReturnType<typeof buildMapExternalLayers> {
    if (identities.externalStyle !== this._styleGeneration) {
      identities.externalStyle = this._styleGeneration;
      identities.external.clear();
    }
    if (!build) return { sources: [], layers: [], hits: new Map() };
    const reserved = new Set([...owned.sources.map(source => source.id), ...owned.layers.map(layer => layer.layer.id)]);
    const available = (id: string, retained: boolean): boolean => !reserved.has(id) &&
      !reserved.has(`${id}-render`) && !reserved.has(`${id}-label`) && !reserved.has(`${id}-hit`) && !reserved.has(`${id}-hit-source`) &&
      ((!this._map?.getSource(`${id}-hit-source`) && !this._map?.getLayer(`${id}-hit`)) || this.externalFeatures?.ownsLayer(`${id}-hit`) === true) &&
      (retained || (!this._map?.getSource(id) && !this._map?.getLayer(`${id}-render`) && !this._map?.getLayer(`${id}-label`)));
    return build(this._canonicalExternalLayers, {
      nativeId: row => {
        const previous = identities.external.get(row.sourceId);
        if (previous && available(previous, this.externalFeatures?.ownsLayer(`${previous}-render`) === true)) return previous;
        for (let index = 0; index < 512; index++) {
          const id = `lr-external-layer-${identities.nextExternal++}`;
          if (!available(id, false)) continue;
          identities.external.set(row.sourceId, id); return id;
        }
        throw new Error('Map source identity is unavailable.');
      },
      color: value => resolvedLayerColor(this, value, 'accent'),
      styleColor: value => {
        const color = resolvedMapPaintColor(this, value, true);
        if (!color) throw new Error('Map color could not be resolved.');
        return color;
      }, hidden: new Set(this.hiddenCategories),
      glyphs: this.styleProvidesGlyphs(), mutedOpacity: this.hiddenOpacity,
    });
  }

  /** A shared logical view; native resource registries continue owning all mutations. */
  private dataLayerOrderGroups(owned: MapOwnedOverlaySnapshot, external: ReturnType<typeof buildMapExternalLayers>, identities: MapLayerIdentityDraft): readonly MapLayerOrderGroup[] {
    const groups: MapLayerOrderGroup[] = [];
    for (const row of this.canonicalDataLayers) {
      const native = this.resolveDataLayerSourceId(row, identities);
      const suffixes = row.kind === 'heatmap' ? ['-heatmap'] : row.cluster
        ? ['-cluster', ...(this.styleProvidesGlyphs() ? ['-cluster-count'] : []), '-circle'] : ['-fill', '-line', '-circle'];
      if (row.kind !== 'heatmap' && row.point?.iconField && row.point.icons.length) suffixes.push('-point-icon');
      if (row.point?.image) suffixes.push('-point-image');
      if (row.label) suffixes.push('-label');
      groups.push({ id: row.sourceId, layerIds: suffixes.map(suffix => `${native}${suffix}`), ...(row.before ? { before: row.before } : {}) });
    }
    for (const row of this._canonicalExternalLayers) {
      const source = identities.external.get(row.sourceId);
      const layerIds = external.layers.filter(entry => entry.layer['source'] === source || entry.layer['source'] === `${source}-hit-source`).map(entry => entry.layer.id);
      groups.push({ id: row.sourceId, layerIds, ...(row.before ? { before: row.before } : {}) });
    }
    for (const entry of owned.layers) groups.push({ id: entry.layer.id, layerIds: [entry.layer.id], ...(entry.before ? { before: entry.before } : {}) });
    return groups;
  }

  private nativeLayerOrder(map: MapLibreMapCapability): string[] {
    const layers = mapOwnValue(map.getStyle?.(), 'layers');
    if (!Array.isArray(layers)) return [];
    return layers.map(layer => mapOwnValue(layer, 'id')).filter((id): id is string => typeof id === 'string');
  }

  private applyDataLayerOrder(groups: readonly MapLayerOrderGroup[], current: () => boolean, basemap?: MapBasemapOrderDraft): void {
    const map = this._map;
    if (!map || !current()) return;
    const original = this.nativeLayerOrder(map);
    if (!current()) return;
    const present = new Set(original);
    const active = groups.map(group => ({ ...group, layerIds: group.layerIds.filter(id => present.has(id)) })).filter(group => group.layerIds.length);
    const runtime = loadMapOwnedFeatureRuntime.loaded;
    if (!runtime) throw new Error('Map layer order is unavailable.');
    const plan = basemap ? basemap.plan(original, active) : runtime.planMapLayerOrder(original, active);
    if (!plan.valid || plan.operations.some(operation => operation.kind !== 'move') || plan.operations.length && !map.moveLayer) {
      throw new Error('Map layer order is unavailable.');
    }
    if (!basemap) {
      // Keep the established owned-only path: no per-move serialization of the native style.
      try {
        for (const operation of plan.operations) {
          if (!current()) return;
          map.moveLayer!(operation.id, operation.before);
          if (!current()) return;
        }
      } catch (error) {
        const members = new Set(active.flatMap(group => group.layerIds));
        for (let index = original.length - 1; index >= 0; index--) {
          if (!current()) break;
          const id = original[index]!;
          if (!members.has(id)) continue;
          try { map.moveLayer!(id, original[index + 1]); } catch { break; }
        }
        throw error;
      }
      return;
    }
    const sameOrder = (left: readonly string[], right: readonly string[]) => left.length === right.length && left.every((id, index) => id === right[index]);
    const advance = (order: string[], operation: (typeof plan.operations)[number]): void => {
      order.splice(order.indexOf(operation.id), 1);
      order.splice(operation.before === undefined ? order.length : order.indexOf(operation.before), 0, operation.id);
    };
    let attempted = 0;
    try {
      for (const operation of plan.operations) {
        if (!current()) return;
        attempted += 1;
        map.moveLayer!(operation.id, operation.before);
        if (!current()) return;
      }
      // One whole-style read for successful application, independent of the number of moves.
      const shown = this.nativeLayerOrder(map);
      if (!current()) return;
      if (!sameOrder(shown, plan.order)) throw new Error('Map layer order was not applied.');
      basemap.commit(plan.order);
    } catch (error) {
      if (!current()) throw error;
      const shown = this.nativeLayerOrder(map);
      if (!current()) throw error;
      // A throwing/no-op setter can leave a completed prefix. An unrecognized native order is
      // another writer's observable change: leave it intact rather than guessing a rollback.
      const prefix = [...original];
      let rollbackSafe = sameOrder(shown, prefix);
      for (const operation of plan.operations.slice(0, attempted)) {
        advance(prefix, operation);
        rollbackSafe ||= sameOrder(shown, prefix);
      }
      const members = new Set(plan.operations.slice(0, attempted).map(operation => operation.id));
      for (let index = original.length - 1; rollbackSafe && index >= 0; index--) {
        if (!current()) break;
        const id = original[index]!;
        if (!members.has(id)) continue;
        const live = this.nativeLayerOrder(map);
        if (!current() || !live.includes(id)) break;
        const before = original.slice(index + 1).find(value => live.includes(value));
        const restored = live.filter(value => value !== id);
        restored.splice(before === undefined ? restored.length : restored.indexOf(before), 0, id);
        try { map.moveLayer!(id, before); } catch { break; }
        if (!current() || !sameOrder(this.nativeLayerOrder(map), restored)) break;
      }
      throw error;
    }
  }

  private reconcileGeneratedLayers(): Promise<void> {
    const map = this._map;
    if (!map || !this._styleLoaded) return Promise.resolve();
    // Generated rows, the choropleth and owned resources commit together, so all of them wait
    // for a projection runtime still loading; its arrival schedules this reconciliation again.
    if (this.dataLayerRuntimePending()) return Promise.resolve();
    // A corrected sibling input can make a rejected mixed proposal valid without changing rows.
    if (this.dataLayerIssue || this.pendingDataLayerIssue) this._canonicalDataLayersSource = UNPROJECTED_MAP_VALUE;
    this.cancelFeaturePreparation();
    if (this._map !== map || !this.isConnected) return Promise.resolve();
    this.readiness.invalidate();
    let finish!: () => void;
    const work = new Promise<void>(resolve => { finish = resolve; });
    this.featureWork = work;
    this.finishFeatureWork = finish;
    const generation = this.featureGeneration;
    const connection = this._connectGeneration;
    const styleGeneration = this._styleGeneration;
    const style = this.activeMapStyle;
    const dataLayers = this.dataLayers;
    const choropleth = this.choropleth;
    const { overlays, images, styleOverrides } = this.ownedOverlayInput();
    const imageProvider = this.imageProvider;
    const hiddenCategories = this.hiddenCategories;
    const interactiveBasemapLayers = this.interactiveBasemapLayers;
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
      geojson: new Map(this.plannedDataLayerIds), external: new Map(this.externalSourceIds),
      nextGeojson: this._nextDataLayerId, nextExternal: this.externalIdCounter, externalStyle: this.externalIdStyle,
    };
    const controller = new AbortController();
    this.featureAbort = controller;
    this.preparingFeatures = true;
    const current = (): boolean => this.isConnected && this._map === map &&
      generation === this.featureGeneration && connection === this._connectGeneration &&
      styleGeneration === this._styleGeneration && style === this.activeMapStyle &&
      dataLayers === this.dataLayers && choropleth === this.choropleth &&
      this.sameOwnedOverlayInput(overlays, images, styleOverrides) && imageProvider === this.imageProvider &&
      interactiveBasemapLayers === this.interactiveBasemapLayers &&
      ((!externalInput?.sources.length && !this.externalFeatureWorkStarted) || hiddenCategories === this.hiddenCategories);
    const apply = (): void => {
      if (!current() || controller.signal.aborted) return;
      mutationStarted = true;
      this.plannedDataLayerIds.clear(); for (const [key, value] of identities.geojson) this.plannedDataLayerIds.set(key, value);
      this.externalSourceIds.clear(); for (const [key, value] of identities.external) this.externalSourceIds.set(key, value);
      this._nextDataLayerId = identities.nextGeojson; this.externalIdCounter = identities.nextExternal; this.externalIdStyle = identities.externalStyle;
      this.prepareStateRetirement(ownedInput.overlays as MapOwnedOverlaySnapshot);
      if (!current() || controller.signal.aborted) return;
      const next = this.canonicalChoropleth;
      const nextId = next ? this.resolveChoroplethSourceId(next.sourceId) : undefined;
      if (this._appliedChoroplethSourceId && this._appliedChoroplethSourceId !== nextId) this.removeChoropleth();
      // Rebuilds retain the original paint order: generated overlays sit above the choropleth.
      if (!this.withMapPaintBatch(() => {
        if (this.rebuildGeneratedLayers) {
          this.applyChoropleth();
          this.applyDataLayers(current);
          this.rebuildGeneratedLayers = false;
        } else {
          this.applyDataLayers(current);
          this.applyChoropleth();
        }
      })) return;
      const complete = (): void => {
        if (!current() || controller.signal.aborted) return;
        if (orderGroups) { this.applyDataLayerOrder(orderGroups, current, basemapOrderDraft); if (!current()) return; this.groupOrderActive = retainGroupOrder; }
        if (!current()) return;
        this.committedDataLayers = this._canonicalDataLayers;
        this.committedExternalLayers = this._canonicalExternalLayers;
        this.setDataLayerIssue(false);
        this.configureMapInteractions(ownedInput.overlays as MapOwnedOverlaySnapshot, externalInput);
        if (!current() || controller.signal.aborted) return;
        this.replayFeatureStates(map, current, controller.signal);
        if (!current() || controller.signal.aborted) return;
        this.featureAbort = undefined;
        this.preparingFeatures = false;
        this.retainedOverlayInteractions = false;
        this.committedInteractionInputs = interactionInputs;
        this.syncDrawing(); this.syncMapCursor();
        if (this.pendingDrawingTheme && current()) {
          this.pendingDrawingTheme = false;
          this.drawingController?.repaint();
        }
        if (!current()) return;
        this.flushMapLoad(map);
        finish();
        this.readiness.check();
      };
      finishApplication = complete;
      const completeResources = (): void => { if (preparedExternal) settleApplication?.(); else complete(); };
      // Default optional inputs preserve the native peer's synchronous generated-layer contract.
      // Once resources have been requested, even an empty snapshot must reconcile their removal.
      const admittedOverlays = ownedInput.overlays as { readonly sources: readonly unknown[]; readonly layers: readonly unknown[] };
      if (!this.optionalFeatureWorkStarted && !this.externalFeatureWorkStarted && externalInput.sources.length === 0 && admittedOverlays.sources.length === 0 && admittedOverlays.layers.length === 0 &&
        (ownedInput.images as readonly unknown[]).length === 0 && (ownedInput.styleOverrides as readonly unknown[]).length === 0) {
        try { complete(); } catch { fail(); } return;
      }
      this.optionalFeatureWorkStarted = true;
      const failure = (): void => {
        if (preparedExternal) rejectApplication?.();
        else if (current() && !controller.signal.aborted) fail();
      };
      const external = this.externalFeatureWorkStarted || externalInput.sources.length > 0;
      if (external) this.externalFeatureWorkStarted = true;
      // Native resource ownership loads on demand, inside this same feature transaction.
      const reconcileOwned = ({ MapOwnedFeatures }: NonNullable<typeof loadMapOwnedFeatureRuntime.loaded>): void => {
        if (!current() || controller.signal.aborted) return;
        const owned = this.ownedFeatures ??= new MapOwnedFeatures();
        const applyOwned = (): Promise<void> => owned.reconcile(map, styleGeneration, ownedInput, {
          owner: this, signal: controller.signal, isCurrent: current,
          beforeSourceChange: change => { this.featureStates?.refreshNative('overlay', change.id); },
          isGeneratedLayer: id => this.externalFeatures?.ownsLayer(id) === true || id === this._appliedFillLayerId || id === this.noDataOutlineId || [...this._appliedDataLayerIds.values()]
            .some(sourceId => DATA_LAYER_SUFFIXES.some(suffix => id === `${sourceId}${suffix}`)),
          resolve: (value, property) => this.resolveStyleOverride(value, property),
          styleLayers: () => this._styleLayers,
        });
        if (external) {
          const applyExternal = (): Promise<void> => (this.externalFeatures ??= new MapOwnedFeatures()).reconcile(map, styleGeneration,
            { overlays: { sources: externalInput.sources, layers: externalInput.layers }, images: [], styleOverrides: [] }, {
            owner: this, signal: controller.signal, isCurrent: current, isGeneratedLayer: () => false,
            beforeSourceChange: change => { this.featureStates?.refreshNative('data-layer', change.id); },
            resolve: value => value,
          });
          const iconSymbols = this._canonicalExternalLayers.some(row => Boolean(row.style?.iconIds.length));
          const run = iconSymbols
            ? applyOwned().then(() => current() && !controller.signal.aborted ? applyExternal() : undefined)
            : applyExternal().then(() => current() && !controller.signal.aborted ? applyOwned() : undefined);
          void run.then(completeResources).catch(failure);
        } else void applyOwned().then(completeResources).catch(failure);
      };
      const runtime = loadMapOwnedFeatureRuntime.loaded;
      if (runtime) reconcileOwned(runtime);
      else void loadMapOwnedFeatureRuntime().then(reconcileOwned).catch(failure);
    };
    const fail = (): void => {
      if (!current()) return;
      this.preparingFeatures = false;
      this.retainedOverlayInteractions = false;
      finish();
      if (!mutationStarted && this.mapLoadEmitted && !this.pendingMapLoad) {
        this._canonicalDataLayers = this.committedDataLayers;
        this._canonicalExternalLayers = this.committedExternalLayers;
        this.setDataLayerIssue(true);
        this.readiness.check();
        return;
      }
      this.readiness.fail();
      if (!this.mapLoadEmitted || this.pendingMapLoad) { this.failInitialization('initialization-failed'); return; }
      this.scheduleAfterUpdate(() => {
        if (current()) this.failInitialization('initialization-failed');
      }, `map-feature-failure-${generation}`);
    };
    const begin = (input: MapOwnedFeatureInput): void => {
      this.syncPaintTheme();
      if (!current() || controller.signal.aborted) { finish(); return; }
      const runtime = loadMapOwnedFeatureRuntime.loaded;
      const owned = runtime ? runtime.resolveMapOwnedOverlayPaint(input.overlays as MapOwnedOverlaySnapshot,
        (value, property) => this.resolveStyleOverride(value, property)) : input.overlays as MapOwnedOverlaySnapshot;
      ownedInput = { ...input, overlays: owned };
      // Allocate namespaces only in this transaction; rejected proposals cannot retarget accepted state.
      const reserved = new Set([...owned.sources.map(source => source.id), ...owned.layers.map(entry => entry.layer.id)]);
      for (const row of this.canonicalDataLayers) {
        const id = this.resolveDataLayerSourceId(row, identities);
        if (reserved.has(id) || DATA_LAYER_SUFFIXES.some(suffix => reserved.has(`${id}${suffix}`))) throw new Error('Map resource identity conflicts.');
      }
      externalInput = this.externalLayerInput(runtime?.buildMapExternalLayers, owned, identities);
      if (!current() || controller.signal.aborted) { finish(); return; }
      const overrideOrders = (ownedInput.styleOverrides as readonly LyraMapStyleOverride[]).some(entry => entry.before !== undefined);
      retainGroupOrder = overrideOrders || this.canonicalDataLayers.some(row => row.before !== undefined) ||
        this._canonicalExternalLayers.some(row => row.before !== undefined) || owned.layers.some(row => row.before !== undefined);
      if (this.groupOrderActive || retainGroupOrder) {
        if (!runtime || typeof map.getStyle !== 'function' || typeof map.moveLayer !== 'function') throw new Error('Map layer order is unavailable.');
        orderGroups = this.dataLayerOrderGroups(owned, externalInput, identities);
        if (overrideOrders || this.basemapOrder?.active) {
          const owner = this.basemapOrder ??= new runtime.MapBasemapOrder();
          const generated = new Set(orderGroups.flatMap(group => group.layerIds));
          basemapOrderDraft = owner.stage(this.nativeLayerOrder(map), ownedInput.styleOverrides as readonly LyraMapStyleOverride[], this._styleLayers,
            id => generated.has(id) || id === this._appliedFillLayerId || id === this.noDataOutlineId || this.ownedFeatures?.ownsLayer(id) === true ||
              this.externalFeatures?.ownsLayer(id) === true || this.drawingController?.ownsLayer(id) === true);
        }
        const planned = basemapOrderDraft ? basemapOrderDraft.plan(this.nativeLayerOrder(map), orderGroups)
          : runtime.planMapLayerOrder(this.nativeLayerOrder(map), orderGroups);
        if (!planned.valid) throw new Error('Map layer order is invalid.');
        if (DEV_DIAGNOSTICS && planned.diagnostics.some(issue => issue.code === 'missing-anchor')) devWarnOnce('lyra-map-missing-layer-anchor', `<${this.localName}>: a missing layer anchor appends its group.`);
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
        if (this.canonicalDataLayers.some(row => row.placementRequested) && typeof map.setLayerZoomRange !== 'function') {
          throw new Error('Map layer bounds are unavailable.');
        }
        const retainInteractions = this.committedInteractionInputs?.every((input, index) => input === interactionInputs[index]) === true &&
          this.ownedFeatures?.canRetainInteractions(map, styleGeneration, ownedInput.overlays as MapOwnedOverlaySnapshot) === true;
        if (!current() || controller.signal.aborted) return;
        this.retainedOverlayInteractions = retainInteractions;
      };
      const prepare = (): Promise<void> | undefined => {
        if (!current() || controller.signal.aborted || typeof map.prepareFeatures !== 'function') return;
        const requirements = this.generatedFeatureRequirements();
        const signature = JSON.stringify([
          Object.values(requirements.sources ?? {}).map(source => (source as { type: string; cluster?: boolean }).type),
          (requirements.layers ?? []).map(layer => (layer as { type: string }).type),
        ]);
        if (signature === this.preparedFeatureSignature) return;
        return map.prepareFeatures(requirements, { signal: controller.signal }).then(() => {
          if (current() && !controller.signal.aborted) this.preparedFeatureSignature = signature;
        });
      };
      if (externalInput.sources.length || this.externalFeatureWorkStarted) {
        if (!runtime) throw new Error('Map resources are unavailable.');
        const effects = this.externalSourceEffects ??= new runtime.MapExternalSourceEffects();
        const revisions = new Map(this._canonicalExternalLayers.filter(row => row.kind === 'canvas').map(row =>
          [identities.external.get(row.sourceId)!, row.redrawRevision ?? 0] as const));
        const live = () => this.isConnected && this._map === map && this._styleGeneration === styleGeneration &&
          this._connectGeneration === connection && this.activeMapStyle === style;
        void effects.reconcile(map, styleGeneration, externalInput.sources, revisions, {
          owner: this, signal: controller.signal, isCurrent: current, isLive: live,
          canPauseCanvas: id => {
            void this.canonicalDataLayers;
            return !this.invalidDataLayerModel && this._canonicalExternalLayers.some(row =>
              row.kind === 'canvas' && this.externalSourceIds.get(row.sourceId) === id && row.source['animate'] === false);
          },
          retire: () => { if (live()) this.failInitialization('initialization-failed'); },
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
      const geojson = this.canonicalDataLayers;
      if (this.invalidDataLayerModel || this.dataLayerRuntimeUnavailable() || geojson.some(layer => layer.invalidLabel) ||
        (geojson.some(layer => layer.label !== undefined) && !this.styleProvidesGlyphs())) throw new Error('Map labels or sources are unavailable.');
      // Empty defaults stay synchronous; other resources and basemap opt-ins are admitted by the
      // ownership runtime, loaded once on demand inside this same feature transaction.
      const runtime = loadMapOwnedFeatureRuntime.loaded;
      if (runtime) begin(runtime.snapshotMapOwnedFeatureInput({ overlays, images, styleOverrides }));
      else if (!this._canonicalExternalLayers.length && !this.groupOrderActive && !geojson.some(layer => layer.before !== undefined) &&
        !ownedFeaturesRequested(overlays, images, styleOverrides) && !projectMapBasemapInteractions(interactiveBasemapLayers)?.length) begin(NO_OWNED_FEATURES);
      else void loadMapOwnedFeatureRuntime().then(loaded => {
        if (current() && !controller.signal.aborted) begin(loaded.snapshotMapOwnedFeatureInput({ overlays, images, styleOverrides }));
      }).catch(fail);
    } catch { fail(); }
    return work;
  }

  private resolveStyleOverride(value: LyraMapStyleValue, property: string): LyraMapStyleValue {
    if (!/(?:-color|-gradient)$/u.test(property)) return value;
    const resolve = (entry: LyraMapStyleValue): LyraMapStyleValue => {
      if (typeof entry === 'string' && THEME_PAINT_COLOR.test(entry)) {
        // Engines parse only sRGB notations, so tokens and modern color functions resolve against
        // this host and convert to sRGB; the theme watcher re-resolves them after a theme change.
        const color = resolvedMapPaintColor(this, entry, true);
        if (!color) throw new Error('Map color could not be resolved.');
        return color;
      }
      if (Array.isArray(entry)) return entry[0] === 'literal' ? entry : entry.map(resolve);
      if (entry !== null && typeof entry === 'object') return Object.fromEntries(
        Object.entries(entry).map(([key, child]) => [key, resolve(child as LyraMapStyleValue)]),
      );
      return entry;
    };
    return resolve(value);
  }

  private appliedChoroplethPaintKey?: string;
  private applyChoropleth(): void {
    if (!this._map) return;
    this.syncPaintTheme();
    const choropleth = this.canonicalChoropleth;
    if (!choropleth) {
      this.removeChoropleth();
      return;
    }
    const { geojson, geojsonProjection, stops } = choropleth;
    const sourceId = this.resolveChoroplethSourceId(choropleth.sourceId, Boolean(choropleth.noData?.strokeColor && choropleth.noData.strokeWidth));
    const fillLayerId = `${sourceId}-fill`;

    if (this._appliedChoroplethSourceId && this._appliedChoroplethSourceId !== sourceId) {
      this.removeChoropleth();
    }

    warnOnUntileableProperties(geojsonProjection, 'choropleth');
    const existingSource = this._map.getSource(sourceId) as MapLibreGeoJsonSource | undefined;
    if (existingSource) {
      // Re-apply the data even if the color expression below ends up skipped:
      // `geojson` may have changed even though `sourceId`/`stops` didn't.
      this.pushGeoJson(existingSource, sourceId, geojson, geojsonProjection);
    } else {
      // No `promoteId` -- maplibre-gl falls back to its own default id
      // resolution (the standard top-level GeoJSON `Feature.id`, when
      // present). A hardcoded `promoteId: 'id'` here would instead require
      // every feature to *also* duplicate its id inside `properties.id`,
      // silently discarding the real top-level `id` otherwise and breaking
      // `feature.id` on `lr-map-click` for the common case. Nothing in this
      // component actually needs feature-state promotion today; if that's
      // added later it should be driven by an explicit, documented
      // `LyraMapChoroplethLayer` option (e.g. `idField`), not a silent default.
      this._map.addSource(sourceId, { type: 'geojson', data: geojson });
      this._appliedGeoJson.set(sourceId, geojsonProjection);
    }
    this._appliedChoroplethSourceId = sourceId;

    // An `interpolate` expression needs at least one [value, color] stop pair
    // -- maplibre-gl's own expression parser requires it and otherwise fires a
    // silently-ignored ErrorEvent instead of throwing (`addLayer`/
    // `setPaintProperty` just no-op), so an empty `stops` would otherwise
    // "succeed" here without ever creating/updating the fill layer, and every
    // later update (valid `stops`, same `sourceId`) would find `existingSource`
    // and wrongly assume `setPaintProperty` has a real layer to target. Bail
    // before touching the layer at all and leave whatever fill layer already
    // exists (if any) untouched until `stops` is non-empty again.
    if (stops.length === 0) return;

    const {geojson: _geojson, geojsonProjection: _projection, ...paint} = choropleth;
    const paintKey = JSON.stringify(paint);
    if (this.appliedChoroplethPaintKey === paintKey && this._map.getLayer(fillLayerId)) return;
    const colorExpr = this.choroplethColorExpression(choropleth);
    const outlineExpr = this.choroplethOutlineExpression(choropleth, colorExpr);
    if (this._map.getLayer(fillLayerId)) {
      this.setMapPaint(fillLayerId, 'fill-color', colorExpr as never);
      this.setMapPaint(fillLayerId, 'fill-opacity', this.fillOpacity);
      this.setMapPaint(fillLayerId, 'fill-outline-color', (outlineExpr ?? null) as never);
    } else {
      this._map.addLayer({
        id: fillLayerId,
        type: 'fill',
        source: sourceId,
        paint: {
          'fill-color': colorExpr as never,
          'fill-opacity': this.fillOpacity,
          ...(outlineExpr ? { 'fill-outline-color': outlineExpr as never } : {}),
        },
      });
    }
    this.syncNoDataOutline(choropleth, sourceId);
    this.appliedChoroplethPaintKey = paintKey;
    this._appliedFillLayerId = fillLayerId;
  }

  private choroplethColorExpression(choropleth: CanonicalMapChoropleth): unknown[] {
    const { field, stops } = choropleth;
    // `['step', input, base, threshold, color, …]` -- discrete bands, not a ramp. The base output
    // (values below the first threshold) defaults to the first stop's own color, so a legend whose
    // first band starts at the data minimum needs no extra configuration.
    const resolvedStops = stops.map(
      ([value, color]) => [value, resolvedLayerColor(this, color, undefined)] as const,
    );
    let colorExpr: unknown[];
    if (choropleth.interpolation === 'step') {
      const base =
        choropleth.stepBaseColor
          ? resolvedLayerColor(this, choropleth.stepBaseColor, undefined)
          : resolvedStops[0]![1];
      colorExpr = ['step', ['get', field], base];
      for (const [value, color] of resolvedStops) colorExpr.push(value, color);
    } else {
      // `stops` stay in the data's own units under either interpolation, so a consumer never has to
      // pre-transform values to log10 and then hand-relabel the legend back into real units.
      const interpolationExpr =
        choropleth.interpolation === 'logarithmic'
          ? ['exponential', CHOROPLETH_LOG_INTERPOLATION_BASE]
          : ['linear'];
      colorExpr = ['interpolate', interpolationExpr, ['get', field]];
      for (const [value, color] of resolvedStops) colorExpr.push(value, color);
    }

    // A feature whose value is missing, null or not a number would make the expression above fail
    // to evaluate and go unpainted, so an authored no-data paint takes those features instead.
    const noData = choropleth.noData;
    if (!noData) return colorExpr;
    return ['case', choroplethHasValueExpression(field), colorExpr, this.choroplethNoDataColor(noData)];
  }

  private choroplethNoDataColor(noData: CanonicalChoroplethNoData): string {
    return resolvedLayerColor(this, noData.color, 'neutral');
  }

  /** Outline paint, or `undefined` when no-data features have no distinct outline. */
  private choroplethOutlineExpression(
    choropleth: CanonicalMapChoropleth,
    colorExpr: unknown[],
  ): unknown[] | undefined {
    if (choropleth.noData?.strokeWidth !== undefined) return undefined;
    const stroke = choropleth.noData?.strokeColor;
    if (!stroke) return undefined;
    const resolved = resolvedMapPaintColor(this, stroke, true);
    if (!resolved) return undefined;
    // Other features keep MapLibre's default outline, which is their own fill color.
    return ['case', choroplethHasValueExpression(choropleth.field), colorExpr, resolved];
  }

  private syncNoDataOutline(choropleth: CanonicalMapChoropleth, sourceId: string): void {
    const map = this._map;
    if (!map) return;
    const { strokeWidth, strokeColor } = choropleth.noData ?? {};
    const color = strokeWidth && strokeColor ? resolvedMapPaintColor(this, strokeColor, true) : undefined;
    if (this.noDataOutlineId && (!color || this.noDataOutlineField !== choropleth.field)) {
      if (map.getLayer(this.noDataOutlineId)) this.removeMapLayer(this.noDataOutlineId);
      this.noDataOutlineId = undefined;
    }
    if (!color || !strokeWidth) return;
    const id = `${sourceId}-no-data-outline`;
    if (this.noDataOutlineId === id && map.getLayer(id)) {
      this.setMapPaint(id, 'line-color', color);
      this.setMapPaint(id, 'line-width', strokeWidth);
      return;
    }
    const order = this.nativeLayerOrder(map);
    const fill = order.indexOf(`${sourceId}-fill`);
    map.addLayer({ id, type: 'line', source: sourceId,
      filter: ['all', ['==', ['geometry-type'], 'Polygon'], ['!', choroplethHasValueExpression(choropleth.field)]] as never,
      paint: { 'line-color': color, 'line-width': strokeWidth, 'line-opacity': 1 },
    }, fill < 0 ? undefined : order[fill + 1]);
    this.noDataOutlineId = id;
    this.noDataOutlineField = choropleth.field;
  }

  /**
   * Keeps the choropleth out of caller-controlled data-layer and existing native resource
   * namespaces, including registered overlays. Its own applied IDs remain reusable. Repeatedly
   * prefixing is intentional: a consumer may legitimately supply both `shared` and
   * `lr-choropleth-shared`, so a single conditional prefix is not sufficient.
   */
  private resolveChoroplethSourceId(sourceId: string, withOutline = false): string {
    const dataSourceIds = new Set(this.canonicalDataLayers.map((layer) => layer.sourceId));
    let resolved = sourceId;
    for (let attempt = 0; attempt < 512; attempt += 1) {
      const sourceTaken = resolved !== this._appliedChoroplethSourceId && Boolean(this._map?.getSource(resolved));
      const fillId = `${resolved}-fill`;
      const fillTaken = fillId !== this._appliedFillLayerId && Boolean(this._map?.getLayer(fillId));
      const outline = `${resolved}-no-data-outline`;
      const outlineTaken = withOutline && outline !== this.noDataOutlineId && Boolean(this._map?.getLayer(outline));
      if (!dataSourceIds.has(resolved) && !sourceTaken && !fillTaken && !outlineTaken) return resolved;
      resolved = `lr-choropleth-${resolved}`;
    }
    throw new Error('Map source namespace is unavailable.');
  }

  /** Removes whatever choropleth layer/source is currently applied, if any. */
  private removeChoropleth(): void {
    if (!this._map || !this._appliedChoroplethSourceId) return;
    this.featureStates?.refreshNative('choropleth', this._appliedChoroplethSourceId);
    if (this.noDataOutlineId && this._map.getLayer(this.noDataOutlineId)) this.removeMapLayer(this.noDataOutlineId);
    if (this._appliedFillLayerId && this._map.getLayer(this._appliedFillLayerId)) {
      this.removeMapLayer(this._appliedFillLayerId);
    }
    if (this._map.getSource(this._appliedChoroplethSourceId)) {
      this._map.removeSource(this._appliedChoroplethSourceId);
    }
    // Forget the tracked GeoJSON too: a re-added source starts from whatever `addSource` was given,
    // so diffing a later update against the torn-down source's data would skip real changes.
    this._appliedGeoJson.delete(this._appliedChoroplethSourceId);
    this._appliedChoroplethSourceId = undefined;
    this._appliedFillLayerId = undefined;
    this.noDataOutlineId = undefined;
    this.appliedChoroplethPaintKey = undefined;
  }

  /**
   * Applies every `dataLayers` entry as a GeoJSON source plus fill/line/circle
   * layers, reusing an existing source/layer in place (via `setData()`/
   * `setPaintProperty()`) when its id is already applied, and removing any
   * previously-applied id no longer present in `dataLayers` -- mirrors
   * `applyChoropleth()`'s add-or-update-in-place pattern above.
   */
  private readonly appliedLayerPaintKeys = new Map<string, string>();

  private readonly appliedRowRanges = new Map<string, string>();

  private applyDataLayers(transactionCurrent?: () => boolean): void {
    if (!this._map) return;
    const map = this._map, dataLayers = this.dataLayers, style = this.activeMapStyle, generation = this.featureGeneration;
    const current = transactionCurrent ?? (() => this.isConnected && this._map === map && dataLayers === this.dataLayers &&
      style === this.activeMapStyle && generation === this.featureGeneration);
    const check = (): void => { if (!current()) throw new DOMException('Map update superseded.', 'AbortError'); };
    check();
    this.syncPaintTheme();
    const layers = this.canonicalDataLayers;
    const nextIds = new Set(layers.map((layer) => layer.sourceId));
    for (const publicSourceId of this._appliedDataLayerIds.keys()) {
      if (!nextIds.has(publicSourceId)) this.removeDataLayer(publicSourceId);
    }
    for (const layer of layers) {
      check();
      const { sourceId: publicSourceId, geojson, geojsonProjection } = layer;
      const shape = dataLayerShape(layer);
      const appliedShape = this._appliedDataLayerShapes.get(publicSourceId);
      // A source's cluster options cannot be mutated after `addSource()`, and a kind change swaps
      // the whole layer set, so a changed shape tears this entry down and rebuilds it (see
      // `_appliedDataLayerShapes`). Every other update still reuses its source and layers.
      const sourceId = this.resolveDataLayerSourceId(layer);
      if (appliedShape !== undefined && appliedShape !== shape) this.removeDataLayer(publicSourceId);
      warnOnUntileableProperties(geojsonProjection, publicSourceId);
      const cluster = layer.cluster;
      const existingSource = this._map.getSource(sourceId) as MapLibreGeoJsonSource | undefined;
      check();
      if (existingSource) {
        this.pushGeoJson(existingSource, sourceId, geojson, geojsonProjection);
      } else {
        this._map.addSource(sourceId, {
          type: 'geojson',
          data: geojson,
          ...(cluster
            ? {
                cluster: true,
                clusterRadius: cluster.radius,
                clusterMaxZoom: cluster.maxZoom,
              }
            : {}),
        });
        check();
        this._appliedGeoJson.set(sourceId, geojsonProjection);
      }
      check();
      const { geojson: _geojson, geojsonProjection: _projection, ...paint } = layer;
      const paintKey = JSON.stringify(paint);
      if (!existingSource || this.appliedLayerPaintKeys.get(sourceId) !== paintKey) {
        this.applyDataLayerRendering(sourceId, layer, current);
        check();
        this.applyDataLayerRange(sourceId, layer, current);
        check();
        this.appliedLayerPaintKeys.set(sourceId, paintKey);
      }
      this._appliedDataLayerIds.set(publicSourceId, sourceId);
      this._appliedDataLayerShapes.set(publicSourceId, shape);
    }
  }

  /** Apply bounds to every installed member, retaining native source and layer identity. */
  private applyDataLayerRange(sourceId: string, layer: CanonicalMapDataLayer, current: () => boolean): void {
    const map = this._map;
    if (!map || !layer.placementRequested && !this.appliedRowRanges.has(sourceId)) return;
    const changes: { id: string; min: number; max: number; oldMin: number; oldMax: number }[] = [];
    for (const suffix of DATA_LAYER_SUFFIXES) {
      const id = `${sourceId}${suffix}`, native = map.getLayer(id);
      if (!current()) throw new DOMException('Map update superseded.', 'AbortError');
      if (!native) continue;
      const min = Math.max(layer.minZoom, suffix === '-label' ? layer.label?.minZoom ?? 0 : 0), max = layer.maxZoom;
      const rawMin = mapOwnValue(native, 'minzoom'), rawMax = mapOwnValue(native, 'maxzoom');
      const oldMin = typeof rawMin === 'number' ? rawMin : 0, oldMax = typeof rawMax === 'number' ? rawMax : 24;
      if (min !== oldMin || max !== oldMax) changes.push({ id, min, max, oldMin, oldMax });
    }
    if (changes.length && typeof map.setLayerZoomRange !== 'function') throw new Error('Map layer bounds are unavailable.');
    const journal: typeof changes = [];
    try {
      for (const change of changes) {
        if (!current()) throw new DOMException('Map update superseded.', 'AbortError');
        journal.push(change);
        map.setLayerZoomRange!(change.id, change.min, change.max);
        if (!current()) throw new DOMException('Map update superseded.', 'AbortError');
      }
      this.appliedRowRanges.set(sourceId, `${layer.minZoom}:${layer.maxZoom}`);
    } catch (error) {
      for (const change of journal.reverse()) {
        if (!current()) break;
        try { map.setLayerZoomRange!(change.id, change.oldMin, change.oldMax); } catch { break; }
      }
      throw error;
    }
  }

  /**
   * Adds (or repaints, when already present) the layers one entry's kind calls for. Kept separate
   * from source management above so a theme change can re-run exactly the paint half of it without
   * touching sources, data, or map geometry.
   */
  private applyDataLayerRendering(sourceId: string, layer: CanonicalMapDataLayer, current: () => boolean): void {
    if (layer.kind === 'heatmap') {
      this.applyHeatmapLayer(sourceId, layer);
      return;
    }
    const cluster = layer.cluster;
    if (cluster) {
      this.applyClusterLayers(sourceId, layer, cluster);
    } else {
      this.applyGeometryLayers(sourceId, layer);
    }
    if (!current()) throw new DOMException('Map update superseded.', 'AbortError');
    this.applyPointIcons(sourceId, layer);
    if (!current()) throw new DOMException('Map update superseded.', 'AbortError');
    if (layer.point?.image && this._map) {
      this.pointImages ??= new (layerRuntime().MapPointImages)(this, this._map, id => this.removeMapLayer(id));
      this.paintPointImage(sourceId, layer);
    } else {
      this.pointImages?.remove(sourceId);
      this.appliedPointMuting.delete(`${sourceId}-point-image`);
    }
    if (!current()) throw new DOMException('Map update superseded.', 'AbortError');
    this.applyGeoLabel(sourceId, layer, current);
  }

  /**
   * Rewrites only the token-derived paint of an already-applied entry, for the kind it was applied
   * with. Split from the add-or-update path above because a theme repaint must never query or
   * mutate map structure -- no `getLayer`, no `addLayer`, no source touch -- so that a retheme
   * cannot re-tile data or resurrect a layer a later reconciliation removed.
   */
  private paintDataLayer(sourceId: string, layer: CanonicalMapDataLayer): void {
    if (layer.kind === 'heatmap') {
      this.paintHeatmapLayer(sourceId, layer);
      return;
    }
    const cluster = layer.cluster;
    if (cluster) {
      this.paintClusterLayers(sourceId, layer, cluster);
    } else {
      this.paintGeometryLayers(sourceId, layer);
    }
    this.paintPointIcons(sourceId, layer);
    this.paintPointImage(sourceId, layer);
    if (layer.label && this.appliedGeoLabels.has(sourceId)) {
      const descriptor = layerRuntime().buildMapLabelLayer(`${sourceId}-label`, sourceId, layer.label, value => resolvedLayerColor(this, value, layer.tone));
      for (const [property, value] of Object.entries(descriptor['paint'] as Record<string, unknown>)) this.setMapPaint(descriptor.id, property, value);
    }
  }

  private applyGeoLabel(sourceId: string, layer: CanonicalMapDataLayer, current: () => boolean): void {
    const map = this._map;
    if (!map) return;
    const check = (): void => { if (!current()) throw new DOMException('Map update superseded.', 'AbortError'); };
    check();
    const id = `${sourceId}-label`;
    const existing = map.getLayer(id);
    check();
    if (!layer.label) {
      this.appliedGeoLabels.delete(sourceId);
      if (existing) { this.removeMapLayer(id); check(); }
      return;
    }
    const descriptor = layerRuntime().buildMapLabelLayer(id, sourceId, layer.label, value => resolvedLayerColor(this, value, layer.tone));
    const native: LyraMapOverlayLayer['layer'] = layer.cluster ? { ...descriptor, filter: ['all', ['!', ['has', 'point_count']], ['==', ['geometry-type'], 'Point']] } : descriptor;
    const key = JSON.stringify(native);
    if (this.appliedGeoLabels.get(sourceId) === key) return;
    const previousKey = this.appliedGeoLabels.get(sourceId);
    if (existing && previousKey && typeof map.setLayoutProperty === 'function' &&
      typeof map.setFilter === 'function' && typeof map.setLayerZoomRange === 'function') {
      const previous = JSON.parse(previousKey) as Record<string, unknown>;
      // The native range actually shown, so a rollback restores it rather than the new `maxZoom`.
      const shownMin = mapOwnValue(existing, 'minzoom'), shownMax = mapOwnValue(existing, 'maxzoom');
      const previousMin = isFiniteCoordinate(shownMin) ? shownMin : typeof previous['minzoom'] === 'number' ? previous['minzoom'] : 0;
      const previousMax = isFiniteCoordinate(shownMax) ? shownMax : layer.maxZoom;
      const journal: (() => void)[] = [];
      // Paint written outside the batch makes its cached values stale for this layer.
      this.mapPaintBatch.invalidate(id);
      const write = (apply: () => void, restore: () => void): void => {
        if (!current()) throw new DOMException('Map update superseded.', 'AbortError');
        // A callback may replace the proposal after changing native state; do not retain a success key.
        this.appliedGeoLabels.delete(sourceId);
        journal.push(restore); apply();
        if (!current()) throw new DOMException('Map update superseded.', 'AbortError');
      };
      try {
        for (const kind of ['layout', 'paint'] as const) {
          const before = (previous[kind] ?? {}) as Record<string, unknown>;
          const after = (native[kind] ?? {}) as Record<string, unknown>;
          for (const property of new Set([...Object.keys(before), ...Object.keys(after)])) {
            if (JSON.stringify(before[property]) === JSON.stringify(after[property])) continue;
            const setter = kind === 'layout' ? map.setLayoutProperty! : map.setPaintProperty;
            write(() => { setter.call(map, id, property, after[property] ?? null); },
              () => { setter.call(map, id, property, before[property] ?? null); });
          }
        }
        if (JSON.stringify(previous['filter']) !== JSON.stringify(native['filter'])) {
          write(() => { map.setFilter!(id, native['filter'] ?? null); }, () => { map.setFilter!(id, previous['filter'] ?? null); });
        }
        if (previous['minzoom'] !== native['minzoom']) {
          write(() => { map.setLayerZoomRange!(id, Math.max(layer.minZoom, layer.label!.minZoom), layer.maxZoom); },
            () => { map.setLayerZoomRange!(id, previousMin, previousMax); });
        }
        if (!current()) throw new DOMException('Map update superseded.', 'AbortError');
      } catch (error) {
        for (const restore of journal.reverse()) { if (!current()) break; try { restore(); } catch { break; } }
        throw error;
      } finally {
        this.mapPaintBatch.invalidate(id);
      }
    } else {
      if (existing) { this.removeMapLayer(id); check(); }
      map.addLayer(native); this.mapPaintBatch.invalidate(id); check();
    }
    this.appliedGeoLabels.set(sourceId, key);
  }

  /** The pre-existing geometry split: polygons filled, lines/outlines stroked, points circled. */
  private applyGeometryLayers(sourceId: string, layer: CanonicalMapDataLayer): void {
    if (!this._map) return;
    const tone = layer.tone;
    const color = resolvedLayerColor(this, layer.color, tone);
    const stroke = resolvedLayerColor(this, layer.strokeColor ?? layer.color, tone);
    const fillId = `${sourceId}-fill`;
    const lineId = `${sourceId}-line`;
    const circleId = `${sourceId}-circle`;
    const width = zoomPaintValue(layer.line?.width, 2, 0, 200);
    if (!this._map.getLayer(fillId)) {
      this._map.addLayer({
        id: fillId,
        type: 'fill',
        source: sourceId,
        filter: ['==', ['geometry-type'], 'Polygon'],
        paint: { 'fill-color': color, 'fill-opacity': this.fillOpacity },
      });
    }
    if (!this._map.getLayer(lineId)) {
      this._map.addLayer({
        id: lineId,
        type: 'line',
        source: sourceId,
        filter: ['in', ['geometry-type'], ['literal', ['LineString', 'Polygon']]],
        paint: {
          'line-color': this.lineColor(layer), 'line-width': width,
          ...(layer.line ? { 'line-opacity': this.lineOpacity(layer.line) } : {}),
          ...(layer.line?.dash ? { 'line-dasharray': layer.line.dash } : {}),
        },
      });
    }
    if (!this._map.getLayer(circleId)) {
      this._map.addLayer({
        id: circleId,
        type: 'circle',
        source: sourceId,
        filter: ['==', ['geometry-type'], 'Point'],
        paint: { 'circle-color': stroke, 'circle-radius': 5 },
      });
    }
    if (layer.line?.dash || this._map.getPaintProperty?.(lineId, 'line-dasharray') != null) {
      this.setMapPaint(lineId, 'line-dasharray', layer.line?.dash ?? null);
    }
    this.setMapPaint(lineId, 'line-width', width);
    this.paintGeometryLayers(sourceId, layer, true);
  }

  /** Paint-only half of `applyGeometryLayers`. See `paintDataLayer` for why the halves are split. */
  private paintGeometryLayers(sourceId: string, layer: CanonicalMapDataLayer, applyLineOpacity = false): void {
    if (!this._map) return;
    const tone = layer.tone;
    const color = resolvedLayerColor(this, layer.color, tone);
    this.setMapPaint(`${sourceId}-fill`, 'fill-color', color);
    this.setMapPaint(`${sourceId}-fill`, 'fill-opacity', this.fillOpacity);
    const lineId = `${sourceId}-line`;
    this.setMapPaint(lineId, 'line-color', this.lineColor(layer));
    if (applyLineOpacity || layer.line) {
      this.setMapPaint(lineId, 'line-opacity', this.lineOpacity(layer.line));
    }
    this.paintPoints(sourceId, layer);
  }

  private lineOpacity(line: CanonicalMapDataLayer['line']): number | unknown[] {
    if (!line) return 1;
    const categorical = line.colors.length || line.dash?.[0] === 'match' || line.dash?.[0] === 'case' || line.categoryOpacities.length;
    return lineOpacityExpression(line.field ?? line.opacityField, line.opacityField, line.opacity, line.categoryOpacities,
      categorical ? this.hiddenCategories : EMPTY_HIDDEN_CATEGORIES, this.hiddenOpacity);
  }

  private lineColor(layer: CanonicalMapDataLayer): string | unknown[] {
    const fallback = resolvedLayerColor(this, layer.strokeColor ?? layer.color, layer.tone);
    const line = layer.line;
    if (line?.field && line.colors.length) {
      return pointColorExpression(line.field,
        line.colors.map(([key, color]) => [key, resolvedLayerColor(this, color, layer.tone)] as const), fallback);
    }
    if (!line?.field || line.stops.length < 2) return fallback;
    return lineColorExpression(
      line.field,
      line.stops.map(([value, color]) => [value, resolvedLayerColor(this, color, layer.tone)] as const),
      fallback,
    );
  }

  /**
   * A `match` expression over `['get', field]` while any admitted category is hidden; a literal
   * `1` on the first paint after the last category is un-hidden; and `undefined` whenever nothing
   * is or was muted on `layerId` -- which is what leaves a `legendInteractive`-unset map
   * byte-identical: the paint key is never written, so MapLibre keeps its own default and the
   * layer's paint object gains no extra property.
   *
   * The flat `label, output` pair form is deliberately the shape `point.colors` already emits two
   * lines above its own `match`, so this file speaks one expression idiom rather than two.
   */
  private mutedPointOpacity(layerId: string, field: string | undefined): number | unknown[] | undefined {
    const muted = field ? this.hiddenCategories : EMPTY_HIDDEN_CATEGORIES;
    if (!muted.length) {
      if (!this.appliedPointMuting.delete(layerId)) return undefined;
      return 1;
    }
    this.appliedPointMuting.add(layerId);
    const dim = this.hiddenOpacity;
    return mutedCategoryOpacityExpression(field!, muted, dim);
  }

  private paintPoints(sourceId: string, layer: CanonicalMapDataLayer): void {
    if (!this._map) return;
    const point = layer.point;
    const fallback = resolvedLayerColor(this, layer.strokeColor ?? layer.color, layer.tone);
    const color = pointColorExpression(
      point?.field,
      point?.field && point.colors.length
        ? point.colors.map(([value, paint]) => [value, resolvedLayerColor(this, paint, layer.tone)] as const)
        : [],
      fallback,
    );
    const id = `${sourceId}-circle`;
    this.setMapPaint(id, 'circle-color', color);
    // Before the early return below: an un-mute must still land on a layer whose `point` options
    // were removed in the same update, which is the one case that return would otherwise skip.
    const opacity = this.mutedPointOpacity(id, point?.field);
    if (opacity !== undefined) {
      this.setMapPaint(id, 'circle-opacity', opacity);
      this.setMapPaint(id, 'circle-stroke-opacity', opacity);
    }
    if (!point && !this.appliedPointPaint.has(sourceId)) return;
    this.setMapPaint(id, 'circle-radius', pointRadiusExpression(point?.radius ?? 5));
    this.setMapPaint(id, 'circle-stroke-width', point?.strokeWidth ?? 0);
    this.setMapPaint(id, 'circle-stroke-color', point?.strokeColor
      ? resolvedLayerColor(this, point.strokeColor, layer.tone) : fallback);
    if (point) this.appliedPointPaint.add(sourceId);
    else this.appliedPointPaint.delete(sourceId);
  }

  /**
   * Unlike `resolvedLayerColor()`'s other ~16 call sites (all MapLibre `setPaintProperty` /
   * style-spec sinks), this result reaches a raw 2D canvas context's `fillStyle`/`strokeStyle` in
   * `rasterPointIcon()`. Canvas silently keeps its prior paint (opaque black on a fresh context)
   * when handed an unparseable string, so the resolved candidate is routed through the shared
   * `resolveCanvasColor()` DOM probe -- same as heatmap/audio-visualizer -- falling back to the
   * layer's theme-appropriate tone instead of silently rendering a black icon.
   */
  private pointIconColor(layer: CanonicalMapDataLayer): string {
    const resolved = resolvedLayerColor(
      this, layer.point?.iconColor ?? `var(${ON_TONE_TOKEN[layer.tone ?? 'accent']})`, layer.tone,
    );
    return resolveCanvasColor(this, resolved, dataLayerColor(this, layer.tone));
  }

  private paintPointImage(sourceId: string, layer: CanonicalMapDataLayer): void {
    const image = layer.point?.image;
    if (!image || !this.pointImages) return;
    const border = image.border ? resolvedLayerColor(this, image.border, layer.tone) : undefined;
    if (!this.pointImages.configure(sourceId, !!layer.cluster, image, border)) return;
    const id = `${sourceId}-point-image`;
    const opacity = this.mutedPointOpacity(id, layer.point?.field);
    if (opacity !== undefined) this.setMapPaint(id, 'icon-opacity', opacity);
  }

  private removePointIcons(sourceId: string): void {
    const applied = this.appliedPointIcons.get(sourceId);
    if (!applied || !this._map) return;
    const id = `${sourceId}-point-icon`;
    if (this._map.getLayer(id)) this.removeMapLayer(id);
    for (const { id: imageId } of applied.icons) {
      if (this._map.hasImage?.(imageId)) this._map.removeImage?.(imageId);
    }
    this.appliedPointIcons.delete(sourceId);
    this.appliedPointMuting.delete(id);
  }

  private applyPointIcons(sourceId: string, layer: CanonicalMapDataLayer): void {
    const map = this._map;
    const point = layer.point;
    const signature = JSON.stringify([point?.iconField, point?.iconSize, point?.icons]);
    if (this.appliedPointIcons.get(sourceId)?.signature === signature) {
      this.paintPointIcons(sourceId, layer);
      return;
    }
    this.removePointIcons(sourceId);
    if (!point?.iconField || !point.icons.length || !map ||
      typeof map.addImage !== 'function' || typeof map.hasImage !== 'function' ||
      typeof map.updateImage !== 'function' || typeof map.removeImage !== 'function') return;
    const color = this.pointIconColor(layer);
    const icons: { id: string; icon: CanonicalPointIcon }[] = [];
    // Track ownership before allocating so teardown can also clean up a partially failed peer call.
    // Only a complete atlas may reuse its signature on a later declarative update.
    const applied = { signature: '', color, icons };
    this.appliedPointIcons.set(sourceId, applied);
    for (const icon of point.icons) {
      const raster = rasterPointIcon(this, icon, color);
      if (!raster) continue;
      let id: string;
      do { id = `lr-point-icon-${this.nextPointIconId++}`; } while (map.hasImage(id));
      icons.push({ id, icon });
      map.addImage(id, raster, { pixelRatio: 2 });
    }
    if (!icons.length) return;
    map.addLayer({ id: `${sourceId}-point-icon`, type: 'symbol', source: sourceId,
      filter: layer.cluster
        ? ['all', ['==', ['geometry-type'], 'Point'], ['!', ['has', 'point_count']]]
        : ['==', ['geometry-type'], 'Point'],
      layout: {
        'icon-image': stringMatchExpression(['get', point.iconField], icons.map(({ id, icon }) => [icon.value, id] as const), ''),
        'icon-size': point.iconSize / (POINT_ICON_RASTER_SIZE / 2),
        'icon-allow-overlap': true, 'icon-ignore-placement': true,
      },
    });
    if (icons.length === point.icons.length) applied.signature = signature;
  }

  private paintPointIcons(sourceId: string, layer: CanonicalMapDataLayer): void {
    const applied = this.appliedPointIcons.get(sourceId);
    if (!applied) return;
    // Before the unchanged-color early return below, or a re-toggle at an unchanged theme would
    // silently never reach the muting write.
    const iconLayerId = `${sourceId}-point-icon`;
    const opacity = this.mutedPointOpacity(iconLayerId, layer.point?.iconField);
    if (opacity !== undefined) this.setMapPaint(iconLayerId, 'icon-opacity', opacity);
    const color = this.pointIconColor(layer);
    if (color === applied.color) return;
    // Keep the previous palette intact when even one raster cannot be allocated.
    const updates: { id: string; raster: ImageData }[] = [];
    for (const { id, icon } of applied.icons) {
      const raster = rasterPointIcon(this, icon, color);
      if (!raster) return;
      updates.push({ id, raster });
    }
    for (const { id, raster } of updates) this._map?.updateImage?.(id, raster);
    applied.color = color;
  }

  /**
   * `['step', ['get', 'point_count'], …]` over the authored cluster color breaks, or the layer's
   * own flat color when none were supplied.
   *
   * Every break resolves through `resolvedLayerColor()` for the same reason `layer.color` does: the
   * breaks speak the `choropleth.stops` vocabulary, so a consumer writes `var(--lr-color-brand)` in
   * one and reasonably expects it in the other -- and MapLibre paints to a WebGL canvas that never
   * sees the CSS cascade, so an unresolved `var()` is not a wrong color but no paint at all.
   *
   * Shared by both halves of the apply/paint split so the two can never resolve differently.
   */
  private clusterColorExpression(
    layer: CanonicalMapDataLayer,
    cluster: NormalizedClusterOptions,
  ): unknown[] | string {
    const tone = layer.tone;
    return clusterColorExpression(
      cluster.colorSteps.map(([count, stepColor]) =>
        [count, resolvedLayerColor(this, stepColor, tone)] as const),
      () => resolvedLayerColor(this, layer.color, tone),
    );
  }

  /**
   * The cluster count's text color: the validated `countColor` when set, else a readable
   * foreground per cluster fill -- the layer tone's on-tone token when it reaches 4.5:1 against
   * that fill, otherwise white or black, whichever contrasts more. Following the same step breaks
   * as `clusterColorExpression()` keeps each count legible over a caller-chosen fill (a pale
   * yellow step would otherwise carry white text).
   */
  private clusterCountColorExpression(
    layer: CanonicalMapDataLayer,
    cluster: NormalizedClusterOptions,
  ): unknown[] | string {
    const explicit = resolvedClusterCountColor(this, cluster.countColor);
    if (explicit) return explicit;
    const tone = layer.tone;
    const onTone = resolvedLayerColor(this, `var(${ON_TONE_TOKEN[tone ?? 'accent']})`, tone);
    const candidates = [onTone, '#ffffff', '#000000'].flatMap((color) => {
      const rgba = readCanvasRgba(this.ownerDocument, color);
      return rgba ? [[color, rgba] as const] : [];
    });
    const readable = (fill: string): string => {
      const rgba = readCanvasRgba(this.ownerDocument, fill);
      const picked = rgba ? pickReadableForeground([rgba[0], rgba[1], rgba[2]], candidates) : undefined;
      return picked === undefined || picked === onTone ? onTone : resolvedMapPaintColor(this, picked, false) ?? onTone;
    };
    return clusterColorExpression(
      cluster.colorSteps.map(([count, stepColor]) =>
        [count, readable(resolvedLayerColor(this, stepColor, tone))] as const),
      () => readable(resolvedLayerColor(this, layer.color, tone)),
    );
  }

  /**
   * The three layers native MapLibre clustering needs: an aggregate circle over the clustered
   * points, its count label, and the points that stayed unclustered.
   *
   * No fill/line layer is created here — MapLibre's clustering keeps point features only, so those
   * two would be permanently empty while still occupying ids the click hit-test walks.
   */
  private applyClusterLayers(
    sourceId: string,
    layer: CanonicalMapDataLayer,
    cluster: NormalizedClusterOptions,
  ): void {
    if (!this._map) return;
    const stroke = resolvedClusterStrokeColor(this, cluster.strokeColor, layer);
    const clusterId = `${sourceId}-cluster`;
    const countId = `${sourceId}-cluster-count`;
    const circleId = `${sourceId}-circle`;
    const clusterColor = this.clusterColorExpression(layer, cluster);
    const clusterRadius = stepExpression(['get', 'point_count'], cluster.radiusSteps);
    const countColor = this.clusterCountColorExpression(layer, cluster);
    const countHaloColor = resolvedClusterCountColor(this, cluster.countHaloColor);
    if (!this._map.getLayer(clusterId)) {
      this._map.addLayer({
        id: clusterId,
        type: 'circle',
        source: sourceId,
        filter: ['has', 'point_count'],
        paint: {
          'circle-color': clusterColor,
          'circle-radius': clusterRadius,
          'circle-stroke-width': 1,
          'circle-stroke-color': stroke,
        },
      });
    }
    // A text layer needs glyphs from the style itself. Adding one against a style that declares
    // none paints nothing and emits peer errors on every render, so the count is simply omitted
    // there -- the graduated circle still carries the magnitude, and the count stays available on
    // `lr-map-click`.
    if (this.styleProvidesGlyphs() && !this._map.getLayer(countId)) {
      this._map.addLayer({
        id: countId,
        type: 'symbol',
        source: sourceId,
        filter: ['has', 'point_count'],
        layout: {
          'text-field': ['get', 'point_count_abbreviated'],
          'text-size': 12,
          ...(cluster.countFont ? { 'text-font': [...cluster.countFont] } : {}),
        },
        paint: {
          'text-color': countColor,
          ...(countHaloColor ? {
            'text-halo-color': countHaloColor,
            'text-halo-width': cluster.countHaloWidth,
          } : {}),
        },
      });
    }
    if (!this._map.getLayer(circleId)) {
      this._map.addLayer({
        id: circleId,
        type: 'circle',
        source: sourceId,
        filter: ['all', ['==', ['geometry-type'], 'Point'], ['!', ['has', 'point_count']]],
        paint: { 'circle-color': stroke, 'circle-radius': 5 },
      });
    }
    this.paintClusterLayers(sourceId, layer, cluster);
  }

  /** Paint-only half of `applyClusterLayers`. */
  private paintClusterLayers(
    sourceId: string,
    layer: CanonicalMapDataLayer,
    cluster: NormalizedClusterOptions,
  ): void {
    if (!this._map) return;
    const stroke = resolvedClusterStrokeColor(this, cluster.strokeColor, layer);
    const clusterId = `${sourceId}-cluster`;
    this.setMapPaint(clusterId, 'circle-color', this.clusterColorExpression(layer, cluster));
    this.setMapPaint(
      clusterId,
      'circle-radius',
      stepExpression(['get', 'point_count'], cluster.radiusSteps),
    );
    this.setMapPaint(clusterId, 'circle-stroke-color', stroke);
    // Gated on the same glyph condition that decided whether to add the layer at all, rather than
    // on a `getLayer` probe: a repaint must not query map structure (see `refreshThemePaint`).
    if (this.styleProvidesGlyphs()) {
      this.setMapPaint(
        `${sourceId}-cluster-count`,
        'text-color',
        this.clusterCountColorExpression(layer, cluster),
      );
      const countHaloColor = resolvedClusterCountColor(this, cluster.countHaloColor);
      this.setMapPaint(
        `${sourceId}-cluster-count`,
        'text-halo-color',
        countHaloColor ?? null,
      );
      this.setMapPaint(
        `${sourceId}-cluster-count`,
        'text-halo-width',
        countHaloColor ? cluster.countHaloWidth : null,
      );
    }
    this.paintPoints(sourceId, layer);
  }

  /** The single `heatmap` layer `kind: 'heatmap'` renders, in place of the geometry split. */
  private applyHeatmapLayer(sourceId: string, layer: CanonicalMapDataLayer): void {
    if (!this._map) return;
    const heatmapId = `${sourceId}-heatmap`;
    const options = layer.heatmap;
    const weight = heatmapWeightExpression(options);
    const color = this.heatmapColorExpression(layer);
    const radius = zoomPaintValue(options?.radius, DEFAULT_HEATMAP_RADIUS, 1, 200);
    const intensity = zoomPaintValue(options?.intensity, DEFAULT_HEATMAP_INTENSITY, 0, 100);
    const opacity = finiteRange(options?.opacity ?? Number.NaN, 1, 0, 1);
    if (!this._map.getLayer(heatmapId)) {
      this._map.addLayer({
        id: heatmapId,
        type: 'heatmap',
        source: sourceId,
        paint: {
          ...(weight ? { 'heatmap-weight': weight } : {}),
          'heatmap-intensity': intensity,
          'heatmap-color': color,
          'heatmap-radius': radius,
          ...(options?.opacity === undefined ? {} : { 'heatmap-opacity': opacity }),
        },
      });
      return;
    }
    this.paintHeatmapLayer(sourceId, layer);
  }

  /** Paint-only half of `applyHeatmapLayer`. */
  private paintHeatmapLayer(sourceId: string, layer: CanonicalMapDataLayer): void {
    if (!this._map) return;
    const heatmapId = `${sourceId}-heatmap`;
    // `?? 1` rather than a skip: an update that DROPS `weightField` has to put the layer back on
    // MapLibre's own uniform weight, and leaving the previous expression in place would keep
    // weighting by a property the consumer no longer asked for.
    this.setMapPaint(
      heatmapId,
      'heatmap-weight',
      heatmapWeightExpression(layer.heatmap) ?? 1,
    );
    this.setMapPaint(
      heatmapId,
      'heatmap-intensity',
      zoomPaintValue(layer.heatmap?.intensity, DEFAULT_HEATMAP_INTENSITY, 0, 100),
    );
    this.setMapPaint(heatmapId, 'heatmap-color', this.heatmapColorExpression(layer));
    this.setMapPaint(
      heatmapId,
      'heatmap-radius',
      zoomPaintValue(layer.heatmap?.radius, DEFAULT_HEATMAP_RADIUS, 1, 200),
    );
    this.setMapPaint(
      heatmapId,
      'heatmap-opacity',
      finiteRange(layer.heatmap?.opacity ?? Number.NaN, 1, 0, 1),
    );
  }

  /**
   * `['interpolate', ['linear'], ['heatmap-density'], …]` over the authored ramp, or the shared
   * token ramp when none is usable. Colors resolve through the host first, since MapLibre paints to
   * a WebGL canvas and never sees a `var()`.
   *
   * One authored stop is enough, as long as it sits above density 0: the transparent floor this
   * prepends anyway makes it a real two-stop ramp, and `[[1, hot]]` is the most natural way to spell
   * "transparent to hot". The token ramp takes over only when the result still cannot interpolate --
   * a lone stop AT density 0, which describes a flat colour rather than a gradient.
   */
  private heatmapColorExpression(layer: CanonicalMapDataLayer): unknown[] {
    const tone = layer.tone;
    const authored = (layer.heatmap?.stops ?? []).map(
      ([density, color]) => [density, resolvedLayerColor(this, color, tone)] as const,
    );
    return heatmapColorExpression(
      authored,
      () => HEATMAP_RAMP_TOKENS.map(([density, token]) =>
        [density, resolvedLayerColor(this, `var(${token})`, tone)] as const),
    );
  }

  /** Whether a style declares an own, readable PBF glyph URL or native font-file source. */
  private styleHasTextFonts(style: unknown): boolean {
    try {
      if (!isPlainDataRecord(style)) return false;
      const glyphs = getOwnDataDescriptor(style, 'glyphs');
      if (isUnsafeDescriptor(glyphs)) return false;
      const glyphUrl = optionalDescriptorValue(glyphs);
      if (typeof glyphUrl === 'string' && glyphUrl.trim().length > 0) return true;
      const facesDescriptor = getOwnDataDescriptor(style, 'font-faces');
      if (isUnsafeDescriptor(facesDescriptor)) return false;
      const faces = optionalDescriptorValue(facesDescriptor);
      if (!isPlainDataRecord(faces)) return false;
      const families = Reflect.ownKeys(faces);
      if (families.length === 0 || families.length > 64) return false;
      let familyCount = 0;
      for (const family of families) {
        if (typeof family !== 'string' || !Object.getOwnPropertyDescriptor(faces, family)?.enumerable) continue;
        if (!family.trim()) return false;
        familyCount++;
        const declarationDescriptor = getOwnDataDescriptor(faces, family);
        if (isUnsafeDescriptor(declarationDescriptor)) return false;
        const declaration = optionalDescriptorValue(declarationDescriptor);
        if (typeof declaration === 'string') {
          if (!declaration.trim()) return false;
          continue;
        }
        const count = boundedOwnArrayLength(declaration, 257);
        if (count === undefined || count === 0 || count > 256) return false;
        for (let index = 0; index < count; index++) {
          const face = optionalDescriptorValue(getOwnDataDescriptor(declaration as object, String(index)));
          if (!isPlainDataRecord(face)) return false;
          const faceKeys = Reflect.ownKeys(face);
          if (faceKeys.length > 2 || faceKeys.some(key => key !== 'url' && key !== 'unicode-range')) return false;
          const url = optionalDescriptorValue(getOwnDataDescriptor(face, 'url'));
          if (typeof url !== 'string' || !url.trim()) return false;
          const rangeDescriptor = getOwnDataDescriptor(face, 'unicode-range');
          if (isUnsafeDescriptor(rangeDescriptor)) return false;
          if (rangeDescriptor === MISSING_OWN_DATA_DESCRIPTOR) continue;
          const ranges = optionalDescriptorValue(rangeDescriptor);
          const rangeCount = boundedOwnArrayLength(ranges, 65);
          if (rangeCount === undefined || rangeCount > 64) return false;
          for (let rangeIndex = 0; rangeIndex < rangeCount; rangeIndex++) {
            const range = optionalDescriptorValue(getOwnDataDescriptor(ranges as object, String(rangeIndex)));
            if (typeof range !== 'string') return false;
            const match = /^u\+(?:([0-9a-f]{1,6})(?:-([0-9a-f]{1,6}))?|([0-9a-f]{0,5}\?{1,6}))$/i.exec(range);
            if (!match) return false;
            if (match[3] !== undefined) {
              if (match[3].length > 6) return false;
            } else {
              const start = Number.parseInt(match[1]!, 16);
              const end = Number.parseInt(match[2] ?? match[1]!, 16);
              if (start > end || end > 0x10ffff) return false;
            }
          }
        }
      }
      return familyCount > 0;
    } catch {
      return false;
    }
  }

  /**
   * Whether the active style declares a text source. The live style resolves URL styles;
   * declarative styles also support native font files without a PBF glyph endpoint.
   */
  private styleProvidesGlyphs(): boolean {
    try {
      const live = (this._map as { getStyle?: () => unknown } | undefined)?.getStyle?.();
      if (this.styleHasTextFonts(live)) return true;
    } catch {
      // A peer that cannot report its style yet falls back to the declarative specification.
    }
    return this.styleHasTextFonts(this.activeMapStyle);
  }

  /** Allocates a private source/layer namespace that cannot overwrite base-style resources. */
  private resolveDataLayerSourceId(layer: CanonicalMapDataLayer, identities?: MapLayerIdentityDraft): string {
    const publicSourceId = layer.sourceId;
    const planned = identities?.geojson ?? this.plannedDataLayerIds;
    const applied = this._appliedDataLayerIds.get(publicSourceId);
    const pending = planned.get(publicSourceId);
    const appliedShape = this._appliedDataLayerShapes.get(publicSourceId);
    const changedShape = appliedShape !== undefined && appliedShape !== dataLayerShape(layer);
    // Reserve the replacement before ordering/preparation; never reuse a retired worker identity.
    const retained = changedShape ? (pending !== applied ? pending : undefined) : applied ?? pending;
    if (retained) return retained;
    let sourceId: string;
    do {
      sourceId = `lr-data-layer-${identities ? identities.nextGeojson++ : this._nextDataLayerId++}`;
    } while (
      this._map?.getSource(sourceId) ||
      DATA_LAYER_SUFFIXES.some((suffix) => this._map?.getLayer(`${sourceId}${suffix}`))
    );
    planned.set(publicSourceId, sourceId);
    return sourceId;
  }

  /** Removes one previously-applied `dataLayers` entry's source/layers, if present. */
  private removeDataLayer(publicSourceId: string): void {
    if (!this._map) return;
    const sourceId = this._appliedDataLayerIds.get(publicSourceId);
    if (!sourceId) return;
    this.featureStates?.refreshNative('data-layer', sourceId);
    this.pointImages?.remove(sourceId);
    this.removePointIcons(sourceId);
    this.appliedPointPaint.delete(sourceId);
    this.appliedGeoLabels.delete(sourceId);
    this.appliedRowRanges.delete(sourceId);
    for (const suffix of DATA_LAYER_SUFFIXES) {
      const layerId = `${sourceId}${suffix}`;
      this.appliedPointMuting.delete(layerId);
      if (this._map.getLayer(layerId)) this.removeMapLayer(layerId);
    }
    if (this._map.getSource(sourceId)) this._map.removeSource(sourceId);
    this._appliedDataLayerIds.delete(publicSourceId);
    if (this.plannedDataLayerIds.get(publicSourceId) === sourceId) this.plannedDataLayerIds.delete(publicSourceId);
    this._appliedDataLayerShapes.delete(publicSourceId);
    this._appliedGeoJson.delete(sourceId);
    this.appliedLayerPaintKeys.delete(sourceId);
  }

  // Deliberately synchronous (no `await loadMaplibre()`): `_maplibreModule` is
  // already cached by the time `_map` exists (both are set in the same
  // connectedCallback closure, see above), and every caller here is
  // fire-and-forget. Re-awaiting the loader would open a window between the
  // `_map` check and the marker mutations below where a disconnect (which
  // synchronously clears `_map`) could resume into a torn-down map -- staying
  // synchronous closes that window by construction instead of re-checking
  // after the fact.
  private applyMarkers(): void {
    const map = this._map;
    const mod = this._maplibreModule;
    if (!map || !mod) return;
    const visible = new Set<string>();
    // Markers with no `id` used to key solely by `lngLat`, so two different
    // id-less markers placed at the exact same coordinates collided onto one
    // `_markerInstances` entry. An occurrence index (reset per render, per
    // coordinate) makes same-coordinate id-less markers distinct while
    // staying stable/consistent across re-renders as long as their relative
    // order in the accepted marker sequence doesn't change.
    const coordCounts = new Map<string, number>();
    const explicitIds = new Set<string>();
    for (const m of this.canonicalMarkers) {
      const lngLat = m.lngLat;
      const mapLngLat: [number, number] = [lngLat[0], lngLat[1]];
      let key: string;
      let id: string | undefined;
      if (m.id !== undefined) {
        id = m.id;
        if (explicitIds.has(id)) continue;
        explicitIds.add(id);
        key = `id:${id}`;
      } else {
        const coordKey = `${lngLat[0]},${lngLat[1]}`;
        const occurrence = coordCounts.get(coordKey) ?? 0;
        coordCounts.set(coordKey, occurrence + 1);
        key = `coordinate:${coordKey}#${occurrence}`;
      }
      visible.add(key);
      const existing = this._markerInstances.get(key);
      const previous = this._markerSources.get(key);
      this._markerSources.set(key, m);
      const sameContent = previous !== undefined && previous.label === m.label &&
        Object.is(previous.unsafeHtml, m.unsafeHtml);
      if (existing && previous?.color === m.color && sameContent && previous.lngLat[0] === lngLat[0] &&
        previous.lngLat[1] === lngLat[1]) continue;
      if (!existing) {
        const marker = new mod.Marker({ color: 'currentColor' }).setLngLat(mapLngLat);
        if (m.unsafeHtml || m.label) {
          const popup = setPopupContent(createMarkerPopup(mod), m);
          marker.setPopup(popup);
          this.configurePopupSemantics(key, marker, popup);
        }
        marker.addTo(map);
        this.gateMarkerPopupToggle(marker);
        this._markerInstances.set(key, marker);
      } else {
        existing.setLngLat(mapLngLat);
        const popup = existing.getPopup();
        if (!m.unsafeHtml && !m.label) {
          if (popup) existing.setPopup(undefined);
        } else if (!popup) {
          const nextPopup = setPopupContent(createMarkerPopup(mod), m);
          existing.setPopup(nextPopup);
          this.configurePopupSemantics(key, existing, nextPopup);
        } else if (!sameContent) {
          setPopupContent(popup, m);
        }
      }
      const markerLabel = m.label?.trim() || markerPopupText(this, m.unsafeHtml);
      this._markerLabels.set(key, markerLabel || undefined);
      const markerElement = (this._markerInstances.get(key) as { getElement?: () => HTMLElement } | undefined)
        ?.getElement?.();
      if (markerElement) {
        addPartToken(markerElement, 'marker');
        // The peer SVG inherits the marker's themed color unless its own paint was supplied.
        const paint = m.color === undefined ? '' : sanitizeCssColor(m.color) ?? MAPLIBRE_DEFAULT_MARKER_COLOR;
        markerElement.style.setProperty('--_marker-color', paint);
        if (id !== undefined && typeof this.selectedMarkerId === 'string' && id === this.selectedMarkerId.trim()) {
          markerElement.setAttribute('aria-current', 'location');
        }
        const currentMarker = this._markerInstances.get(key);
        this.configureMarkerInteraction(markerElement, {
          id,
          lngLat,
          marker: m as LyraMapMarker,
        }, markerLabel);
        const popup = currentMarker?.getPopup();
        if (popup && currentMarker) {
          this.configurePopupSemantics(key, currentMarker, popup);
          this.syncPopupSemantics(key, currentMarker, popup);
        } else {
          markerElement.removeAttribute('aria-controls');
          markerElement.removeAttribute('aria-expanded');
          markerElement.removeAttribute('aria-haspopup');
        }
      }
    }
    for (const [key, marker] of this._markerInstances) {
      if (!visible.has(key)) {
        const markerElement = marker.getElement?.();
        if (markerElement) this.markerActivationDetails.delete(markerElement);
        marker.remove();
        this._markerInstances.delete(key);
        this._markerLabels.delete(key);
        this._markerPopupIds.delete(key);
        this._markerSources.delete(key);
      }
    }
  }

  private readonly configuredMarkerElements = new WeakSet<HTMLElement>();

  private configureMarkerInteraction(
    markerElement: HTMLElement,
    activation: Omit<LyraMapMarkerActivationDetail, 'source'>,
    markerLabel = activation.marker.label?.trim() || markerPopupText(this, activation.marker.unsafeHtml),
  ): void {
    this.markerActivationDetails.set(markerElement, activation);
    markerElement.setAttribute('role', 'button');
    markerElement.tabIndex = 0;
    markerElement.setAttribute('aria-label', markerLabel || this.localize('mapMarker'));
    markerElement.setAttribute('lang', this.effectiveLocale);
    if (this.configuredMarkerElements.has(markerElement)) return;
    this.configuredMarkerElements.add(markerElement);
    markerElement.addEventListener('click', (event) => {
      this.markerToggleDecisions.delete(markerElement);
      // A click canceled before activation leaves the peer's own toggle untouched.
      if (event.defaultPrevented) return;
      // The peer toggles the popup from this same click once it reaches the map container; the
      // gated toggle consumes the decision there. A disabled or inert map delivers no activation
      // and must not toggle the popup either.
      const decision = this.emitMarkerActivation(markerElement, 'pointer');
      this.markerToggleDecisions.set(markerElement, decision ?? { open: false, focusBefore: null });
    });
    markerElement.addEventListener('keydown', (event) => {
      if (
        (event.key !== ' ' && event.key !== 'Enter') ||
        event.repeat || event.isComposing || event.keyCode === 229 ||
        event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey
      ) return;
      // Activation owns the keyboard popup toggle. Canceling the keydown suppresses Space's page
      // scroll and the peer's own keypress toggle (propagation is preserved), so the popup toggles
      // exactly once, synchronously, after the activation event has been dispatched.
      event.preventDefault();
      this.markerToggleDecisions.delete(markerElement);
      const decision = this.emitMarkerActivation(markerElement, 'keyboard');
      const marker = this.markerByElement.get(markerElement);
      if (!decision || !marker?.togglePopup) return;
      this.markerToggleDecisions.set(markerElement, decision);
      marker.togglePopup();
      this.markerToggleDecisions.delete(markerElement);
    }, { capture: true });
    // An engine that still delivers keypress after a canceled keydown must not toggle a second time.
    markerElement.addEventListener('keypress', (event) => {
      if ((event.key === ' ' || event.key === 'Enter') && this.markerByElement.has(markerElement)) {
        event.stopImmediatePropagation();
      }
    }, { capture: true });
  }

  /**
   * Routes the peer's own popup toggle (its map-click handler) through the activation outcome:
   * a canceled activation neither opens nor closes the popup, and an activation whose listener
   * moved focus elsewhere opens the popup without the peer pulling focus into it.
   */
  private gateMarkerPopupToggle(marker: MapLibreMarkerCapability): void {
    const element = marker.getElement?.();
    const toggle = marker.togglePopup;
    if (!element || typeof toggle !== 'function') return;
    this.markerByElement.set(element, marker);
    marker.togglePopup = () => {
      const decision = this.markerToggleDecisions.get(element);
      this.markerToggleDecisions.delete(element);
      if ((decision && !decision.open) || !this.isConnected || this.mapInteractionBlocked()) return marker;
      const popup = marker.getPopup();
      // A trusted click can run the listener's queued render and focus work before the
      // map container receives the bubbling click and opens the popup.
      const focusMoved = decision && deepActiveElementIn(this.ownerDocument) !== decision.focusBefore;
      const options = focusMoved && popup && !popup.isOpen?.() ? popup.options : undefined;
      if (!options) return toggle.call(marker);
      const focusAfterOpen = options.focusAfterOpen;
      options.focusAfterOpen = false;
      try {
        return toggle.call(marker);
      } finally {
        options.focusAfterOpen = focusAfterOpen;
      }
    };
  }

  private emitMarkerActivation(
    markerElement: HTMLElement,
    source: LyraMapMarkerActivationSource,
  ): MarkerToggleDecision | undefined {
    if (!this.isConnected || this.mapInteractionBlocked()) return undefined;
    const activation = this.markerActivationDetails.get(markerElement);
    if (!activation) return undefined;
    const before = deepActiveElementIn(this.ownerDocument);
    const event = this.emit('lr-map-marker-activate', { ...activation, source }, { cancelable: true });
    return { open: !event.defaultPrevented, focusBefore: before };
  }

  private get effectiveMapLabel(): string {
    return hostAriaLabel(this) ?? normalizeLabel(this.label) ?? (this.label === '' ? '' : this.localize('map'));
  }

  private popupId(key: string): string {
    let id = this._markerPopupIds.get(key);
    if (!id) {
      id = `map-popup-${this._connectGeneration}-${++this._nextPopupId}`;
      this._markerPopupIds.set(key, id);
    }
    return id;
  }

  private configurePopupSemantics(
    key: string,
    marker: MapLibreMarkerCapability,
    popup: MapLibrePopupCapability,
  ): void {
    if (!popup || typeof popup !== 'object' || this._configuredPopups.has(popup)) return;
    this._configuredPopups.add(popup);
    popup.on?.('open', () => this.syncPopupSemantics(key, marker, popup));
    popup.on?.('close', () => {
      marker.getElement?.()?.setAttribute('aria-expanded', 'false');
    });
  }

  private stopObservingMapAllocation(): void {
    this.mapResizeObserver?.disconnect();
    this.mapResizeObserver = undefined;
    this.observedMapContainer = undefined;
  }

  /** Keeps MapLibre's canvas allocation synchronized with this component's live container. */
  private observeMapAllocation(
    map: MapLibreMapCapability,
    container: HTMLElement,
  ): void {
    this.stopObservingMapAllocation();
    const ResizeObserverCtor = container.ownerDocument.defaultView?.ResizeObserver;
    if (!ResizeObserverCtor) return;
    let observer: ResizeObserver;
    // The first delivery reports the allocation the map and anchor were just laid out with.
    let size = renderedSizeKey(container);
    observer = new ResizeObserverCtor(() => {
      if (
        this.mapResizeObserver !== observer ||
        this.observedMapContainer !== container ||
        this.containerEl !== container ||
        this._map !== map ||
        !this.isConnected
      ) return;
      try {
        if (this.cameraSession) this.writeCamera(() => map.resize());
        else map.resize();
        this.drawingController?.scheduleHandles();
      } catch {
        // A peer can be disposing in the same delivery turn; the next live allocation retries.
      }
      this.geographicSceneRender?.refreshAllocation();
      const next = renderedSizeKey(container);
      if (next === size) return;
      size = next;
      // Never placed inside this delivery: placing observes the anchor's own size, and starting a
      // new observation while another is being delivered trips the browser's loop error.
      this.scheduleAnchorSync();
    });
    this.mapResizeObserver = observer;
    this.observedMapContainer = container;
    try {
      observer.observe(container);
    } catch {
      this.stopObservingMapAllocation();
    }
  }

  private stopObservingPeerChrome(): void {
    const pending = this.peerControlsResizeFrame;
    this.peerControlsResizeFrame = undefined;
    if (pending) pending.view.cancelAnimationFrame(pending.handle);
    this.peerControlsResizeObserver?.disconnect();
    this.peerControlsResizeObserver = undefined;
    this.peerChromeObserver?.disconnect();
    this.peerChromeObserver = undefined;
    this.observedPeerContainer = undefined;
  }

  private peerControlsResizeObserver?: ResizeObserver;
  private peerControlsResizeFrame?: { view: Window; handle: number };

  private schedulePeerControlInsets(observer: ResizeObserver | undefined, container: HTMLElement): void {
    if (
      this.peerControlsResizeObserver !== observer ||
      this.observedPeerContainer !== container ||
      this.containerEl !== container ||
      !this.isConnected ||
      this.peerControlsResizeFrame
    ) return;
    const view = container.ownerDocument.defaultView;
    if (!view) return;
    // Updating the legend from a deeper corner observer would resize a shallower observed
    // surface during the same delivery. Measure after that delivery has finished instead.
    const pending = { view, handle: 0 };
    this.peerControlsResizeFrame = pending;
    pending.handle = view.requestAnimationFrame(() => {
      if (this.peerControlsResizeFrame !== pending) return;
      this.peerControlsResizeFrame = undefined;
      if (
        this.peerControlsResizeObserver !== observer ||
        this.observedPeerContainer !== container ||
        this.containerEl !== container ||
        container.ownerDocument.defaultView !== view ||
        !this.isConnected
      ) return;
      this.measurePeerControlInsets(container);
    });
  }

  private measurePeerControlInsets(container: HTMLElement): void {
    if (!this.isConnected || this.containerEl !== container) return;
    for (const scale of container.querySelectorAll<HTMLElement>('.maplibregl-ctrl-scale')) {
      // The native distance width belongs to the ruler; a wider localized label can own its
      // background without stretching that geographic measurement.
      const width = scale.style.width;
      if (width && scale.style.getPropertyValue('--_lr-map-scale-width') !== width) {
        scale.style.setProperty('--_lr-map-scale-width', width);
      }
    }
    for (const edge of ['top', 'bottom']) {
      // These CSS insets need layout pixels, including when an ancestor scales the map.
      const height = Math.max(0, ...[...container.querySelectorAll<HTMLElement>(
        `.maplibregl-ctrl-${edge}-left, .maplibregl-ctrl-${edge}-right`,
      )].map((corner) => corner.offsetHeight));
      const base = container.parentElement;
      const name = `--_lr-map-controls-${edge}`;
      const value = `${height}px`;
      if (base && base.style.getPropertyValue(name) !== value) base.style.setProperty(name, value);
      // Per corner as well, for legendClearance = 'corner'. Both corners of a row stretch to the
      // taller one, so a corner's own extent is the margin-box span of its rendered controls.
      for (const side of ['left', 'right']) {
        const corner = container.querySelector<HTMLElement>(`.maplibregl-ctrl-${edge}-${side}`);
        const cornerName = `--_lr-map-controls-${edge}-${side}`, cornerValue = `${corner ? this.cornerContentHeight(corner) : 0}px`;
        if (base && base.style.getPropertyValue(cornerName) !== cornerValue) base.style.setProperty(cornerName, cornerValue);
      }
    }
  }

  /** The layout-pixel span of a control corner's rendered children, margins included. Its own
   * inset padding is left out; the legend's corner clearance adds that token in CSS, because a
   * padding change on a stretched corner resizes nothing an observer could see. */
  private cornerContentHeight(corner: HTMLElement): number {
    const view = corner.ownerDocument.defaultView;
    let start = Infinity, end = -Infinity;
    for (const node of corner.children) {
      // offsetParent also skips undisplayed controls; an SVG child has none. Realm-safe, unlike instanceof.
      const child = node as HTMLElement;
      if (!view || child.offsetParent !== corner) continue;
      const style = view.getComputedStyle(child);
      start = Math.min(start, child.offsetTop - (Number.parseFloat(style.marginTop) || 0));
      end = Math.max(end, child.offsetTop + child.offsetHeight + (Number.parseFloat(style.marginBottom) || 0));
    }
    return end > start ? Math.round(end - start) : 0;
  }

  /** Projects stable Lyra parts onto peer-owned nodes without erasing existing part tokens. */
  private syncPeerChromeParts(root: ParentNode = this.containerEl ?? this.renderRoot): void {
    const elements = root.childElementCount ? [...root.querySelectorAll(PEER_CHROME_SELECTOR)] : [];
    if (isElementNode(root)) elements.unshift(root);
    for (const element of elements) {
      for (const [selector, part] of PEER_CHROME_PARTS) {
        if (!element.matches(selector)) continue;
        addPartToken(element, part);
        if (part.endsWith('-icon')) element.setAttribute('aria-hidden', 'true');
        if (part === 'geolocate') {
          for (const [state, statePart] of [
            ['waiting', 'geolocate-waiting'], ['active', 'geolocate-active'],
            ['background', 'geolocate-background'], ['error', 'geolocate-error'],
          ] as const) {
            const present = state === 'error'
              ? element.classList.contains('maplibregl-ctrl-geolocate-active-error') || element.classList.contains('maplibregl-ctrl-geolocate-background-error')
              : element.classList.contains(`maplibregl-ctrl-geolocate-${state}`);
            element.part.toggle(statePart, present);
          }
        }
        if (part === 'attribution' || part === 'attribution-toggle' || part === 'attribution-content') {
          const attribution = element.closest('.maplibregl-ctrl-attrib');
          element.part.toggle('attribution-expanded', !!attribution && attributionExpanded(attribution));
        }
        if (part === 'scale') {
          const text = element.textContent;
          const units = [...this.scaleLabels.keys()].sort((a, b) => b.length - a.length);
          const unit = units.find(value => text.endsWith(` ${value}`) || text.endsWith(`\u00a0${value}`));
          if (unit) {
            const key = this.scaleLabels.get(unit)!;
            const translated = this.scaleUnits()[key]; this.scaleLabels.set(translated, key);
            const next = text.slice(0, -unit.length) + translated;
            if (next !== text) element.textContent = next;
          }
        }
        const label = part === 'attribution-toggle' ? this.localize('mapToggleAttribution')
          : part === 'zoom-in' ? this.localize('zoomIn')
          : part === 'zoom-out' ? this.localize('zoomOut')
          : part === 'compass' ? this.localize('mapResetNorth')
          : part === 'geolocate' ? this.localize((element as HTMLButtonElement).disabled ? 'mapGeolocateUnavailable' : 'mapGeolocateFindLocation') : undefined;
        if (label !== undefined) {
          if (element.getAttribute('aria-label') !== label) element.setAttribute('aria-label', label);
          if (element.getAttribute('title') !== label) element.setAttribute('title', label);
        }
      }
    }
  }

  /** The exact owned attribution root and its last reported credit visibility. */
  private attributionState?: { readonly root: HTMLElement; expanded: boolean };

  /** Installation and the first seeded compact layout set a silent baseline for later transitions. */
  private syncAttributionState(): void {
    const root = this.controlLifecycle?.ownedRoot('attribution');
    const container = this.containerEl;
    if (!root || !container || !this.isConnected || !container.contains(root)) { this.attributionState = undefined; return; }
    const seeded = this.controlLifecycle?.applyAttributionSeed();
    const expanded = attributionExpanded(root);
    const previous = this.attributionState;
    if (seeded || previous?.root !== root) { this.attributionState = { root, expanded }; return; }
    if (previous.expanded === expanded) return;
    previous.expanded = expanded;
    this.emit('lr-map-attribution-toggle', { expanded });
  }

  private syncPeerAttributionExpansion(container: HTMLElement): void {
    for (const controls of container.querySelectorAll('.maplibregl-control-container')) {
      const expanded = [...controls.querySelectorAll('.maplibregl-ctrl-attrib')].some(attributionExpanded);
      for (const node of [controls, ...controls.querySelectorAll(
        '.map-control-row, .maplibregl-ctrl-top-left, .maplibregl-ctrl-top-right, .maplibregl-ctrl-bottom-left, .maplibregl-ctrl-bottom-right',
      )]) node.part.toggle('controls-attribution-expanded', expanded);
    }
  }

  private observePeerChrome(): void {
    const container = this.containerEl;
    if (!container) return;
    syncMapControlRows(container, () => this.isConnected && this.containerEl === container);
    if (!this.isConnected || this.containerEl !== container) return;
    this.syncPeerChromeParts(container);
    this.syncPeerAttributionExpansion(container);
    if (this.observedPeerContainer === container && this.peerChromeObserver) return;
    this.stopObservingPeerChrome();
    const MutationObserverCtor = container.ownerDocument.defaultView?.MutationObserver;
    if (!MutationObserverCtor) return;
    this.observedPeerContainer = container;
    const ResizeObserverCtor = container.ownerDocument.defaultView?.ResizeObserver;
    if (ResizeObserverCtor) {
      const observer = new ResizeObserverCtor(() => this.schedulePeerControlInsets(observer, container));
      this.peerControlsResizeObserver = observer;
      // The border box, so a corner inset token that only changes padding is measured too.
      for (const corner of container.querySelectorAll<HTMLElement>(
        '.maplibregl-ctrl-top-left, .maplibregl-ctrl-top-right, .maplibregl-ctrl-bottom-left, .maplibregl-ctrl-bottom-right',
      )) this.peerControlsResizeObserver.observe(corner, { box: 'border-box' });
    }
    this.measurePeerControlInsets(container);
    const observer = new MutationObserverCtor((records) => {
      if (!this.isConnected || this.containerEl !== container || this.peerChromeObserver !== observer) return;
      const roots = new Set<Element>();
      let elementsChanged = false;
      let attributionChanged = false;
      for (const record of records) {
        if (!container.contains(record.target)) continue;
        if (record.type === 'attributes' && isElementNode(record.target)) {
          if (record.attributeName === 'class' && !record.target.matches('.maplibregl-ctrl-geolocate, .maplibregl-ctrl-attrib')) continue;
          roots.add(record.target);
          if (record.target.matches('.maplibregl-ctrl-attrib')) attributionChanged = true;
        }
        if (record.type === 'characterData') roots.add(record.target.parentElement!);
        if (record.type === 'childList' && isElementNode(record.target) && record.target.matches('.maplibregl-ctrl-scale')) roots.add(record.target);
        for (const node of record.removedNodes) if (node.nodeType === 1) elementsChanged = true;
        for (const node of record.addedNodes) {
          if (node.nodeType !== 1 || !container.contains(node)) continue;
          elementsChanged = true;
          const element = node as Element;
          if (element.matches('.maplibregl-marker[part~="marker"]')) continue;
          roots.add(element);
        }
      }
      for (const root of roots) this.syncPeerChromeParts(root);
      if (elementsChanged) syncMapControlRows(container, () => this.isConnected && this.containerEl === container && this.peerChromeObserver === observer);
      if (!this.isConnected || this.containerEl !== container || this.peerChromeObserver !== observer) return;
      if (elementsChanged || attributionChanged) {
        this.syncPeerAttributionExpansion(container);
        this.syncAttributionState();
      }
      if (elementsChanged) this.schedulePeerControlInsets(this.peerControlsResizeObserver, container);
    });
    this.peerChromeObserver = observer;
    observer.observe(container, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['disabled', 'class', 'open'] });
  }

  private syncPopupSemantics(
    key: string,
    marker: MapLibreMarkerCapability,
    popup: MapLibrePopupCapability,
  ): void {
    const markerElement = marker?.getElement?.() as HTMLElement | undefined;
    if (!markerElement) return;
    const id = this.popupId(key);
    markerElement.setAttribute('aria-controls', id);
    markerElement.setAttribute('aria-haspopup', 'dialog');
    markerElement.setAttribute('aria-expanded', popup?.isOpen?.() ? 'true' : 'false');
    const popupElement = popup?.getElement?.() as HTMLElement | undefined;
    if (!popupElement) return;
    addPartToken(markerElement, 'marker');
    addPartToken(popupElement, 'popup');
    popupElement.id = id;
    popupElement.setAttribute('role', 'dialog');
    popupElement.setAttribute('lang', this.effectiveLocale);
    popupElement.setAttribute(
      'aria-label',
      this._markerLabels.get(key) || this.effectiveMapLabel,
    );
    const popupContent = popupElement.querySelector('.maplibregl-popup-content');
    if (popupContent) addPartToken(popupContent, 'popup-content');
    const closeButton = popupElement.querySelector('.maplibregl-popup-close-button');
    if (closeButton) addPartToken(closeButton, 'popup-close-button');
    const markerLabel = this._markerLabels.get(key);
    closeButton?.setAttribute('aria-label', markerLabel
      ? this.localize('mapCloseWithLabel', undefined, { label: markerLabel })
      : this.localize('close'));
  }

  private syncMapCanvasDescription(canvas = this._map?.getCanvas?.() as HTMLCanvasElement | undefined): void {
    this.hoverReadoutDescribed = this.hoverReadout.keyboardActive;
    if (canvas) {
      const ids: string[] = [];
      if (this.legend.length || this.legendGradient.length >= 2 || this.anchorSlotPresence.hasResolved('legend') ||
        this.anchorSlotPresence.hasResolved('legend-start') || this.legendProjection.truncated || this.hasDerivedLegend()) ids.push('map-legend');
      if (this.hoverReadoutDescribed) ids.push('map-hover-readout');
      if (ids.length) canvas.setAttribute('aria-describedby', ids.join(' '));
      else canvas.removeAttribute('aria-describedby');
    }
    this.hostDescription.refresh();
  }

  private syncMapSemantics(markers = true): void {
    const canvas = this._map?.getCanvas?.() as HTMLCanvasElement | undefined;
    if (canvas) {
      canvas.setAttribute('aria-label', this.effectiveMapLabel);
      canvas.setAttribute('lang', this.effectiveLocale);
    }
    this.syncMapCanvasDescription(canvas);
    this.syncPeerChromeParts();
    if (!markers) return;
    for (const [key, marker] of this._markerInstances) {
      const markerElement = marker.getElement?.() as HTMLElement | undefined;
      if (!markerElement) continue;
      addPartToken(markerElement, 'marker');
      markerElement.setAttribute('role', 'button');
      markerElement.tabIndex = 0;
      markerElement.setAttribute(
        'aria-label',
        this._markerLabels.get(key) || this.localize('mapMarker'),
      );
      markerElement.setAttribute('lang', this.effectiveLocale);
      const popup = marker.getPopup?.();
      if (popup) this.syncPopupSemantics(key, marker, popup);
      else {
        markerElement.removeAttribute('aria-controls');
        markerElement.removeAttribute('aria-expanded');
        markerElement.removeAttribute('aria-haspopup');
      }
    }
  }

  /** A metric distance in the component locale: metres below 1 km, kilometres above. Below one
   *  metre, two significant digits keep a short non-zero segment from reading as `0 m`. */
  private formatDistance(metres: number): string {
    return metres < 1000
      ? getNumberFormat(this.effectiveLocale, { style: 'unit', unit: 'meter', unitDisplay: 'short', maximumFractionDigits: chartValueFractionDigits(metres, 0, 2) }).format(metres)
      : getNumberFormat(this.effectiveLocale, { style: 'unit', unit: 'kilometer', unitDisplay: 'short', maximumFractionDigits: metres < 10_000 ? 2 : 1 }).format(metres / 1000);
  }

  /** A metric area in the component locale: square metres below 1 km², square kilometres above;
   *  below one square metre, two significant digits keep a small area from reading as `0`. */
  private formatArea(squareMetres: number): string {
    return squareMetres < 1_000_000
      ? this.localize('mapSquareMeters', undefined, { value: getNumberFormat(this.effectiveLocale, { maximumFractionDigits: chartValueFractionDigits(squareMetres, 0, 2) }).format(squareMetres) })
      : this.localize('mapSquareKilometers', undefined, { value: getNumberFormat(this.effectiveLocale, { maximumFractionDigits: 2 }).format(squareMetres / 1_000_000) });
  }

  private drawingSummary(snapshot: LyraMapDrawingSnapshot | undefined): string | undefined {
    if (!snapshot || snapshot.vertices.length < 2) return undefined;
    const metrics = loadMapDrawingRuntime.loaded?.measureDrawing(snapshot.mode, snapshot.vertices);
    if (!metrics) return undefined;
    if (snapshot.mode === 'line') return this.localize('mapDrawingLength', undefined, { value: this.formatDistance(metrics.length) });
    return metrics.area === undefined ? undefined : this.localize('mapDrawingArea', undefined, { value: this.formatArea(metrics.area) });
  }

  private drawingLabelText(kind: 'segment' | 'closing' | 'area' | 'length', value: number): string {
    return kind === 'area' ? this.localize('mapDrawingArea', undefined, { value: this.formatArea(value) })
      : kind === 'length' ? this.localize('mapDrawingLength', undefined, { value: this.formatDistance(value) })
        : this.formatDistance(value);
  }

  private legendLimitText(): string {
    if (this.legend.length === 0) return this.localize('noData');
    return this.localize('paginationSummary', undefined, {
      start: this.formatLocaleNumber(1),
      end: this.formatLocaleNumber(this.legend.length),
      total: this.formatLocaleNumber(this.legendProjection.inputCount),
      itemLabel: this.localize('items', undefined, { count: this.legendProjection.inputCount }),
    });
  }

  /**
   * The continuous gradient bar plus its two endpoint captions, or nothing when `legendGradient`
   * holds fewer than two usable stops. Part names mirror `lr-heatmap`'s
   * `legend-lo`/`legend-hi` so a consumer styling both components learns one vocabulary.
   */
  /**
   * The swatch-plus-label pair every legend row renders: directly inside the row when the row is
   * inert, and inside the row's toggle button when `legendInteractive` has made it operable. One
   * source of truth, so the two branches can never drift, and an unset map renders the plain
   * inert row markup.
   */
  private renderLegendRowContent(entry: LyraMapLegendEntry, noData?: CanonicalChoroplethNoData): TemplateResult {
    const paint = sanitizeCssColor(entry.color);
    return html`${entry.icon
                      ? html`<span
                          part="legend-swatch"
                          data-pattern=${entry.pattern}
                          data-icon="true"
                          aria-hidden="true"
                          inert
                          style=${styleMap(paint ? { color: paint } : {})}
                          >${renderLegendIcon(entry.icon)}</span
                        >`
                      : html`<span
                          part="legend-swatch"
                          data-pattern=${entry.pattern}
                          aria-hidden="true"
                          inert
                          style=${styleMap({ backgroundColor: paint, border: noData?.strokeWidth && noData.strokeColor ? `${noData.strokeWidth}px solid ${noData.strokeColor}` : undefined })}
                        ></span>`}
                    <span>${entry.label}</span>`;
  }

  /**
   * Flips one category's visibility from a legend toggle activation.
   *
   * `hiddenCategories` is a key set, so every row carrying the activated key flips together --
   * self-consistent by construction rather than by a per-row visibility flag that two rows
   * describing one category could disagree about.
   */
  private toggleLegendCategory(entry: LyraMapLegendEntry, index: number): void {
    const value = entry.value;
    const connection = this._connectGeneration;
    const current = (): boolean => this.isConnected && this._connectGeneration === connection &&
      this.legendInteractive && this.legend[index] === entry && !this.mapInteractionBlocked();
    if (value === undefined || !current()) return;
    const hidden = this.hiddenCategories;
    const wasHidden = hidden.includes(value);
    const next = wasHidden ? hidden.filter((key) => key !== value) : [...hidden, value];
    requestThenCommit({
      guard: this.categoriesGuard, requestDetail: { value, visible: wasHidden, hiddenCategories: [...next] },
      emitRequest: (detail, init: { cancelable: true }) => this.emit('lr-map-legend-toggle-request', detail, init),
      commit: () => {
        if (!current()) return;
        this.hiddenCategories = next;
        this.announceLegendVisibility(entry, wasHidden);
      },
    });
  }

  /**
   * The state change belongs in a live region because the thing that changed -- the map, and the
   * legend row's own styling -- is not the focused element, and `aria-pressed` alone only reports
   * the button's new state once focus is already on it.
   */
  private announceLegendVisibility(entry: LyraMapLegendEntry, nowVisible: boolean): void {
    this.announcements.announcePolite(
      this.localize(nowVisible ? 'legendTypeShown' : 'legendTypeHidden', undefined, {
        label: entry.label,
      }),
    );
  }

  /**
   * One legend row. Extracted verbatim from the list template so the grouped and ungrouped section
   * paths below render the same node rather than two copies that can drift.
   *
   * `aria-posinset`/`aria-setsize` deliberately stay whole-key values inside a section too.
   * `aria-setsize` already reports the *input* count rather than the rendered one, so a bounded key
   * stays honest; per-section input counts do not exist, because a row dropped by the bound carries
   * no attributable group. A section adds a labelled sub-region; it does not renumber the key.
   */
  private renderLegendRow(entry: LyraMapLegendEntry, index: number): TemplateResult {
    const key = entry.value;
    const interactive = this.legendInteractive && key !== undefined;
    const visible = key === undefined || !this.hiddenCategories.includes(key);
    const checkbox = this.legendControlRole === 'checkbox';
    return html`<div
                    class="legend-row"
                    role="listitem"
                    aria-posinset=${String(index + 1)}
                    aria-setsize=${String(this.legendProjection.inputCount)}
                  >
                    ${interactive
                      ? html`<button
                          part=${visible ? 'legend-toggle' : 'legend-toggle legend-toggle-hidden'}
                          type="button"
                          role=${checkbox ? 'checkbox' : nothing}
                          aria-pressed=${checkbox ? nothing : visible ? 'true' : 'false'}
                          aria-checked=${checkbox ? (visible ? 'true' : 'false') : nothing}
                          ?disabled=${this.interactionBlocked}
                          @click=${(): void => this.toggleLegendCategory(entry, index)}
                        >${this.renderLegendRowContent(entry)}</button>`
                      : this.renderLegendRowContent(entry)}
                  </div>`;
  }

  /**
   * The row list's children: bare rows when no admitted entry carries a `group`, and otherwise one
   * `role="group"` per CONSECUTIVE run sharing a group name, with ungrouped rows left exactly where
   * they were declared. A legend that uses no sections renders one flat
   * list of rows with no group wrappers.
   *
   * `group` is caller-supplied data: the heading renders it verbatim and never resolves it through
   * the locale catalog.
   *
   * Each section owns its OWN `role="list"` rather than the sections sitting directly inside the
   * outer one. `list` requires `listitem` children, and a `group` is not one -- axe reports both
   * `aria-required-children` on the outer list and `aria-required-parent` on every row inside the
   * group, critical, which is how this shape was caught. So a grouped legend renders one list per
   * run (including each ungrouped run) and the outer element drops its own `role`, while an
   * ungrouped legend keeps the single `role="list"` it has always had.
   */
  private renderLegendRows(): unknown {
    if (!this._legendGrouped) {
      return this.legend.map((entry, index) => this.renderLegendRow(entry, index));
    }
    const sections: { group: string | undefined; rows: TemplateResult[] }[] = [];
    this.legend.forEach((entry, index) => {
      const row = this.renderLegendRow(entry, index);
      const open = sections[sections.length - 1];
      if (open && open.group === entry.group) open.rows.push(row);
      else sections.push({ group: entry.group, rows: [row] });
    });
    return sections.map((section, sectionIndex) => {
      const rows = html`<div class="legend-section-list" role="list">${section.rows}</div>`;
      if (section.group === undefined) return rows;
      const headingId = `map-legend-group-${sectionIndex}`;
      return html`<div
                    class="legend-group"
                    part="legend-group"
                    role="group"
                    aria-labelledby=${headingId}
                  >
                    <div
                      class="legend-group-heading"
                      part="legend-group-heading"
                      id=${headingId}
                    >${section.group}</div>
                    ${rows}
                  </div>`;
    });
  }

  /** Whether `choroplethLegend` currently derives anything to show. */
  private hasDerivedLegend(): boolean {
    const derived = this.derivedLegend;
    return derived.rows.length > 0 || derived.gradient.length >= 2;
  }

  private renderLegendGradient(): TemplateResult | typeof nothing {
    const explicit = this.legendGradient;
    const derived = this.derivedLegend;
    // An authored gradient replaces the derived one outright; only the ticks may mix, and an
    // assigned list (even an empty one) always wins over the derived interior stops.
    const stops = explicit.length >= 2 ? explicit : derived.gradient;
    if (stops.length < 2) return nothing;
    const interpolation = explicit.length >= 2
      ? (this.legendIsLine ? 'linear' : this.canonicalChoropleth?.interpolation)
      : derived.interpolation;
    const lo = stops[0]!;
    const hi = stops[stops.length - 1]!;
    if (this.gradientImage?.stops !== stops || this.gradientImage.interpolation !== interpolation) {
      this.gradientImage = { stops, interpolation, image: choroplethLegendGradientImage(stops, interpolation) };
    }
    const image = this.gradientImage.image;
    const ticks = this._legendGradientTicksAssigned || explicit.length >= 2
      ? this.legendGradientTicks
      : derived.ticks;
    const marks = hi[0] > lo[0] ? ticks.filter((tick) => tick.value >= lo[0] && tick.value <= hi[0]) : [];
    const locale = this.effectiveLocale;
    const format = (value: number): string => formatChartValue(value, locale);
    const bar = html`<span
        part="legend-gradient"
        class="gradient-bar"
        aria-hidden="true"
        inert
        style=${styleMap({ backgroundImage: image })}
      ></span>`;
    return html`<div class="legend-gradient" ?hidden=${this.legendCollapsed}>
      <span part="legend-lo">${this.legendGradientLoLabel ?? format(lo[0])}</span>
      ${marks.length === 0
        ? bar
        : html`<span class="gradient-track">${bar}<span class="gradient-ticks" part="legend-ticks">${marks.map(
            (tick) => html`<span
              part="legend-tick"
              style=${styleMap({ '--_lr-map-tick-position': `${compactGradientPercent(finiteRatio(tick.value, lo[0], hi[0]) * 100)}%` })}
              >${tick.label ?? format(tick.value)}</span
            >`,
          )}</span></span>`}
      <span part="legend-hi">${this.legendGradientHiLabel ?? format(hi[0])}</span>
    </div>`;
  }

  /** Swatch rows derived from the choropleth (step bands, no data), in their own labelled list. */
  private renderDerivedLegendRows(): TemplateResult | typeof nothing {
    const rows = this.derivedLegend.rows;
    if (rows.length === 0) return nothing;
    return html`<div class="legend-list" part="legend-derived" role="list" ?hidden=${this.legendCollapsed}>${rows.map((entry, index) => html`<div
        class="legend-row"
        role="listitem"
        aria-posinset=${String(index + 1)}
        aria-setsize=${String(rows.length)}
      >${this.renderLegendRowContent(entry, index === rows.length - 1 ? this.canonicalChoropleth?.noData : undefined)}</div>`)}</div>`;
  }

  /** Writes the observed `controlsAvoid` overlap onto `[part="base"]` as private inset edges that
   * fold the authored `--lr-map-controls-inset-*` in; a free edge is removed, so the public token
   * alone applies exactly as before. Re-run after the first render. */
  private applyControlsAvoid(): void {
    const base = this.shadowRoot?.querySelector<HTMLElement>('[part="base"]');
    if (!base) return;
    const area = this.controlsAvoidance?.area;
    for (const [key, edge] of [['blockStart', 'block-start'], ['blockEnd', 'block-end'], ['inlineStart', 'inline-start'], ['inlineEnd', 'inline-end']] as const) {
      const name = `--_lr-map-controls-inset-${edge}`, value = area?.[key];
      if (value) base.style.setProperty(name, `calc(var(--lr-map-controls-inset-${edge}, 0px) + ${value}px)`);
      else base.style.removeProperty(name);
    }
  }

  /** Scrubber keys are pinned in script: `step="any"` leaves native arrow steps engine-defined, and
   *  Left/Right follow the mirrored slider under RTL. Arrows move 1% of the track, Page keys 10%. */
  private onPlaybackPositionKeyDown = (event: KeyboardEvent): void => {
    if (isHandledOrComposingKey(event)) return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
      if (isSliderKey(event.key)) preserveRangeKeyboardShortcut(event);
      return;
    }
    const first = this.trackPoints[0]?.time ?? 0;
    const span = (this.trackPoints.at(-1)?.time ?? first) - first;
    if (!(span > 0) || this.interactionBlocked) return;
    const current = Math.min(span, Math.max(0, this.trackTime - first));
    const step = span / 100, page = span / 10, forward = this.effectiveDirection === 'rtl' ? -1 : 1;
    let target: number;
    switch (event.key) {
      case 'ArrowRight': target = current + forward * step; break;
      case 'ArrowLeft': target = current - forward * step; break;
      case 'ArrowUp': target = current + step; break;
      case 'ArrowDown': target = current - step; break;
      case 'PageUp': target = current + page; break;
      case 'PageDown': target = current - page; break;
      case 'Home': target = 0; break;
      case 'End': target = span; break;
      default: return;
    }
    event.preventDefault();
    this.seekTrack(first + Math.min(span, Math.max(0, target)));
  };

  private renderPlaybackControls(): TemplateResult {
    const start = this.trackPoints[0]?.time ?? 0;
    const duration = (this.trackPoints.at(-1)?.time ?? start) - start;
    const elapsed = this.trackTime - start;
    const disabled = duration <= 0 || this.interactionBlocked;
    const playing = this.playbackPlaying;
    const timeLabel = this.localize('avPlayerPosition', undefined, {
      current: formatMediaTime(elapsed / 1_000, this.effectiveLocale),
      duration: formatMediaTime(duration / 1_000, this.effectiveLocale),
    });
    return html`<div part="playback-controls" role="group" aria-label=${this.localize('mapPlaybackControls')}>
      <button part="playback-toggle" type="button" aria-label=${this.localize(playing ? 'pause' : 'play')}
        ?disabled=${disabled} @click=${() => { if (this.playbackPlaying) this.pauseTrack(); else this.playTrack(); }}>
        ${playing ? pauseIcon() : playIcon()}
      </button>
      <input part="playback-position" type="range" min="0" max=${duration} step="any"
        .value=${String(elapsed)} aria-label=${this.localize('playbackPosition')} aria-valuetext=${timeLabel}
        ?disabled=${disabled} @keydown=${this.onPlaybackPositionKeyDown}
        @input=${(event: Event) => { this.seekTrack((this.trackPoints[0]?.time ?? 0) + (event.currentTarget as HTMLInputElement).valueAsNumber); }}>
      <span part="playback-time" aria-hidden="true">${timeLabel}</span>
      <select part="playback-rate" aria-label=${this.localize('avPlayerPlaybackRate')} ?disabled=${disabled}
        @change=${(event: Event) => { this.playbackSpeed = Number((event.currentTarget as HTMLSelectElement).value); }}>
        ${withCurrentRate(MAP_PLAYBACK_RATES, this.playbackSpeed).map(rate => html`<option value=${rate}
          .selected=${booleanProperty(rate === this.playbackSpeed)}>${this.localize('avPlayerRateOption', undefined, {
            rate: formatPlaybackRate(rate, this.effectiveLocale),
          })}</option>`)}
      </select>
      <button part="playback-follow-button" type="button" ?disabled=${disabled}
        aria-pressed=${String(this.playbackFollow)}
        @click=${() => { this.playbackFollow = !this.playbackFollow; }}>${this.localize('mapPlaybackFollow')}</button>
    </div>`;
  }

  override render(): TemplateResult {
    const drawing = this.drawingController;
    const drawingSummary = this.drawingMeasurements ? this.drawingSummary(drawing?.snapshot) : undefined;
    const placeholder = !this.failure && !this.loading && !this._map;
    // Before construction every requested control is outlined; afterwards only pending installations.
    const initializationControls = placeholder
      ? [...normalizeMapControlOptions(this.controls).controls.values()].sort((a, b) => a.order - b.order)
      : !this.failure && !this.loading && this._map ? this.controlOutlines : [];
    // Flush template: no formatting text sits between rendered nodes, so an inherited
    // `white-space: pre*` cannot turn indentation into blank lines or shift the chrome.
    const outlines = html`<div class="initialization-controls" part="initialization-controls controls" aria-hidden="true" inert>${
      (['top', 'bottom'] as const).map(row => html`<div class="initialization-row initialization-row-${row}" part=${row === 'top' ? 'controls-top' : 'controls-bottom'}>${
        (['left', 'right'] as const).map(side => html`<div class="initialization-corner initialization-corner-${side}" part=${{
          'top-left': 'initialization-corner controls-top-left', 'top-right': 'initialization-corner controls-top-right',
          'bottom-left': 'initialization-corner controls-bottom-left', 'bottom-right': 'initialization-corner controls-bottom-right',
        }[`${row}-${side}`]}>${
          initializationControls.filter(control => control.position === `${row}-${side}`).map(control => html`<span part=${{
            navigation: 'initialization-control initialization-navigation', scale: 'initialization-control initialization-scale',
            geolocate: 'initialization-control initialization-geolocate', attribution: 'initialization-control initialization-attribution',
            globe: 'initialization-control initialization-globe', terrain: 'initialization-control initialization-terrain',
          }[control.kind]} data-control=${control.kind}></span>`)}</div>`)}</div>`)}</div>`;
    // Lit's own whitespace/comment marker nodes around the `${...}` binding mean
    // `[part="legend"]` is never truly `:empty` in CSS even with zero entries, so
    // the panel is omitted only when both the bounded legend and its projection result are empty
    // rather than relying on a CSS `:empty` selector that can never match.
    //
    // The legend's `aria-controls` names the map container, which exists only once the peer has
    // settled successfully: while loading, and on every failure, the attribute is dropped rather
    // than left pointing at an id that is not in the tree. A dangling idref is an ARIA violation
    // in its own right (axe reports it critical), and the legend is exactly the element a screen
    // reader would follow from.
    return html`<div part="base" aria-busy=${String(this.constructionBusy)}>${
        this.failure
          ? html`<div part="error">${this.failureMessage()}</div>`
          : this.loading
            ? html`<span class="sr-only">${this.localize('loading')}</span><lr-skeleton shape="rect" .announce=${false}></lr-skeleton>`
            : html`<div part="container" id="map-container" tabindex="-1" lang=${this.effectiveLocale}></div>`}${
        placeholder ? html`<div part="initialization-placeholder">${
          this.awaitingActivation
            ? html`<button type="button" part="initialization-activate" aria-label=${this.localize('mapActivate')}><span class="activate-label" part="initialization-activate-label">${this.localize('mapActivate')}</span></button>`
            : html`<span class="sr-only">${this.localize('loading')}</span>`}<lr-skeleton class="initialization-skeleton" part="initialization-skeleton" shape="rect" .announce=${false}></lr-skeleton>${
          outlines}</div>` : initializationControls.length ? outlines : nothing}${
        this.renderGeographicScene()}${
        this.hashIssue || this.controlIssue || this.sceneControlIssue || this.exportIssue || this.dataLayerIssue || this.styleIssue || this.featureStateIssue || this.drawingIssue ? html`<div class="configuration-errors">${
          this.hashIssue || this.controlIssue || this.sceneControlIssue ? html`<div part="configuration-error">${this.configurationMessage(this.hashIssue ?? this.controlIssue ?? 'mapControlUnavailable')}</div>` : nothing}${
          this.exportIssue ? html`<div part="configuration-error">${this.localize('mapExportUnavailable')}</div>` : nothing}${
          this.dataLayerIssue || this.styleIssue ? html`<div part="configuration-error">${this.localize('mapInitializationFailed')}</div>` : nothing}${
          this.featureStateIssue ? html`<div part="configuration-error">${this.localize('mapFeatureStateUnavailable')}</div>` : nothing}${
          this.drawingIssue ? html`<div part="configuration-error">${this.drawingErrorMessage()}</div>` : nothing}</div>` : nothing}${
        this.pickMode && !this.failure && !this.loading ? html`<div part="pick-controls"><button type="button" part="pick-center" ?disabled=${this.interactionBlocked} @click=${this.pickMapCenter}>${this.localize('mapPickAtCenter')}</button><button
          type="button" part="pick-cancel" ?disabled=${this.interactionBlocked} @click=${this.cancelMapPick}>${this.localize('mapCancelPick')}</button></div>` : nothing}${
        (this.drawMode === 'line' || this.drawMode === 'polygon' || drawing?.editing) && !this.pickMode && !this.failure && !this.loading ? html`<div part="drawing-controls" role="group" aria-label=${this.localize('mapDrawingControls')}><button
          type="button" part="drawing-add" ?disabled=${this.interactionBlocked || !drawing?.active || drawing.editing} @click=${this.drawMapCenter}>${this.localize('mapDrawAtCenter')}</button><button
          type="button" part="drawing-undo" ?disabled=${this.interactionBlocked || !drawing?.snapshot?.vertices.length || drawing.editing} @click=${() => this.undoDrawing()}>${this.localize('mapUndoDrawing')}</button><button
          type="button" part="drawing-complete" ?disabled=${this.interactionBlocked || !drawing?.active} @click=${() => this.completeDrawing()}>${this.localize('mapCompleteDrawing')}</button><button
          type="button" part="drawing-cancel" ?disabled=${this.interactionBlocked} @click=${() => this.cancelDrawing()}>${this.localize('mapCancelDrawing')}</button><span
          part="drawing-status">${this.localize('mapDrawingVertices', undefined, { count: this.formatLocaleNumber(drawing?.snapshot?.vertices.length ?? 0) })}</span>${
          drawingSummary ? html`<span part="drawing-summary">${drawingSummary}</span>` : nothing}</div>` : nothing}${
        this.drawingMeasurements && drawing?.labels.length ? html`<div part="drawing-measurements" aria-hidden="true">${drawing.labels.map(label => html`<span
          part="drawing-measurement" data-kind=${label.kind} style=${styleMap({ left: `${label.x}px`, top: `${label.y}px` })}
          >${this.drawingLabelText(label.kind, label.value)}</span>`)}</div>` : nothing}${
        drawing?.handles.length ? html`<span id="drawing-edit-instructions" class="sr-only">${this.localize('mapDrawingEditInstructions')}</span><div
          part="drawing-handles">${drawing.handles.map(handle => html`<button type="button" part="drawing-vertex"
            style=${styleMap({ left: `${handle.x}px`, top: `${handle.y}px` })} tabindex=${handle.index === drawing.selected ? '0' : '-1'}
            aria-label=${this.localize('mapDrawingVertex', undefined, { index: this.formatLocaleNumber(handle.index + 1) })} aria-describedby="drawing-edit-instructions"
            ?disabled=${this.interactionBlocked} @focus=${() => { drawing.select(handle.index); }}
            @pointerdown=${(event: PointerEvent) => { this.suppressDrawingClick = false; drawing.begin(event, handle.index); }}
            @keydown=${(event: KeyboardEvent) => drawing.vertexKey(event, handle.index)}
            @click=${(event: MouseEvent) => { event.preventDefault(); event.stopPropagation(); }}><span aria-hidden="true"></span></button>`)}</div>` : nothing}${
        this.coordinateMenu && this.coordinateTarget ? keyed(this.coordinateTarget, this.renderCoordinateMenu(this.coordinateTarget)) : nothing}${
        this.hoverFormatter ? this.hoverReadout.render(this.containerEl, () => this.effectiveDirection) : nothing}<div
        class="anchor-boundary" aria-hidden="true"></div><div part="anchor" hidden @focusin=${this.onAnchorFocus}><div part="anchor-body"><slot
          name="anchor" @slotchange=${this.onAnchorSlotChange}></slot></div>${this.anchorClosable ? this.renderAnchorClose() : nothing}</div>${
        this.anchorSlotPresence.has('anchors') ? html`<slot name="anchors" @slotchange=${this.onAnchorsSlotChange}></slot>` : nothing}${
        this.legend.length ||
        this.legendProjection.truncated ||
        this.legendGradient.length ||
        this.hasDerivedLegend() ||
        this.anchorSlotPresence.hasResolved('legend') ||
        this.anchorSlotPresence.hasResolved('legend-start')
          ? html`<div
              part="legend"
              id="map-legend"
              role="group"
              aria-label=${this.localize('mapLegend')}
              aria-controls=${this.failure || this.loading ? nothing : 'map-container'}
              data-truncated=${String(this.legendProjection.truncated)}
              data-placement=${this.legendPlacement}
              data-clearance=${this.legendClearance}
            ><slot name="legend-start"></slot><div class="glass-scroll-layer" aria-hidden="true"></div>${
              this.renderLegendDisclosure()}${
              this.renderLegendGradient()}<div
                class="legend-list"
                role=${this.legend.length > 0 && !this._legendGrouped ? 'list' : nothing}
                id=${this.legendCollapsible ? 'map-legend-list' : nothing}
                ?hidden=${this.legendCollapsed}
              >${this.renderLegendRows()}</div>${
              this.renderDerivedLegendRows()}${
              this.legendProjection.truncated
                ? html`<div id="map-legend-limit" part="legend-limit" ?hidden=${this.legendCollapsed}>${this.legendLimitText()}</div>`
                : nothing}<slot name="legend" ?hidden=${this.legendCollapsed}></slot></div>`
          : nothing}</div>${this.playbackControls ? this.renderPlaybackControls() : nothing}`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-map': LyraMap;
  }
}
