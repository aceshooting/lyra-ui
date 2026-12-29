import { collectionSupport } from '../../../internal/collection-snapshot.js';
import type { TemplateResult, PropertyValues } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import type { Feature } from 'geojson';
import { LyraElement } from '../../../internal/lyra-element.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { trueDefaultBooleanConverter, blankNumberConverter, declaredDefaultConverter, optionalStringConverter } from '../../../internal/converters.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { MAP_ANCHOR_SEAM, type MapAnchorChild, type MapAnchorOwnerOperation } from './map-anchor-seam.js';
import { loadMaplibre, loadModularMap } from './map-loader.js';
import { styles } from './map.styles.js';
import { normalizeMapProjection } from './map-readers.js';
import { MapSession } from './map-engine-session.js';
import { MapHostPropertyStore } from './map-host-props.js';
import type { LyraMapLayerChangeDetail } from './map-layers-control.js';
import {
  ANCHOR_CLOSE_APPEARANCE,
  attachMapThemeWatcher,
  awaitMapUpdateComplete,
  createMapViewState,
  DRAW_MODE,
  DRAWING_COMPLETE_BEHAVIOR,
  DRAWING_FINISH_BEHAVIOR,
  HASH_FORMAT,
  LEGEND_CLEARANCE,
  LEGEND_CONTROL_ROLE,
  LEGEND_FLOW,
  LEGEND_PLACEMENT,
  MAP_ENGINE,
} from './map-view-state.js';
import type {
  LyraMapAnchorAvoidObstacle, LyraMapAnchorBoundary, LyraMapAnchorCloseAppearance,
  LyraMapAnchorCloseDetail, LyraMapAnchorDisconnectDetail, LyraMapAnchorSafeArea,
  LyraMapAttributionToggleDetail, LyraMapBasemapInteraction, LyraMapBounds, LyraMapCameraInterruptDetail,
  LyraMapCameraOptions, LyraMapCanvasTarget, LyraMapChoroplethLayer, LyraMapControls,
  LyraMapCoordinateCopyDetail, LyraMapDataLayer, LyraMapDrawingCancelDetail, LyraMapDrawingCompleteBehavior,
  LyraMapDrawingFinishBehavior, LyraMapDrawingMode, LyraMapDrawingSnapshot, LyraMapDrawingVertexEndDetail,
  LyraMapEngine, LyraMapFeatureHit, LyraMapFeatureOrigin, LyraMapFeatureState, LyraMapFeatureStateTarget,
  LyraMapFitBoundsOptions, LyraMapGeolocateDetail, LyraMapGeolocateErrorDetail,
  LyraMapGeolocateOutOfBoundsDetail, LyraMapHashFormat, LyraMapHoverReadoutFormatter, LyraMapImage,
  LyraMapImageExportErrorDetail, LyraMapImageExportOptions, LyraMapImageProvider, LyraMapInitialization,
  LyraMapInstance, LyraMapInteractionDetail, LyraMapInteractionPosition, LyraMapLegendAvoidTarget,
  LyraMapLegendClearance, LyraMapLegendControlRole, LyraMapLegendEntry, LyraMapLegendFlow,
  LyraMapLegendGradientTick, LyraMapLegendPanelToggleDetail, LyraMapLegendPlacement, LyraMapLegendProjection,
  LyraMapLegendToggleDetail, LyraMapMarker, LyraMapMarkerActivationDetail, LyraMapMoveDetail,
  LyraMapOverlayGroup, LyraMapOverlayGroupOptions, LyraMapOverlays, LyraMapPadding, LyraMapPickDetail,
  LyraMapPlaybackPaint, LyraMapPlaybackProgressDetail, LyraMapPlaybackTrackOptions, LyraMapPoint,
  LyraMapPointerDetail, LyraMapProjection, LyraMapProjectionChangeDetail, LyraMapReadinessDetail,
  LyraMapResolvedFeatureStateTarget, LyraMapScene, LyraMapSceneActivateDetail, LyraMapSceneStateDetail,
  LyraMapSourceDataDiff, LyraMapStyleLayer, LyraMapStyleOverride, LyraMapStyleSource,
  LyraMapStyleSpecification, LyraMapTerrain, LyraMapTerrainChangeDetail, LyraMapTrackPoint,
  LyraMapViewChangeDetail, LyraMapVisibleBoundsOptions,
} from './map-types.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_avPlayerPlaybackRate, LYRA_DEFAULT_avPlayerPosition, LYRA_DEFAULT_avPlayerRateOption, LYRA_DEFAULT_imageViewerFailedToLoad, LYRA_DEFAULT_mapActivate, LYRA_DEFAULT_mapBasemap, LYRA_DEFAULT_mapCancelDrawing, LYRA_DEFAULT_mapCancelPick, LYRA_DEFAULT_mapCloseWithLabel, LYRA_DEFAULT_mapCompleteDrawing, LYRA_DEFAULT_mapControlUnavailable, LYRA_DEFAULT_mapCopyCoordinates, LYRA_DEFAULT_mapDrawAtCenter, LYRA_DEFAULT_mapDrawingArea, LYRA_DEFAULT_mapDrawingControls, LYRA_DEFAULT_mapDrawingDuplicateVertex, LYRA_DEFAULT_mapDrawingEditInstructions, LYRA_DEFAULT_mapDrawingInvalidCoordinate, LYRA_DEFAULT_mapDrawingInvalidGeometry, LYRA_DEFAULT_mapDrawingLength, LYRA_DEFAULT_mapDrawingTooFewVertices, LYRA_DEFAULT_mapDrawingUnavailable, LYRA_DEFAULT_mapDrawingVertex, LYRA_DEFAULT_mapDrawingVertexLimit, LYRA_DEFAULT_mapDrawingVertices, LYRA_DEFAULT_mapExportUnavailable, LYRA_DEFAULT_mapFeatureStateUnavailable, LYRA_DEFAULT_mapFeedback, LYRA_DEFAULT_mapGeolocateError, LYRA_DEFAULT_mapGeolocateFindLocation, LYRA_DEFAULT_mapGeolocateOutOfBounds, LYRA_DEFAULT_mapGeolocatePermissionDenied, LYRA_DEFAULT_mapGeolocatePositionUnavailable, LYRA_DEFAULT_mapGeolocateTimeout, LYRA_DEFAULT_mapGeolocateUnavailable, LYRA_DEFAULT_mapGlobe, LYRA_DEFAULT_mapHashConflict, LYRA_DEFAULT_mapHashInvalid, LYRA_DEFAULT_mapInitializationFailed, LYRA_DEFAULT_mapLayers, LYRA_DEFAULT_mapLegend, LYRA_DEFAULT_mapMarker, LYRA_DEFAULT_mapMissingLibrary, LYRA_DEFAULT_mapOpenInMaps, LYRA_DEFAULT_mapPickAtCenter, LYRA_DEFAULT_mapPlaybackControls, LYRA_DEFAULT_mapPlaybackFollow, LYRA_DEFAULT_mapResetNorth, LYRA_DEFAULT_mapScaleFeet, LYRA_DEFAULT_mapScaleKilometers, LYRA_DEFAULT_mapScaleMeters, LYRA_DEFAULT_mapScaleMiles, LYRA_DEFAULT_mapScaleNauticalMiles, LYRA_DEFAULT_mapScene, LYRA_DEFAULT_mapSceneArc, LYRA_DEFAULT_mapSceneEmpty, LYRA_DEFAULT_mapSceneInvalid, LYRA_DEFAULT_mapSceneLimit, LYRA_DEFAULT_mapSceneMarker, LYRA_DEFAULT_mapSceneModel, LYRA_DEFAULT_mapSceneNext, LYRA_DEFAULT_mapScenePage, LYRA_DEFAULT_mapScenePartial, LYRA_DEFAULT_mapScenePath, LYRA_DEFAULT_mapScenePrevious, LYRA_DEFAULT_mapSceneUnavailable, LYRA_DEFAULT_mapSquareKilometers, LYRA_DEFAULT_mapSquareMeters, LYRA_DEFAULT_mapStyleRequired, LYRA_DEFAULT_mapTerrain, LYRA_DEFAULT_mapToggleAttribution, LYRA_DEFAULT_mapUndoDrawing, LYRA_DEFAULT_mapWebglUnavailable, LYRA_DEFAULT_play, LYRA_DEFAULT_playbackPosition } from '../../../internal/default-strings/media.generated.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_close, LYRA_DEFAULT_copiedToClipboard, LYRA_DEFAULT_copyFailed, LYRA_DEFAULT_items, LYRA_DEFAULT_keyValueInputLimitReached, LYRA_DEFAULT_legendTypeHidden, LYRA_DEFAULT_legendTypeShown, LYRA_DEFAULT_loading, LYRA_DEFAULT_map, LYRA_DEFAULT_noData, LYRA_DEFAULT_paginationSummary, LYRA_DEFAULT_pause, LYRA_DEFAULT_treeLimit, LYRA_DEFAULT_zoomIn, LYRA_DEFAULT_zoomOut } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export { LyraMapImageExportError } from './map-image-export-error.js';
export { LYRA_MAP_EMPTY_STYLE } from './map-empty-style.js';
export { buildGeoJsonPropertyDiff } from './map-geojson-diff.js';
export type * from './map-types.js';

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
  'lr-map-marker-activate': CustomEvent<LyraMapMarkerActivationDetail>;
  'lr-map-legend-toggle-request': CustomEvent<LyraMapLegendToggleDetail>;
  'lr-map-layer-change': CustomEvent<LyraMapLayerChangeDetail>;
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
 * `<lr-map>` — modular MapLibre-compatible web-component map with declarative legend, choropleth,
 * markers, `dataLayers`, overlays, anchors, drawing, playback, and peer-neutral camera/readiness
 * APIs. Requires WebGL2 and an explicit `mapStyle`; defaults to `@aceshooting/lyra-map` (`engine="modular"`),
 * or selects `maplibre-gl` with `engine="maplibre"`.
 *
 * @customElement lr-map
 * @attr {'true' | 'false'} aria-busy - Author-controlled busy indicator on the map host.
 * @slot anchor - Content placed at `anchorLngLat`, following camera moves and clipped to the map.
 * @slot anchor-close-icon - Replaces the default close glyph under `anchorCloseAppearance = 'icon'`.
 * @slot anchors - `<lr-map-anchor>` children (or wrapper elements containing them).
 * @slot legend - Custom content rendered at the end of the legend panel.
 * @slot legend-start - Custom content rendered at the start of the legend panel.
 * @slot legend-before - Sibling cards stacked before the legend panel inside `legend-stack`.
 * @slot legend-after - Sibling cards stacked after the legend panel inside `legend-stack`.
 * @event lr-map-load - Underlying map loaded.
 * @event lr-map-geolocate - Geolocation update (`LyraMapGeolocateDetail`).
 * @event lr-map-geolocate-error - Sanitized geolocation failure (`LyraMapGeolocateErrorDetail`).
 * @event lr-map-geolocate-out-of-bounds - Location outside `maxBounds`.
 * @event lr-map-export-error - Sanitized image-export failure (`LyraMapImageExportErrorDetail`).
 * @event lr-map-attribution-toggle - Non-cancelable notification when owned attribution visibility changes.
 * @event lr-map-playback-progress - Track playback advanced or seeked (`LyraMapPlaybackProgressDetail`).
 * @event lr-map-playback-ended - Track playback reached the final observation.
 * @event lr-map-style-load - Style, overlays, images, and overrides restored (`LyraMapReadinessDetail`).
 * @event lr-map-idle - Non-cancelable. Style, camera, sources, and preparation are idle (`LyraMapReadinessDetail`).
 * @event lr-map-legend-toggle-request - Cancelable legend category visibility proposal.
 * @event lr-map-legend-panel-toggle-request - Cancelable legend disclosure proposal.
 * @event lr-map-marker-activate - Cancelable marker activation before popup toggle.
 * @event lr-map-feature-enter - Pointer entered an admitted feature.
 * @event lr-map-feature-leave - Pointer left an admitted feature.
 * @event lr-map-pointer-move - Frame-throttled pointer coordinate over the map.
 * @event lr-map-pointer-leave - Pointer left the map.
 * @event lr-map-contextmenu - Cancelable coordinate context-menu interaction.
 * @event lr-map-coordinate-copy - Coordinate clipboard write result.
 * @event lr-map-projection-change - Non-cancelable. Component-owned globe control committed a projection change.
 * @event lr-map-camera-interrupt - Non-cancelable. A camera session action was interrupted externally.
 * @event lr-map-terrain-change - Non-cancelable. Component-owned terrain control committed a terrain change.
 * @event lr-map-pick - Pick-mode coordinate/feature selection (`LyraMapPickDetail`).
 * @event lr-map-projection-change-request - Cancelable globe projection proposal.
 * @event lr-map-terrain-change-request - Cancelable terrain proposal.
 * @event lr-map-pick-cancel-request - Cancelable pick-cancel proposal.
 * @event lr-map-pick-cancel - Pick mode cancelled.
 * @event lr-map-anchor-disconnect - Child anchor disconnected from the map.
 * @event lr-map-anchor-close-request - Cancelable slot anchor close proposal.
 * @event lr-map-anchor-close - Slot anchor closed.
 * @event lr-map-draw-start - Drawing started after first vertex.
 * @event lr-map-draw-change - Drawing snapshot changed.
 * @event lr-map-draw-complete - Valid drawing completed.
 * @event lr-map-draw-cancel - Drawing cancelled.
 * @event lr-map-draw-vertex-end - Vertex drag finished.
 * @event lr-map-click - Map click or `keyboardActivation` hit detail.
 * @event lr-map-view-change - Settled camera after gesture, fit, or command.
 * @event lr-map-move - Frame-throttled live camera position.
 * @event lr-map-scene-state - Geographic scene status (`LyraMapSceneStateDetail`).
 * @event lr-map-scene-activate - Interactive scene object or layer activated.
 * @event lr-map-layer-change - Layers-control selection change (`LyraMapLayerChangeDetail`).
 * @csspart base - Root map wrapper.
 * @csspart container - Map container owning the canvas.
 * @csspart error - Localized initialization failure fallback.
 * @csspart configuration-error - Localized configuration feedback.
 * @csspart initialization-placeholder - Deferred construction placeholder.
 * @csspart initialization-activate - Activation button for `initialization="interaction"`.
 * @csspart initialization-activate-label - Visible prompt inside `initialization-activate`.
 * @csspart initialization-skeleton - Placeholder skeleton.
 * @csspart initialization-controls - Pending-control container (also `controls`).
 * @csspart initialization-corner - Pending control corner.
 * @csspart initialization-control - Pending requested control outline.
 * @csspart initialization-navigation - Pending navigation outline.
 * @csspart initialization-scale - Pending scale outline.
 * @csspart initialization-geolocate - Pending geolocate outline.
 * @csspart initialization-attribution - Pending attribution outline.
 * @csspart initialization-globe - Pending globe outline.
 * @csspart initialization-terrain - Pending terrain outline.
 * @csspart controls - Control layout container.
 * @csspart controls-top - Top control row.
 * @csspart controls-bottom - Bottom control row.
 * @csspart controls-attribution-expanded - Expanded attribution state on controls, rows, and corners.
 * @csspart controls-top-left - Top-left control corner.
 * @csspart controls-top-right - Top-right control corner.
 * @csspart controls-bottom-left - Bottom-left control corner.
 * @csspart controls-bottom-right - Bottom-right control corner.
 * @csspart navigation - NavigationControl group.
 * @csspart zoom-in - Zoom-in button.
 * @csspart zoom-in-icon - Zoom-in icon.
 * @csspart zoom-out - Zoom-out button.
 * @csspart zoom-out-icon - Zoom-out icon.
 * @csspart compass - Compass/reset-north button.
 * @csspart compass-icon - Compass icon.
 * @csspart scale - ScaleControl pill and ruler.
 * @csspart geolocate-control - Geolocation control wrapper.
 * @csspart geolocate - Geolocation button.
 * @csspart geolocate-icon - Geolocation icon.
 * @csspart geolocate-waiting - Geolocation waiting state.
 * @csspart geolocate-active - Geolocation active state.
 * @csspart geolocate-background - Geolocation background state.
 * @csspart geolocate-error - Geolocation error state.
 * @csspart globe-control - Globe control group.
 * @csspart globe-button - Globe projection toggle button.
 * @csspart globe-icon - Globe glyph.
 * @csspart terrain-control - Terrain control group.
 * @csspart terrain-button - Terrain toggle button.
 * @csspart terrain-icon - Terrain glyph.
 * @csspart attribution - Attribution control wrapper.
 * @csspart attribution-toggle - Compact attribution toggle button.
 * @csspart attribution-content - Attribution credits container.
 * @csspart attribution-link - Attribution credit link.
 * @csspart attribution-expanded - Expanded attribution state.
 * @csspart layers-control - Layers disclosure control.
 * @csspart layers-trigger - Layers disclosure summary.
 * @csspart layers-panel - Layers choices panel.
 * @csspart coordinate-menu-popup - Coordinate action menu surface.
 * @csspart hover-readout - Plain-text hover readout tooltip.
 * @csspart marker - Marker element.
 * @csspart popup - Marker popup.
 * @csspart popup-content - Marker popup content.
 * @csspart popup-close-button - Marker popup close button.
 * @csspart anchor - Positioned `anchor` slot wrapper.
 * @csspart anchor-body - Content wrapper inside `anchor`.
 * @csspart anchor-close - Close button for `anchor`.
 * @csspart anchor-close-icon - Glyph wrapper of icon `anchor-close`.
 * @csspart legend - Map legend panel.
 * @csspart legend-stack - Flex column stacking `legend-before`, `legend`, and `legend-after`.
 * @csspart legend-disclosure - Collapsible legend button.
 * @csspart legend-disclosure-icon - Chevron inside `legend-disclosure`.
 * @csspart legend-group - Grouped legend section.
 * @csspart legend-group-heading - Heading of a legend group.
 * @csspart legend-swatch - Swatch or glyph in a legend row.
 * @csspart legend-toggle - Interactive legend row toggle button.
 * @csspart legend-toggle-hidden - Hidden category state on `legend-toggle`.
 * @csspart legend-gradient - Continuous ramp bar.
 * @csspart legend-lo - Low gradient endpoint label.
 * @csspart legend-hi - High gradient endpoint label.
 * @csspart legend-ticks - Tick row under `legendGradient`.
 * @csspart legend-tick - Labelled tick under `legendGradient`.
 * @csspart legend-derived - Derived swatch list for `choroplethLegend`.
 * @csspart legend-limit - Legend truncation summary.
 * @csspart pick-controls - Pick action bar.
 * @csspart pick-center - Pick-at-center button.
 * @csspart pick-cancel - Cancel pick button.
 * @csspart drawing-controls - Drawing action bar.
 * @csspart drawing-add - Add vertex at center button.
 * @csspart drawing-undo - Undo vertex button.
 * @csspart drawing-complete - Complete drawing button.
 * @csspart drawing-cancel - Cancel drawing button.
 * @csspart drawing-status - Vertex count readout.
 * @csspart drawing-summary - Drawing length or area summary.
 * @csspart drawing-measurements - Drawing measurement label layer.
 * @csspart drawing-measurement - One drawing measurement label.
 * @csspart drawing-handles - Vertex-handle overlay.
 * @csspart drawing-vertex - Draggable/keyboard vertex handle.
 * @csspart playback-controls - Route playback transport bar.
 * @csspart playback-toggle - Play/pause button.
 * @csspart playback-position - Elapsed-time scrub slider.
 * @csspart playback-time - Elapsed time and duration readout.
 * @csspart playback-rate - Playback speed selector.
 * @csspart playback-follow-button - Camera-follow toggle button.
 * @csspart scene-panel - Accessible scene object panel.
 * @csspart scene-toggle - Scene list toggle button.
 * @csspart scene-list - Scene object list page.
 * @csspart scene-item - Scene object item.
 * @csspart scene-pagination - Scene pagination controls.
 * @csspart scene-status - Scene status text.
 * @csspart limit - Localized notice shown while only the first 2,000 markers or the first 16 open `lr-map-anchor` children are placed.
 * @cssprop [--lr-map-height=var(--lr-size-24rem)] - Default host block size.
 * @cssprop [--lr-map-tabular-nums=tabular-nums] - Numeric variant for scale, drawing, legend rows, and toggles.
 * @cssprop [--lr-map-choropleth-fill-opacity=0.75] - Choropleth and polygon fill opacity.
 * @cssprop [--lr-map-hidden-category-opacity=0.15] - Hidden category opacity multiplier.
 * @cssprop [--lr-map-initialization-placeholder-bg=transparent] - Placeholder background.
 * @cssprop [--lr-map-initialization-skeleton-display=inline-block] - Placeholder skeleton display.
 * @cssprop [--lr-map-initialization-activate-label-display=inline] - Activation label display.
 * @cssprop [--lr-map-action-hover-bg] - Action button hover fill.
 * @cssprop [--lr-map-action-active-bg] - Action button pressed fill.
 * @cssprop [--lr-map-control-pressed-bg=var(--lr-color-brand-quiet)] - Pressed scene control fill.
 * @cssprop [--lr-map-control-pressed-color=var(--lr-color-brand)] - Pressed scene control glyph color.
 * @cssprop [--lr-map-control-size] - Control button and outline size.
 * @cssprop [--lr-map-control-radius=var(--lr-radius)] - Control corner radius.
 * @cssprop [--lr-map-control-border=var(--lr-border-width-thin) solid var(--lr-color-border)] - Control border.
 * @cssprop [--lr-map-control-group-radius=var(--lr-map-control-radius)] - Control group outer radius.
 * @cssprop [--lr-map-control-group-border=var(--lr-map-control-border)] - Control group outer border.
 * @cssprop [--lr-map-control-group-gap=0] - Flex gap between buttons inside a control group.
 * @cssprop [--lr-map-control-group-bg=var(--lr-map-control-bg)] - Control group resting fill.
 * @cssprop [--lr-map-control-group-shadow=var(--lr-map-control-shadow)] - Control group shadow.
 * @cssprop [--lr-map-control-button-radius=inherit] - Group button corner radius.
 * @cssprop [--lr-map-control-button-first-radius=inherit] - Group first button start-corner radius.
 * @cssprop [--lr-map-control-button-last-radius=inherit] - Group last button end-corner radius.
 * @cssprop [--lr-map-control-button-bg=transparent] - Group button resting fill.
 * @cssprop [--lr-map-control-button-border=0] - Group button border.
 * @cssprop [--lr-map-control-button-shadow=none] - Group button shadow.
 * @cssprop [--lr-map-control-divider=var(--lr-border-width-thin) solid var(--lr-color-border)] - Group button divider.
 * @cssprop [--lr-map-control-shadow=var(--lr-shadow)] - Control shadow.
 * @cssprop [--lr-map-control-backdrop-filter=none] - Control backdrop filter.
 * @cssprop [--lr-map-control-bg=var(--lr-color-surface)] - Control resting fill.
 * @cssprop [--lr-map-control-color=var(--lr-color-text)] - Control glyph color.
 * @cssprop [--lr-map-control-hover-bg] - Control button hover fill.
 * @cssprop [--lr-map-control-active-bg] - Control button pressed fill.
 * @cssprop [--lr-map-control-gap=var(--lr-space-xs)] - Default control margin.
 * @cssprop [--lr-map-control-row-align=stretch] - Control row cross-axis alignment.
 * @cssprop [--lr-map-control-corner-direction=column] - Default control corner flex direction.
 * @cssprop [--lr-map-control-corner-gap=0] - Flex gap within a control corner.
 * @cssprop [--lr-map-controls-top-left-direction=var(--lr-map-control-corner-direction)] - Top-left corner flex direction.
 * @cssprop [--lr-map-controls-top-right-direction=var(--lr-map-control-corner-direction)] - Top-right corner flex direction.
 * @cssprop [--lr-map-controls-bottom-left-direction=var(--lr-map-control-corner-direction)] - Bottom-left corner flex direction.
 * @cssprop [--lr-map-controls-bottom-right-direction=var(--lr-map-control-corner-direction)] - Bottom-right corner flex direction.
 * @cssprop [--lr-map-controls-bottom-right-gap=var(--lr-map-control-corner-gap)] - Bottom-right corner flex gap.
 * @cssprop [--lr-map-controls-bottom-left-attribution-expanded-visibility=inherit] - Bottom-left corner visibility while credits in another corner are expanded.
 * @cssprop [--lr-map-controls-inset-block-start=0px] - Top controls block-start inset.
 * @cssprop [--lr-map-controls-inset-block-end=0px] - Bottom controls block-end inset.
 * @cssprop [--lr-map-controls-inset-inline-start=0px] - Controls inline-start inset.
 * @cssprop [--lr-map-controls-inset-inline-end=0px] - Controls inline-end inset.
 * @cssprop [--lr-map-controls-top-left-inset-block=0px] - Top-left block inset.
 * @cssprop [--lr-map-controls-top-left-inset-inline=0px] - Top-left inline inset.
 * @cssprop [--lr-map-controls-top-right-inset-block=0px] - Top-right block inset.
 * @cssprop [--lr-map-controls-top-right-inset-inline=0px] - Top-right inline inset.
 * @cssprop [--lr-map-controls-bottom-left-inset-block=0px] - Bottom-left block inset.
 * @cssprop [--lr-map-controls-bottom-left-inset-inline=0px] - Bottom-left inline inset.
 * @cssprop [--lr-map-controls-bottom-right-inset-block=0px] - Bottom-right block inset.
 * @cssprop [--lr-map-controls-bottom-right-inset-inline=0px] - Bottom-right inline inset.
 * @cssprop [--lr-map-navigation-margin=var(--lr-map-control-gap)] - Navigation control margin.
 * @cssprop --lr-map-navigation-display - Navigation control display (`flex`; `block` on placeholder).
 * @cssprop [--lr-map-geolocate-margin=var(--lr-map-control-gap)] - Geolocate control margin.
 * @cssprop --lr-map-geolocate-display - Geolocate control display (`flex`; `block` on placeholder).
 * @cssprop [--lr-map-layers-trigger-icon-display=block] - Layers trigger icon display.
 * @cssprop --lr-map-layers-trigger-label-display - Layers trigger label display (`inline`; `none` below `30rem`).
 * @cssprop --lr-map-layers-trigger-padding-inline - Layers trigger inline padding (`var(--lr-space-s)`; `0` below `30rem`).
 * @cssprop [--lr-map-layers-panel-position=static] - Layers panel position (`absolute` for corner-anchored popover).
 * @cssprop [--lr-map-layers-panel-inline-size=max-content] - Layers panel inline size.
 * @cssprop --lr-map-layers-panel-max-inline-size - Layers panel max inline size.
 * @cssprop [--lr-map-layers-panel-max-block-size=45cqb] - Layers panel max block size.
 * @cssprop [--lr-map-layers-panel-border=none] - Layers panel border.
 * @cssprop [--lr-map-layers-panel-radius=inherit] - Layers panel corner radius.
 * @cssprop [--lr-map-layers-panel-bg=transparent] - Layers panel background.
 * @cssprop [--lr-map-layers-panel-shadow=none] - Layers panel shadow.
 * @cssprop [--lr-map-layers-panel-backdrop-filter=none] - Layers panel backdrop filter.
 * @cssprop [--lr-map-attribution-color=var(--lr-color-text-quiet)] - Attribution text color.
 * @cssprop [--lr-map-attribution-link-color=var(--lr-map-attribution-color)] - Attribution link color.
 * @cssprop [--lr-map-attribution-radius=var(--lr-radius)] - Attribution corner radius.
 * @cssprop [--lr-map-attribution-border=none] - Attribution border.
 * @cssprop [--lr-map-attribution-padding=0 var(--lr-space-xs)] - Attribution padding.
 * @cssprop [--lr-map-attribution-shadow=none] - Attribution box shadow.
 * @cssprop [--lr-map-attribution-backdrop-filter=var(--lr-map-control-backdrop-filter)] - Attribution backdrop filter.
 * @cssprop [--lr-map-attribution-content-display=flex] - Expanded attribution content display.
 * @cssprop [--lr-map-attribution-content-white-space=normal] - Expanded attribution content white-space.
 * @cssprop [--lr-map-attribution-compact-display=block] - Compact attribution container display (`inline-flex` for pill).
 * @cssprop [--lr-map-attribution-compact-gap=0] - Compact attribution gap.
 * @cssprop [--lr-map-attribution-compact-padding=var(--lr-map-attribution-padding)] - Compact attribution padding.
 * @cssprop [--lr-map-attribution-compact-padding-inline-end=var(--lr-map-attribution-toggle-size)] - Compact attribution inline-end padding.
 * @cssprop [--lr-map-attribution-expanded-padding=var(--lr-map-attribution-compact-padding)] - Expanded compact attribution padding.
 * @cssprop [--lr-map-attribution-expanded-padding-inline-end=var(--lr-map-attribution-compact-padding-inline-end)] - Expanded compact inline-end padding.
 * @cssprop [--lr-map-attribution-link-padding=0] - Attribution link padding.
 * @cssprop [--lr-map-attribution-link-gap=0] - Attribution link inline gap.
 * @cssprop [--lr-map-attribution-link-row-gap=0] - Attribution link row gap.
 * @cssprop [--lr-map-attribution-max-inline-size=100%] - Attribution max inline size.
 * @cssprop [--lr-map-attribution-font-family=inherit] - Attribution font family.
 * @cssprop [--lr-map-attribution-font-size=var(--lr-font-size-xs)] - Attribution font size.
 * @cssprop [--lr-map-attribution-line-height=inherit] - Attribution line height.
 * @cssprop [--lr-map-attribution-margin=var(--lr-map-control-gap)] - Attribution margin.
 * @cssprop [--lr-map-attribution-position=relative] - Attribution position (`absolute` to place it in its corner).
 * @cssprop [--lr-map-attribution-inset-block=auto] - Attribution block offsets.
 * @cssprop [--lr-map-attribution-inset-inline=auto] - Attribution inline offsets.
 * @cssprop [--lr-map-attribution-toggle-size=var(--lr-map-control-size)] - Compact attribution toggle size.
 * @cssprop [--lr-map-attribution-toggle-radius=var(--lr-map-control-radius)] - Compact attribution toggle radius.
 * @cssprop [--lr-map-attribution-toggle-icon-size=var(--lr-size-1rem)] - Compact attribution glyph size.
 * @cssprop [--lr-map-attribution-toggle-open-bg=transparent] - Open compact attribution toggle fill.
 * @cssprop [--lr-map-attribution-toggle-position=absolute] - Compact attribution toggle position (`static` for inline pill).
 * @cssprop [--lr-map-attribution-toggle-order=0] - Compact attribution toggle flex order.
 * @cssprop [--lr-map-attribution-popover-position=static] - Compact attribution content position (`absolute` for popover).
 * @cssprop [--lr-map-attribution-popover-inset-block-end=auto] - Attribution popover block-end offset.
 * @cssprop [--lr-map-attribution-popover-inset-inline-end=auto] - Attribution popover inline-end offset.
 * @cssprop [--lr-map-attribution-popover-inline-size=auto] - Attribution popover inline size.
 * @cssprop [--lr-map-attribution-popover-max-inline-size=none] - Attribution popover max inline size.
 * @cssprop [--lr-map-attribution-popover-max-block-size=none] - Attribution popover max block size.
 * @cssprop [--lr-map-attribution-popover-overflow=visible] - Attribution popover overflow.
 * @cssprop [--lr-map-attribution-popover-padding=0] - Attribution popover padding.
 * @cssprop [--lr-map-attribution-popover-border=none] - Attribution popover border.
 * @cssprop [--lr-map-attribution-popover-radius=var(--lr-map-attribution-radius)] - Attribution popover radius.
 * @cssprop [--lr-map-attribution-popover-bg=transparent] - Attribution popover background.
 * @cssprop [--lr-map-attribution-popover-shadow=none] - Attribution popover shadow.
 * @cssprop [--lr-map-attribution-popover-backdrop-filter=none] - Attribution popover backdrop filter.
 * @cssprop [--lr-map-scale-bar-display=block] - Scale ruler display (`none` for text-only).
 * @cssprop --lr-map-scale-display - Scale control display (`inline-flex`; `block` on placeholder).
 * @cssprop [--lr-map-scale-margin=var(--lr-map-control-gap)] - Scale control margin.
 * @cssprop [--lr-map-scale-min-inline-size=max-content] - Scale control min inline size.
 * @cssprop [--lr-map-scale-bg=var(--lr-map-control-bg)] - Scale resting fill.
 * @cssprop [--lr-map-scale-radius=0] - Scale corner radius.
 * @cssprop [--lr-map-scale-border=none] - Scale border.
 * @cssprop [--lr-map-scale-padding-block=var(--lr-space-2xs)] - Scale block padding.
 * @cssprop [--lr-map-scale-padding-inline=var(--lr-space-xs)] - Scale inline padding.
 * @cssprop [--lr-map-scale-block-size=auto] - Scale height.
 * @cssprop [--lr-map-scale-shadow=none] - Scale shadow.
 * @cssprop [--lr-map-scale-backdrop-filter=var(--lr-map-control-backdrop-filter)] - Scale backdrop filter.
 * @cssprop [--lr-map-scale-font-family=var(--lr-font)] - Scale font family.
 * @cssprop [--lr-map-scale-font-size=var(--lr-font-size-xs)] - Scale font size.
 * @cssprop [--lr-map-scale-line-height=normal] - Scale line height.
 * @cssprop [--lr-map-scale-font-variant-numeric=var(--lr-map-tabular-nums)] - Scale numeric variant.
 * @cssprop [--lr-map-scale-color=var(--lr-color-text)] - Scale text and ruler color.
 * @cssprop [--lr-map-marker-hover-halo-color=var(--lr-color-brand)] - Marker hover/press halo color.
 * @cssprop [--lr-map-drawing-fill-opacity=0.2] - Drawing polygon fill opacity.
 * @cssprop [--lr-map-drawing-stroke-width=2] - Drawing stroke width in CSS px.
 * @cssprop [--lr-map-drawing-vertex-radius=5] - Drawing vertex radius in CSS px.
 * @cssprop [--lr-map-drawing-preview-dash=2 2] - Drawing preview dash and gap.
 * @cssprop [--lr-map-drawing-vertex-hover-bg] - Vertex handle hover fill.
 * @cssprop [--lr-map-drawing-vertex-active-bg] - Vertex handle pressed fill.
 * @cssprop [--lr-map-drawing-color=var(--lr-color-brand)] - Drawing shape and handle color.
 * @cssprop [--lr-map-anchor-bg=var(--lr-color-surface-overlay)] - Anchor background.
 * @cssprop [--lr-map-anchor-radius=var(--lr-radius)] - Anchor corner radius.
 * @cssprop [--lr-map-anchor-padding=var(--lr-space-m)] - Anchor padding.
 * @cssprop [--lr-map-anchor-shadow=var(--lr-shadow-m)] - Anchor shadow.
 * @cssprop --lr-map-anchor-body-overflow - Anchor body overflow (`auto`, or `clip` under `anchor-fill`).
 * @cssprop [--lr-map-anchor-color=var(--lr-color-text)] - Anchor text color.
 * @cssprop [--lr-map-anchor-z-index] - Anchor z-index override.
 * @cssprop [--lr-map-anchor-overflow=hidden] - Anchor panel overflow.
 * @cssprop [--lr-map-anchor-close-inline-size=auto] - Anchor close inline size.
 * @cssprop [--lr-map-anchor-close-block-size=auto] - Anchor close block size.
 * @cssprop [--lr-map-anchor-close-color=var(--lr-color-text-quiet)] - Icon anchor close color.
 * @cssprop [--lr-map-anchor-close-radius=var(--lr-radius)] - Icon anchor close radius.
 * @cssprop [--lr-map-anchor-close-z-index=auto] - Anchor close z-index.
 * @cssprop [--lr-map-anchor-close-position=relative] - Anchor close position.
 * @cssprop [--lr-map-anchor-close-inset-block-start=auto] - Anchor close block-start offset.
 * @cssprop [--lr-map-anchor-close-inset-inline-end=auto] - Anchor close inline-end offset.
 * @cssprop --lr-map-anchor-close-margin - Anchor close margin.
 * @cssprop [--lr-map-anchor-close-reservation=0px] - Inline-end reservation for overlaid close action.
 * @cssprop [--lr-map-legend-inset-block=var(--lr-space-s)] - Legend block offset.
 * @cssprop [--lr-map-legend-inset-inline=var(--lr-space-s)] - Legend inline offset.
 * @cssprop [--lr-map-legend-max-inline-size] - Legend max inline size.
 * @cssprop [--lr-map-legend-max-block-size] - Legend max block size: a length or percentage, not `none`.
 * @cssprop [--lr-map-legend-columns=1] - Legend grid columns.
 * @cssprop [--lr-map-legend-inline-size=auto] - Legend preferred width.
 * @cssprop [--lr-map-legend-font-family=inherit] - Legend font family.
 * @cssprop [--lr-map-legend-font-size=var(--lr-font-size-xs)] - Legend font size.
 * @cssprop [--lr-map-legend-gap=var(--lr-space-xs)] - Legend gap.
 * @cssprop [--lr-map-legend-stack-gap=var(--lr-space-xs)] - Gap between cards in `legend-stack`.
 * @cssprop [--lr-map-legend-row-gap=var(--lr-map-legend-gap)] - Legend row gap.
 * @cssprop [--lr-map-legend-group-columns=1] - Legend group columns.
 * @cssprop [--lr-map-legend-padding=var(--lr-space-xs) var(--lr-space-s)] - Legend padding.
 * @cssprop [--lr-map-legend-border=var(--lr-border-width-thin) solid var(--lr-color-border-subtle)] - Legend border.
 * @cssprop [--lr-map-legend-toggle-padding=var(--lr-size-2px) var(--lr-space-xs)] - Legend toggle padding.
 * @cssprop [--lr-map-legend-toggle-inline-size=auto] - Legend toggle inline size.
 * @cssprop [--lr-map-legend-toggle-gap=var(--lr-space-xs)] - Legend toggle gap.
 * @cssprop [--lr-map-legend-toggle-radius=var(--lr-radius-xs)] - Legend toggle radius.
 * @cssprop [--lr-map-legend-toggle-color=inherit] - Legend toggle text color.
 * @cssprop [--lr-map-legend-toggle-hover-bg] - Legend toggle hover fill.
 * @cssprop [--lr-map-legend-toggle-active-bg] - Legend toggle pressed fill.
 * @cssprop [--lr-map-legend-disclosure-padding=var(--lr-size-2px) var(--lr-space-xs)] - Legend disclosure padding.
 * @cssprop [--lr-map-legend-toggle-min-height=var(--lr-icon-button-size)] - Legend toggle min height.
 * @cssprop [--lr-map-legend-disclosure-min-height=var(--lr-icon-button-size)] - Legend disclosure min height.
 * @cssprop [--lr-map-legend-toggle-font-weight=inherit] - Legend toggle font weight.
 * @cssprop [--lr-map-legend-disclosure-font-weight=var(--lr-font-weight-semibold)] - Legend disclosure font weight.
 * @cssprop [--lr-map-legend-group-heading-color=var(--lr-color-text-quiet)] - Legend group heading color.
 * @cssprop [--lr-map-legend-group-heading-padding=0] - Legend group heading padding.
 * @cssprop [--lr-map-legend-radius=var(--lr-radius)] - Legend radius.
 * @cssprop [--lr-map-legend-bg=var(--lr-color-surface)] - Legend fill.
 * @cssprop [--lr-map-legend-shadow=var(--lr-shadow-m)] - Legend shadow.
 * @cssprop [--lr-map-legend-backdrop-filter=none] - Legend backdrop filter.
 * @cssprop [--lr-map-legend-color=var(--lr-color-text)] - Legend text color.
 * @cssprop [--lr-map-legend-swatch-size=var(--lr-size-0-75rem)] - Legend swatch size.
 * @cssprop [--lr-map-legend-hidden-swatch-opacity=0.5] - Hidden legend swatch opacity.
 * @cssprop [--lr-map-popup-close-button-hover-bg=var(--lr-color-brand-quiet)] - Popup close hover fill.
 * @cssprop [--lr-map-popup-close-button-hover-color=var(--lr-color-brand)] - Popup close hover color.
 * @cssprop [--lr-map-popup-close-button-active-bg=color-mix(in oklab, var(--lr-map-popup-close-button-hover-bg, var(--lr-color-brand-quiet)), var(--lr-color-mix-partner) var(--lr-color-mix-active))] - Popup close pressed fill.
 * @cssprop [--lr-map-popup-close-button-active-color=var(--lr-color-brand)] - Popup close pressed color.
 * @cssprop --lr-positioner-available-block-size - Positioner available block size.
 * @cssprop --lr-positioner-available-inline-size - Positioner available inline size.
 * @status stable
 * @since 4.0.0
 */
export class LyraMap extends LyraElement<LyraMapEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    avPlayerPlaybackRate: LYRA_DEFAULT_avPlayerPlaybackRate,
    avPlayerPosition: LYRA_DEFAULT_avPlayerPosition,
    avPlayerRateOption: LYRA_DEFAULT_avPlayerRateOption,
    close: LYRA_DEFAULT_close,
    copiedToClipboard: LYRA_DEFAULT_copiedToClipboard,
    copyFailed: LYRA_DEFAULT_copyFailed,
    imageViewerFailedToLoad: LYRA_DEFAULT_imageViewerFailedToLoad,
    items: LYRA_DEFAULT_items,
    keyValueInputLimitReached: LYRA_DEFAULT_keyValueInputLimitReached,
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
    treeLimit: LYRA_DEFAULT_treeLimit,
    zoomIn: LYRA_DEFAULT_zoomIn,
    zoomOut: LYRA_DEFAULT_zoomOut,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;

  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-map-scene-state', 'lr-map-scene-activate', 'lr-map-camera-interrupt',
    'lr-map-click', 'lr-map-feature-enter', 'lr-map-feature-leave', 'lr-map-pointer-move',
    'lr-map-contextmenu', 'lr-map-coordinate-copy', 'lr-map-layer-change', 'lr-map-pick',
    'lr-map-anchor-close', 'lr-map-anchor-disconnect',
    'lr-map-draw-start', 'lr-map-draw-change', 'lr-map-draw-complete', 'lr-map-draw-cancel', 'lr-map-draw-vertex-end',
    'lr-map-legend-panel-toggle-request', 'lr-map-legend-toggle-request', 'lr-map-marker-activate',
    'lr-map-move', 'lr-map-export-error', 'lr-map-geolocate', 'lr-map-playback-progress',
    'lr-map-playback-ended', 'lr-map-style-load', 'lr-map-idle', 'lr-map-view-change',
  ]);

  protected static override readonly identityEventDetailProperties = Object.freeze({
    'lr-map-anchor-disconnect': Object.freeze(['anchor']),
    'lr-map-click': Object.freeze(['feature']),
    'lr-map-feature-enter': Object.freeze(['feature']),
    'lr-map-feature-leave': Object.freeze(['feature']),
    'lr-map-contextmenu': Object.freeze(['feature']),
    'lr-map-pick': Object.freeze(['feature']),
    'lr-map-marker-activate': Object.freeze(['marker']),
  });

  protected static override readonly ownedCollectionProperties = Object.freeze([
    'center', 'mapStyle', 'mapStyleDark', 'overlays', 'choropleth',
    'markers', 'dataLayers', 'images', 'styleOverrides', 'interactiveBasemapLayers',
  ]);
  protected static override readonly identityCollectionProperties = Object.freeze([
    'markers', 'dataLayers', 'images', 'styleOverrides',
  ]);
  protected static override readonly identityCollectionObjectProperties = Object.freeze([
    'mapStyle', 'mapStyleDark', 'choropleth', 'overlays',
  ]);

  static override styles = [LyraElement.styles, styles, srOnly];

  // oxlint-disable-next-line no-unused-private-class-members -- read via changed.has.
  @state() private hoverReadoutRevision = 0;
  readonly #props = new MapHostPropertyStore(
    this,
    () => this.session,
    () => { this.hoverReadoutRevision++; },
  );
  private readonly announcements = new AnnouncementSinkController(this, { eager: ['assertive'] });
  private readonly hostDescription = new HostDescriptionController(
    this,
    () => {
      try { return (this.session.map?.getCanvas?.() as HTMLCanvasElement | undefined) ?? null; }
      catch { return null; }
    },
  );
  // Test seam for stubbing the optional peer loader.
  private loadLibrary: (engine: LyraMapEngine) => ReturnType<typeof loadMaplibre> =
    (engine) => (engine === 'maplibre' ? loadMaplibre() : loadModularMap());

  @query('[part="container"]') private containerEl?: HTMLElement;
  @query('[part="anchor"]') private anchorEl?: HTMLElement;
  @query('.anchor-boundary') private anchorBoundaryEl?: HTMLElement;

  // @renderController MapSession
  private readonly session = new MapSession(this, this.createMapView());

  private createMapView() {
    return createMapViewState(this, () => this.session, {
      getAnnouncements: () => this.announcements, getHostDescription: () => this.hostDescription,
      getHoverReadout: () => this.#props.hoverReadout, getAnchorBoundaryEl: () => this.anchorBoundaryEl,
      getAnchorEl: () => this.anchorEl, getContainerEl: () => this.containerEl,
      getEffectiveDirection: () => this.effectiveDirection, getEffectiveLocale: () => this.effectiveLocale,
      getLoadLibrary: () => this.loadLibrary, emit: this.emit.bind(this),
      localize: this.localize.bind(this), formatLocaleNumber: this.formatLocaleNumber.bind(this),
      scheduleAfterUpdate: this.scheduleAfterUpdate.bind(this),
    });
  }

  /** Starts the optional-peer import early without constructing a map; resolves `false` if unavailable. */
  static preload(engine: LyraMapEngine = 'modular'): Promise<boolean> {
    return (engine === 'maplibre' ? loadMaplibre() : loadModularMap()).then((module) => module !== null);
  }

  constructor() {
    super();
    attachMapThemeWatcher(this, this.session);
  }

  /** Geographic objects with an accessible text alternative; connected writes snapshot synchronously. */
  @property({ attribute: false })
  get scene(): LyraMapScene | undefined { return this.session.scene.value; }
  set scene(value: LyraMapScene | undefined) { this.#props.setScene(value); }

  /** Formats a cursor-following plain-text readout at the pointer or map center; off by default. */
  @property({ attribute: false })
  get hoverReadoutFormatter(): LyraMapHoverReadoutFormatter | undefined { return this.#props.hoverFormatter; }
  set hoverReadoutFormatter(value: LyraMapHoverReadoutFormatter | undefined) { this.#props.setHoverReadoutFormatter(value); }

  /** Optional projection override; unset follows the active `mapStyle`. */
  @property({ reflect: true, hasChanged: () => true, converter: {
    fromAttribute: (value: string | null) => normalizeMapProjection(value),
    toAttribute: (value: LyraMapProjection | undefined) => value ?? null,
  } })
  get projection(): LyraMapProjection | undefined { return this.#props.projection; }
  set projection(value: LyraMapProjection | undefined) { this.#props.setProjection(value); }

  /** Optional terrain override using a raster-DEM source in `mapStyle`; `null` disables, `undefined` restores style terrain. */
  @property({ attribute: false, hasChanged: () => true })
  get terrain(): LyraMapTerrain | null | undefined { return this.#props.terrain; }
  set terrain(value: LyraMapTerrain | null | undefined) { this.#props.setTerrain(value); }

  /** Initial and controlled map center `[longitude, latitude]`, compared by value against the last assignment. @default [0, 0] */
  @property({ type: Array })
  get center(): readonly [number, number] { return this.session.camera._center; }
  set center(value: readonly [number, number]) { this.#props.setCenter(value); }

  /** Initial and controlled map zoom level, clamped into `[minZoom, maxZoom]` (default `[0, 22]`). */
  // numeric-guard-exempt: normalized via finiteRange() in map-camera-controller.ts.
  @property({ converter: blankNumberConverter(2) }) zoom = 2;
  /** Lowest allowed camera zoom in `[0, 24]`; unset uses `0`. */
  // numeric-guard-exempt: normalized via finiteRange() in map-camera-controller.ts.
  @property({ converter: blankNumberConverter(undefined), attribute: 'min-zoom' }) minZoom?: number;
  /** Highest allowed camera zoom in `[0, 24]`; unset uses `22` (or `minZoom` when higher). */
  // numeric-guard-exempt: normalized via finiteRange() in map-camera-controller.ts.
  @property({ converter: blankNumberConverter(undefined), attribute: 'max-zoom' }) maxZoom?: number;
  /** Persistent physical-pixel padding applied around the camera center, fits, and reported bounds. */
  @property({ attribute: false }) cameraPadding?: LyraMapPadding;
  /** Optional expanded canvas target (`'viewport'` or a containing ancestor element). */
  @property({ attribute: false }) canvasTarget?: LyraMapCanvasTarget;
  /** Whether the constructed peer repeats the world horizontally (construction-only). */
  @property({ attribute: false }) renderWorldCopies?: boolean;
  /** Whether expired tiles are re-requested with `fetch()` (`true` by default; construction-only). */
  @property({ attribute: 'refresh-expired-tiles', converter: trueDefaultBooleanConverter }) refreshExpiredTiles = true;
  /** Bounding box `[[west, south], [east, north]]` constraining panning, or `null` for unconstrained. */
  @property({ attribute: false }) maxBounds: LyraMapBounds | null = null;
  /** Declarative controls configuration (`navigation`, `scale`, `geolocate`, `attribution`, `globe`, `terrain`, `layers`). */
  @property({ attribute: false }) controls?: Readonly<LyraMapControls>;
  /** URL fragment camera synchronization (`true` for `#map=...`, a field name string, or `false`). */
  @property({ attribute: false }) hash: boolean | string = false;
  /** URL fragment format (`'named'` `#key=...` or `'unnamed'` `#zoom/lat/lng`). */
  @property({ attribute: 'hash-format', converter: HASH_FORMAT }) hashFormat: LyraMapHashFormat = 'named';
  /** Coordinate `[longitude, latitude]` for the `anchor` slot, or `null`/`undefined` to hide. */
  @property({ attribute: false }) anchorLngLat?: readonly [number, number] | null;
  /** Additional clipping boundary elements for the `anchor` slot and child `<lr-map-anchor>` defaults. */
  @property({ attribute: false }) anchorBoundary?: LyraMapAnchorBoundary;
  /** Logical CSS-pixel safe-area insets for anchored panels. */
  @property({ attribute: false }) anchorSafeArea?: LyraMapAnchorSafeArea;
  /** Floating page elements whose overlap anchors automatically avoid on the cheapest edge. */
  @property({ attribute: false }) anchorAvoid?: readonly Element[];
  /** Floating page elements avoided on an explicit logical side (`block-start`/`block-end`/`inline-start`/`inline-end`/`auto`). */
  @property({ attribute: false }) anchorAvoidSides?: readonly LyraMapAnchorAvoidObstacle[];
  /** Extra CSS-pixel gap kept free beyond each `anchorAvoid` obstacle. */
  // numeric-guard-exempt: normalized via finiteNumber() in map-anchor-placement.ts.
  @property({ converter: blankNumberConverter(0), attribute: 'anchor-avoid-gap' }) anchorAvoidGap = 0;
  /** Floating page elements that native and deferred control corners automatically clear. */
  @property({ attribute: false }) controlsAvoid?: readonly Element[];
  /** Adds a localized close button and nonmodal Escape dismissal to the `anchor` slot. */
  @property({ type: Boolean, attribute: 'anchor-closable' }) anchorClosable = false;

  /** Close action style for `anchorClosable` (`'text'` or `'icon'`). */
  @property({ converter: ANCHOR_CLOSE_APPEARANCE, attribute: 'anchor-close-appearance', reflect: true })
  anchorCloseAppearance: LyraMapAnchorCloseAppearance = 'text';

  /** Turns `anchor-body` into a non-scrolling flex column so a slotted card fills and scrolls itself. */
  @property({ type: Boolean, attribute: 'anchor-fill', reflect: true }) anchorFill = false;
  /** Native map construction trigger (`'visible'`, `'idle'`, `'eager'`, or `'interaction'`). */
  @property({ converter: declaredDefaultConverter('visible') }) initialization: LyraMapInitialization = 'visible';
  /** Optional delay in milliseconds before `initialization="interaction"` constructs automatically. */
  // numeric-guard-exempt: normalized via finiteDuration() in map-engine-connection.ts.
  @property({ converter: blankNumberConverter(undefined), attribute: 'initialization-delay' }) initializationDelay?: number;

  /** Required MapLibre style URL or peer-neutral style specification. */
  @property({ attribute: false })
  get mapStyle(): Readonly<LyraMapStyleSpecification> | string | undefined { return this.#props.mapStyle; }
  set mapStyle(value: Readonly<LyraMapStyleSpecification> | string | undefined) { this.#props.setMapStyle(value); }

  /** Optional dark-scheme basemap URL or style specification paired with `mapStyle`. */
  @property({ attribute: false })
  get mapStyleDark(): Readonly<LyraMapStyleSpecification> | string | undefined { return this.#props.mapStyleDark; }
  set mapStyleDark(value: Readonly<LyraMapStyleSpecification> | string | undefined) { this.#props.setMapStyleDark(value); }

  /** Immutable, bounded entries rendered in the optional map legend. */
  @property({ attribute: false })
  get legend(): readonly LyraMapLegendEntry[] { return this.#props.legend; }
  set legend(value: readonly LyraMapLegendEntry[]) { this.#props.setLegend(value); }

  /** Continuous `[value, color]` gradient stops rendered in the legend (matches `choropleth.stops`). */
  @property({ attribute: false })
  get legendGradient(): readonly (readonly [number, string])[] { return this.#props.legendGradient; }
  set legendGradient(value: readonly (readonly [number, string])[]) { this.#props.setLegendGradient(value); }

  /** Overrides the low endpoint label of `legendGradient`. */
  @property({ attribute: 'legend-gradient-lo-label' }) legendGradientLoLabel: string | null = null;
  /** Overrides the high endpoint label of `legendGradient`. */
  @property({ attribute: 'legend-gradient-hi-label' }) legendGradientHiLabel: string | null = null;

  /** Labelled marks positioned along the legend gradient bar (up to 16). */
  @property({ attribute: false })
  get legendGradientTicks(): readonly LyraMapLegendGradientTick[] { return this.#props.legendGradientTicks; }
  set legendGradientTicks(value: readonly (number | LyraMapLegendGradientTick)[]) { this.#props.setLegendGradientTicks(value); }

  /** Derives the legend swatches or gradient bar from `choropleth`. */
  @property({ type: Boolean, attribute: 'choropleth-legend', reflect: true }) choroplethLegend = false;

  /** Read-only counts from the latest bounded legend normalization. */
  get legendProjection(): LyraMapLegendProjection { return this.#props.legendProjection; }
  set legendProjection(_: LyraMapLegendProjection) {}

  /** Turns keyed legend rows into keyboard-operable visibility toggles. */
  @property({ type: Boolean, attribute: 'legend-interactive', reflect: true }) legendInteractive = false;

  /** Assistive-tech control role for interactive legend rows (`'button'` or `'checkbox'`). */
  @property({ converter: LEGEND_CONTROL_ROLE, attribute: 'legend-control-role', reflect: true })
  legendControlRole: LyraMapLegendControlRole = 'button';

  /** Adds a disclosure button inside the legend panel to collapse and expand the key. */
  @property({ type: Boolean, attribute: 'legend-collapsible', reflect: true }) legendCollapsible = false;
  /** Custom title for the collapsible legend disclosure and legend region name; unset uses `mapLegend`. */
  @property({ attribute: 'legend-title', converter: optionalStringConverter }) legendTitle?: string;
  /** Floating page elements or viewport rectangles that the legend clears automatically. */
  @property({ attribute: false }) legendAvoidElements?: readonly LyraMapLegendAvoidTarget[];

  /** Logical corner or centered edge placement of the legend panel. */
  @property({ converter: LEGEND_PLACEMENT, attribute: 'legend-placement', reflect: true })
  legendPlacement: LyraMapLegendPlacement = 'bottom-start';

  /** Which native control corners the legend clears (`'row'`, `'corner'`, or `'none'`). */
  @property({ converter: LEGEND_CLEARANCE, attribute: 'legend-clearance', reflect: true })
  legendClearance: LyraMapLegendClearance = 'row';

  /** Order legend rows fill `--lr-map-legend-columns` (`'row'` or `'column'`). */
  @property({ converter: LEGEND_FLOW, attribute: 'legend-flow', reflect: true })
  legendFlow: LyraMapLegendFlow = 'row';

  /** Controlled expanded state for `legendCollapsible` (defaults `true`). */
  @property({ attribute: 'legend-open', reflect: true, converter: trueDefaultBooleanConverter })
  get legendOpen(): boolean { return this.#props.legendOpen; }
  set legendOpen(value: boolean) { this.#props.setLegendOpen(value); }

  /** Controlled set of muted legend category keys (bounded to 100 unique non-empty strings). */
  @property({ attribute: false })
  get hiddenCategories(): readonly string[] { return this.#props.hiddenCategories; }
  set hiddenCategories(value: readonly string[]) { this.#props.setHiddenCategories(value); }

  /** Optional GeoJSON choropleth layer and value-to-color configuration. */
  @property({ attribute: false }) choropleth?: Readonly<LyraMapChoroplethLayer>;
  /** Point markers rendered over the map (first 2,000 entries inspected). */
  @property({ attribute: false }) markers: readonly LyraMapMarker[] = [];
  /** Explicit marker ID highlighted as the current location. */
  @property({ attribute: 'selected-marker-id', converter: declaredDefaultConverter('') }) selectedMarkerId = '';

  /** Focuses a rendered marker by explicit ID without moving the camera or toggling popups. */
  focusMarker(id: string): boolean { return this.session.markers.focusMarker(id); }

  /** Read-only indicator of whether authored `markers` exceed the 2,000-entry inspection ceiling. */
  get markersTruncated(): boolean { return this.session.markers.markersTruncated; }
  set markersTruncated(_: boolean) {}

  /** Additive GeoJSON/vector/raster/image/canvas layers rendered alongside choropleth and markers. */
  @property({ attribute: false }) dataLayers: readonly LyraMapDataLayer[] = [];
  /** Immutable native source and layer descriptors replayed across style changes. */
  @property({ attribute: false }) overlays: LyraMapOverlays = {};
  /** Immutable portable atlas images prepared before registered symbol layers. */
  @property({ attribute: false }) images: readonly LyraMapImage[] = [];
  /** Lazy missing-image provider invoked on demand by the map engine. */
  @property({ attribute: false }) imageProvider?: LyraMapImageProvider;
  /** Immutable paint, layout, and placement overrides for existing basemap style layers. */
  @property({ attribute: false }) styleOverrides: readonly LyraMapStyleOverride[] = [];

  /** Timestamped WGS84 observations for route playback (up to 16,384 points). */
  @property({ attribute: false })
  get playbackTrack(): readonly LyraMapTrackPoint[] { return this.session.playback.points; }
  set playbackTrack(input: readonly LyraMapTrackPoint[]) { this.setPlaybackTrack(input); }

  /** Snapshots playback observations and resets playback, optionally retaining equal timestamps. */
  setPlaybackTrack(input: readonly LyraMapTrackPoint[], options?: LyraMapPlaybackTrackOptions): void {
    return this.session.playback.setPlaybackTrack(input, options);
  }

  /** Playback speed multiplier clamped to `[0.0625, 64]`. */
  // numeric-guard-exempt: MapHostPropertyStore.setPlaybackSpeed in map-host-props.ts clamps via finiteRange().
  @property({ attribute: 'playback-speed', converter: blankNumberConverter(1) })
  get playbackSpeed(): number { return this.#props.trackRate; }
  set playbackSpeed(value: number) { this.#props.setPlaybackSpeed(value); }

  /** Trail and head paint styling for route playback. */
  @property({ attribute: false })
  get playbackPaint(): LyraMapPlaybackPaint { return this.session.playback.paint; }
  set playbackPaint(value: LyraMapPlaybackPaint | undefined) { this.#props.setPlaybackPaint(value); }

  /** Shows route playback controls below the map canvas. */
  @property({ attribute: 'playback-controls', type: Boolean, reflect: true }) playbackControls = false;
  /** Whether the connected map's route playback clock is currently running. */
  get playbackPlaying(): boolean { return this.isConnected && (this.session.playback.player?.playing ?? false); }
  /** Follows the moving playback head with the camera. */
  @property({ attribute: 'playback-follow', type: Boolean }) playbackFollow = false;
  /** Easing duration for follow-camera updates in milliseconds (`[0, 1000]`). */
  // numeric-guard-exempt: normalized via finiteRange() in map-track-player.ts.
  @property({ attribute: 'playback-follow-duration', converter: blankNumberConverter(0) }) playbackFollowDuration = 0;
  /** Fixed zoom level used while following the playback head. */
  // numeric-guard-exempt: normalized via finiteRange() in map-track-player.ts.
  @property({ attribute: 'playback-follow-zoom', converter: blankNumberConverter(undefined) }) playbackFollowZoom?: number | undefined;
  /** Minimum zoom level maintained while following the playback head. */
  // numeric-guard-exempt: normalized via finiteRange() in map-track-player.ts.
  @property({ attribute: 'playback-follow-min-zoom', converter: blankNumberConverter(undefined) }) playbackFollowMinZoom?: number | undefined;

  /** Starts or resumes track playback; returns `false` without a connected multi-point track. */
  playTrack(): boolean { return this.isConnected && (this.session.playback.player?.play() ?? false); }
  /** Pauses track playback at the current timestamp. */
  pauseTrack(): void { this.session.playback.player?.pause(); }
  /** Seeks track playback to a finite millisecond timestamp. */
  seekTrack(time: number): boolean {
    const { playback } = this.session;
    if (!this.isConnected || !playback.player || !Number.isFinite(time)) return false;
    playback.player.seek(time);
    return true;
  }

  /** Adds or replaces a keyed overlay group contribution merged after `overlays`. */
  setOverlayGroup(key: string, group: LyraMapOverlayGroup, options: LyraMapOverlayGroupOptions = {}): boolean {
    return this.session.model.setOverlayGroup(key, group, options);
  }
  /** Removes a keyed overlay group contribution; returns whether the key existed. */
  removeOverlayGroup(key: string): boolean {
    return this.session.model.removeOverlayGroup(key);
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitMapUpdateComplete(this, this.session, () => super.getUpdateComplete());
  }

  /** Accessible name for the focusable map canvas (a host `aria-label` wins). */
  @property({ converter: optionalStringConverter }) label?: string;
  /** Optional map engine (`'modular'` for `@aceshooting/lyra-map`, or `'maplibre'` for `maplibre-gl`). */
  @property({ converter: MAP_ENGINE }) engine: LyraMapEngine = 'modular';
  /** Explicit basemap layers opted in to pointer and keyboard feature hits. */
  @property({ attribute: false }) interactiveBasemapLayers: readonly LyraMapBasemapInteraction[] = [];
  /** Enables the secondary-click/context-menu coordinate action menu. */
  @property({ type: Boolean, attribute: 'coordinate-menu' }) coordinateMenu = false;
  /** Optional external maps URL template with `{lat}` and `{lng}` placeholders. */
  @property({ attribute: 'maps-url-template', converter: declaredDefaultConverter('') }) mapsUrlTemplate = '';

  /** Enables coordinate picking via pointer click or the localized center-pick button. */
  @property({ type: Boolean, attribute: 'pick-mode' })
  get pickMode(): boolean { return this.#props.pickMode; }
  set pickMode(value: boolean) { this.#props.setPickMode(value); }

  /** Enables unmodified Enter/Space feature activation at the view center while the canvas is focused. */
  @property({ type: Boolean, attribute: 'keyboard-activation' }) keyboardActivation = false;
  /** Arms bounded line or polygon drawing (`'none'`, `'line'`, or `'polygon'`). */
  @property({ attribute: 'draw-mode', converter: DRAW_MODE }) drawMode: LyraMapDrawingMode = 'none';
  /** Shows localized great-circle length and area labels while drawing or editing. */
  @property({ type: Boolean, attribute: 'drawing-measurements', reflect: true }) drawingMeasurements = false;

  /** Behavior after completing a new drawing (`'clear'` or `'edit'`). */
  @property({ attribute: 'drawing-complete-behavior', converter: DRAWING_COMPLETE_BEHAVIOR, reflect: true })
  drawingCompleteBehavior: LyraMapDrawingCompleteBehavior = 'clear';

  /** Behavior after finishing an edit session (`'clear'` or `'keep'`). */
  @property({ attribute: 'drawing-finish-behavior', converter: DRAWING_FINISH_BEHAVIOR, reflect: true })
  drawingFinishBehavior: LyraMapDrawingFinishBehavior = 'clear';

  /** Keeps `drawMode` armed after user completion or cancellation so the next shape starts immediately. */
  @property({ type: Boolean, attribute: 'drawing-sticky', reflect: true }) drawingSticky = false;

  /** Peer-neutral handle to the underlying runtime map instance. */
  get map(): LyraMapInstance | undefined { return this.session.map as unknown as LyraMapInstance | undefined; }
  set map(_: LyraMapInstance | undefined) {}

  /** Resolves when the current style, overlays, images, overrides, and projection/terrain are restored. */
  whenStyleReady(): Promise<void> { return this.session.readiness.whenStyleReady(); }
  /** Resolves after the configured native controls finish installing and synchronizing chrome. */
  whenControlsReady(): Promise<void> { return this.session.controlsReadiness.whenReady(); }
  /** Resolves when style, camera, sources, and pending preparation work are idle. */
  whenIdle(): Promise<void> { return this.session.readiness.whenIdle(); }
  /** Reads a page of detached point features from an applied clustered `dataLayers` source. */
  getClusterLeaves(
    sourceId: string,
    clusterId: number,
    options: { readonly limit?: number | undefined; readonly offset?: number | undefined } = {},
  ): Promise<Feature[]> {
    return this.session.layers.getClusterLeaves(sourceId, clusterId, options);
  }
  /** Forwards an incremental GeoJSON diff to an applied `dataLayers`, `choropleth`, or `overlays` source. */
  updateSourceData(sourceId: string, diff: LyraMapSourceDataDiff): boolean {
    return this.session.layers.updateSourceData(sourceId, diff);
  }
  /** Frames `bounds` in the viewport and writes the settled camera back to `center` and `zoom`. */
  fitBounds(bounds: LyraMapBounds, options: LyraMapFitBoundsOptions = {}): boolean {
    return this.session.camera.fitBounds(bounds, options);
  }
  /** Animates the camera along a curved `flyTo` trajectory and reconciles `center`/`zoom`. */
  flyTo(options: LyraMapCameraOptions): boolean { return this.session.camera.runCommand('flyTo', options); }
  /** Animates the camera along a straight `easeTo` transition and reconciles `center`/`zoom`. */
  easeTo(options: LyraMapCameraOptions): boolean { return this.session.camera.runCommand('easeTo', options); }
  /** Moves the camera immediately to `options` without animation. */
  jumpTo(options: LyraMapCameraOptions): boolean { return this.session.camera.runCommand('jumpTo', options); }
  /** Frames the combined extent of admitted `markers`, `dataLayers`, and `choropleth` geometry. */
  fitToData(options: LyraMapFitBoundsOptions = {}): boolean { return this.session.camera.fitToData(options); }
  /** Projects `[longitude, latitude]` into container CSS pixels `[x, y]`. */
  project(lngLat: readonly [number, number]): LyraMapPoint | undefined { return this.session.camera.project(lngLat); }
  /** Unprojects container CSS pixels `[x, y]` into `[longitude, latitude]`. */
  unproject(point: LyraMapPoint): readonly [number, number] | undefined { return this.session.camera.unproject(point); }
  /** Captures a fresh WebGL frame as PNG, JPEG, or WebP with optional credit footer. */
  exportImage(options?: LyraMapImageExportOptions): Promise<Blob> { return this.session.image.exportImage(options); }
  /** Closes a currently placed `anchor` slot panel and repairs focus if it owned focus. */
  closeAnchor(): boolean { return this.session.anchors.controller?.close('api') ?? false; }
  /** Synchronously focuses the first eligible control inside a placed `anchor` slot panel. */
  focusAnchor(): boolean { return this.session.anchors.controller?.focus() ?? false; }

  /** @internal Registry seam for `<lr-map-anchor>` children. */
  [MAP_ANCHOR_SEAM](anchor: MapAnchorChild, operation: MapAnchorOwnerOperation, value?: unknown): unknown {
    return this.session.anchors.handleChildSeam(anchor, operation, value);
  }

  /** Synchronously reads the current visible box as frozen `[[west, south], [east, north]]`. */
  getVisibleBounds(options?: LyraMapVisibleBoundsOptions): LyraMapBounds | null {
    return this.session.camera.getVisibleBounds(options);
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.session.engine.connect();
  }

  override disconnectedCallback(): void {
    this.session.pointer.dismissCoordinateMenu();
    this.#props.hoverReadout?.clear();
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
      if (!this.isUpdatePending) this.session.camera.updatePending = false;
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.#props.ensureHoverReadout();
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

  /** Records bounded desired feature state for a restored source; loads runtime on first write. */
  setFeatureState(target: LyraMapFeatureStateTarget, patch: LyraMapFeatureState): boolean {
    return this.session.state.setFeatureState(target, patch);
  }
  /** Returns frozen desired feature state for `target`, or `undefined`. */
  getFeatureState(target: LyraMapFeatureStateTarget): LyraMapFeatureState | undefined {
    return this.session.state.getFeatureState(target);
  }
  /** Removes owned desired feature state for `target` (or one `key`). */
  removeFeatureState(target: LyraMapFeatureStateTarget, key?: string): boolean {
    return this.session.state.removeFeatureState(target, key);
  }
  /** Read-only frozen list of style layers loaded by the current `mapStyle`. */
  get styleLayers(): readonly LyraMapStyleLayer[] { return this.session.state.styleLayers; }
  set styleLayers(_: readonly LyraMapStyleLayer[]) {}
  /** Read-only frozen list of style sources loaded by the current `mapStyle`. */
  get styleSources(): readonly LyraMapStyleSource[] { return this.session.state.styleSources; }
  set styleSources(_: readonly LyraMapStyleSource[]) {}

  /** Opens an explicit vertex-edit session from a completed drawing snapshot. */
  editDrawing(snapshot: LyraMapDrawingSnapshot): boolean {
    const { drawing } = this.session;
    if (!this.isConnected) return false;
    if (drawing.load === 'failed') drawing.load = undefined;
    drawing.editRequested = true;
    return drawing.runtime()?.edit(snapshot) ?? false;
  }
  /** Removes the last accepted drawing vertex. */
  undoDrawing(): boolean { return this.session.drawing.controller?.undo() ?? false; }
  /** Emits a completed drawing snapshot and exits or keeps the session per finish behavior. */
  completeDrawing(): boolean { return this.session.drawing.controller?.complete() ?? false; }
  /** Cancels an armed or active drawing session and clears temporary drawing state. */
  cancelDrawing(): boolean { return this.session.drawing.cancel('cancel'); }

  override render(): TemplateResult {
    return this.session.presentation.render();
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-map': LyraMap;
  }
}
