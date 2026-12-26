import { DEV_DIAGNOSTICS, devWarnOnce } from '../../../internal/dev-warning.js';
import { isConstructor, isObjectLike } from '../../../internal/object-guards.js';
import { resolveOptionalPeerCapability } from '../../../internal/optional-peer-capabilities.js';
import {
  createMapEngineLoader,
  isMaplibreModule,
  loadMaplibre,
  loadMaplibreModule,
  missingMaplibreCapability,
  type LyraMapFeatureRequirements,
  type MapLibreControlConstructor,
  type MapLibreGeoJsonDiff,
  type MapLibreGeoJsonSource,
  type MapLibreMapCapability,
  type MapLibreMarkerCapability,
  type MaplibreModule,
  type MapLibrePopupCapability,
  type MapLibreSourceDataDiff,
} from '../../../internal/maplibre-loader.js';

export { loadMaplibre };
/** @internal */
export { createMapEngineLoader, loadMaplibreModule };
export type {
  LyraMapFeatureRequirements,
  MapLibreGeoJsonDiff,
  MapLibreGeoJsonSource,
  MapLibreMapCapability,
  MapLibreMarkerCapability,
  MaplibreModule,
  MapLibrePopupCapability,
  MapLibreSourceDataDiff,
};

/** The companion additionally provides per-map main-thread and worker readiness. */
interface ModularMapModule extends MaplibreModule {
  Map: new (options: Record<string, unknown>) => MapLibreMapCapability & {
    prepareFeatures(requirements: LyraMapFeatureRequirements, options?: { signal?: AbortSignal }): Promise<void>;
  };
}

function isModularMapModule(candidate: unknown): candidate is ModularMapModule {
  return isMaplibreModule(candidate) &&
    typeof candidate.Map.prototype.prepareFeatures === 'function';
}

let modularMapCapabilities: unknown;
const importModularMap = (): Promise<unknown> => import('@aceshooting/lyra-map').then(source =>
  modularMapCapabilities ??= Object.freeze({
    get Map() { return source.Map; },
    get Marker() { return source.Marker; },
    get Popup() { return source.Popup; },
  }),
);

const modularLoader = /* @__PURE__ */ createMapEngineLoader('@aceshooting/lyra-map', importModularMap, isModularMapModule,
  candidate => missingMaplibreCapability(candidate) ?? 'Map.prototype.prepareFeatures');

/** Loads and validates the optional modular engine without substituting a canonical engine. @internal */
export const loadModularMapModule = modularLoader.loadWith;

/** Lazily loads the modular companion. A rejected import is retried on the next call. */
export function loadModularMap(): Promise<ModularMapModule | null> {
  return modularLoader.get();
}

/**
 * The named control constructor of a control subpath module. The namespace's own export is
 * preferred; its `default` is consulted only when the namespace lacks a usable one, so an interop
 * wrapper carrying both shapes keeps working. @internal
 */
export function mapControlExport(source: unknown, name: string): MapLibreControlConstructor | null {
  const control = (candidate: unknown): unknown => {
    if (!isObjectLike(candidate)) return undefined;
    try { return (candidate as Record<string, unknown>)[name]; } catch { return undefined; }
  };
  try {
    let constructor: unknown;
    const holder = resolveOptionalPeerCapability(source, (candidate): candidate is object => isConstructor(constructor = control(candidate)));
    return holder ? constructor as MapLibreControlConstructor : null;
  } catch { return null; }
}

/** The standard peer controls `<lr-map controls>` can add, by kind. */
type MapControlKind = 'navigation' | 'scale' | 'geolocate' | 'globe' | 'terrain' | 'attribution';

function importModularControl(kind: MapControlKind): Promise<unknown> {
  return kind === 'navigation'
    ? import('@aceshooting/lyra-map/controls/navigation')
    : kind === 'scale' ? import('@aceshooting/lyra-map/controls/scale')
    : kind === 'geolocate' ? import('@aceshooting/lyra-map/controls/geolocate')
    : import('@aceshooting/lyra-map/controls/attribution');
}

/**
 * Loads one standard control constructor for the selected engine. The full engine carries every
 * control on its main module; the modular engine ships each as a subpath import, so a map that
 * declares no control never fetches one. Resolves to `null` when the peer cannot provide it.
 * @internal
 */
export async function loadMapControl(
  kind: MapControlKind,
  engine: 'modular' | 'maplibre',
  module: MaplibreModule | undefined,
  importer: (kind: MapControlKind) => Promise<unknown> = importModularControl,
): Promise<MapLibreControlConstructor | null> {
  if (kind === 'globe' || kind === 'terrain') {
    const runtime = await import('./map-scene-controls.js');
    return kind === 'globe' ? runtime.MapGlobeControl : runtime.MapTerrainControl;
  }
  const name = ({ navigation: 'NavigationControl', scale: 'ScaleControl', geolocate: 'GeolocateControl', attribution: 'AttributionControl' } as const)[kind];
  const provided = module?.[name];
  if (isConstructor(provided)) return provided as MapLibreControlConstructor;
  if (engine !== 'modular') return null;
  try {
    return mapControlExport(await importer(kind), name);
  } catch {
    // The importer's own error is never logged: it can carry file paths.
    if (DEV_DIAGNOSTICS) devWarnOnce(`lyra-map:control:${kind}`, `<lr-map> could not load the ${kind} control from \`@aceshooting/lyra-map\`.`);
    return null;
  }
}
