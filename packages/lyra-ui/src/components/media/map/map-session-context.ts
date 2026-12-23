import type { MapControlsReadiness } from './map-controls-readiness.js';
import type { MapEngineEvents } from './map-engine-events.js';
import type { MapLibreMapCapability, MaplibreModule } from './map-loader.js';
import type { PendingLoadTracker } from './map-pending-load.js';
import type { MapReadiness } from './map-readiness.js';

export type MapHost = HTMLElementTagNameMap['lr-map'];
export type MapView = ReturnType<MapHost['createMapView']>;

/**
 * Native capabilities and ownership tokens shared across one map's controllers.
 * Each controller contributes its own service here and selects only its dependencies.
 * Only the session constructor imports and instantiates the full set.
 */
export interface MapServices {
  readonly view: MapView;
  readonly readiness: MapReadiness;
  readonly controlsReadiness: MapControlsReadiness;
  readonly peerEvents: MapEngineEvents;
  readonly pendingLoads: PendingLoadTracker;
  readonly featureLoads: number;
  readonly uiLoads: ReadonlySet<Promise<unknown>>;
  trackFeatureLoad(work: Promise<void>): void;
  trackUiLoad(work: Promise<unknown>): void;
  map?: MapLibreMapCapability;
  library?: MaplibreModule;
  styleLoaded: boolean;
  connection: number;
  styleGeneration: number;
  updating: boolean;
}
