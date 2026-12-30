import type { MapLibreMapCapability, MaplibreModule } from './map-loader.js';
import { MapEngineEvents } from './map-engine-events.js';
import { PendingLoadTracker } from './map-pending-load.js';
import { MapReadiness } from './map-readiness.js';
import { MapControlsReadiness } from './map-controls-readiness.js';
import type { MapHost, MapServices, MapView } from './map-session-context.js';
import { MapGeographicScene } from './map-geographic-scene.js';
import { MapControlInstallation } from './map-control-installation.js';
import { MapCameraController } from './map-camera-controller.js';
import { MapCameraOwnership } from './map-camera-ownership.js';
import { MapAnchorPlacement } from './map-anchor-placement.js';
import { MapEngineConnection } from './map-engine-connection.js';
import { MapLegendPanel } from './map-legend-panel.js';
import { MapTrackPlayer } from './map-track-player.js';
import { MapLayerInputs } from './map-layer-inputs.js';
import { MapGeneratedLayers, MapChoropleth, MapGeometryLayers } from './map-generated-layers.js';
import { MapLayerPaint } from './map-layer-paint.js';
import { MapMarkerCollection } from './map-marker-collection.js';
import { MapEngineChrome } from './map-engine-chrome.js';
import { MapDrawingSession } from './map-drawing-session.js';
import { MapFeatureBindings } from './map-feature-bindings.js';
import { MapPointerInteraction } from './map-pointer-interaction.js';
import { MapResourceTransaction } from './map-resource-transaction.js';
import { MapSnapshot } from './map-snapshot.js';
import { MapUpdates } from './map-updates.js';
import { MapPresentation } from './map-presentation.js';

/** Shared native lifetime and the controllers participating in it. */
export class MapSession implements MapServices {
  constructor(private readonly host: MapHost, readonly view: MapView) {}

  map?: MapLibreMapCapability;
  // isStyleLoaded() also reflects pending tile loads. Latch style readiness separately
  // so adding our own GeoJSON source never blocks the next update.
  styleLoaded = false;
  library?: MaplibreModule;
  // Late library loads cannot publish after a reconnect.
  connection = 0;
  styleGeneration = 0;
  readonly readiness = new MapReadiness();
  readonly controlsReadiness = new MapControlsReadiness();
  readonly peerEvents = new MapEngineEvents();
  readonly pendingLoads = new PendingLoadTracker();
  updating = false;

  // @renderController MapGeographicScene
  readonly scene = new MapGeographicScene(this, this.host);
  // @renderController MapControlInstallation
  readonly controls = new MapControlInstallation(this, this.host);
  readonly camera = new MapCameraController(this, this.host);
  readonly lease = new MapCameraOwnership(this, this.host);
  // @renderController MapAnchorPlacement
  readonly anchors = new MapAnchorPlacement(this, this.host);
  readonly engine = new MapEngineConnection(this, this.host);
  // @renderController MapLegendPanel
  readonly legend = new MapLegendPanel(this, this.host);
  // @renderController MapTrackPlayer
  readonly playback = new MapTrackPlayer(this, this.host);
  readonly model = new MapLayerInputs(this, this.host);
  readonly layers = new MapGeneratedLayers(this, this.host);
  readonly paint = new MapLayerPaint(this, this.host);
  readonly fill = new MapChoropleth(this, this.host);
  readonly symbols = new MapGeometryLayers(this, this.host);
  // @renderController MapMarkerCollection
  readonly markers = new MapMarkerCollection(this, this.host);
  // @renderController MapEngineChrome
  readonly chrome = new MapEngineChrome(this, this.host);
  readonly drawing = new MapDrawingSession(this, this.host);
  readonly state = new MapFeatureBindings(this, this.host);
  readonly pointer = new MapPointerInteraction(this, this.host);
  readonly resources = new MapResourceTransaction(this, this.host);
  readonly image = new MapSnapshot(this, this.host);
  readonly updates = new MapUpdates(this, this.host);
  // @renderController MapPresentation
  readonly presentation = new MapPresentation(this, this.host);

  /** Optional runtimes still loading, together with the work their arrival resumes. */
  featureLoads = 0;
  /** On-demand UI modules loading for the current update cycle; awaited by `updateComplete`. */
  readonly uiLoads = new Set<Promise<unknown>>();
  hoverReadoutLoading = false;

  /** Readiness waits for an on-demand runtime and the continuation it resumes. */
  trackFeatureLoad(work: Promise<void>): void {
    this.featureLoads += 1;
    this.readiness.invalidate();
    void work.finally(() => { this.featureLoads -= 1; this.readiness.check(); });
  }

  /** Tracks a lazy UI module load so `getUpdateComplete()` resolves after its render commits. */
  trackUiLoad(work: Promise<unknown>): void {
    const tracked = Promise.resolve(work).finally(() => { this.uiLoads.delete(tracked); });
    this.uiLoads.add(tracked);
  }
}
