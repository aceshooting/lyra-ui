import { getOwnDataDescriptor, MISSING_OWN_DATA_DESCRIPTOR, readOwnArrayLength, UNSAFE_OWN_DATA_DESCRIPTOR } from '../../../internal/data-descriptors.js';
import { finiteRange } from '../../../internal/numbers.js';
import { type MapLibreMapCapability } from './map-loader.js';
import { mapOwnValue } from './map-readers.js';
import { isRuntimeArray } from './map-descriptor-values.js';
import type { LyraMapBounds, LyraMapPadding } from './map.class.js';

// Validates `fitBounds()` input and reads the peer camera.

/** An array's own length without invoking a getter or trap; 0 for anything else. */
export function ownListLength(value: unknown): number {
  return isRuntimeArray(value) ? readOwnArrayLength(value) ?? 0 : 0;
}

export function isFiniteCoordinate(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** The two leading own elements of a caller array, read without iterators, getters or traps;
 *  `undefined` when either is missing. Later elements (a GeoJSON altitude) are ignored. */
export function ownLeadingPair(value: unknown): readonly [unknown, unknown] | undefined {
  try {
    if (!isRuntimeArray(value)) return undefined;
    const first = getOwnDataDescriptor(value, '0'), second = getOwnDataDescriptor(value, '1');
    if (first === MISSING_OWN_DATA_DESCRIPTOR || first === UNSAFE_OWN_DATA_DESCRIPTOR ||
      second === MISSING_OWN_DATA_DESCRIPTOR || second === UNSAFE_OWN_DATA_DESCRIPTOR) return undefined;
    return [first.value, second.value];
  } catch { return undefined; }
}

/** Like `ownLeadingPair()`, but `undefined` for anything except a two-element array. */
export function ownPair(value: unknown): readonly [unknown, unknown] | undefined {
  return ownListLength(value) === 2 ? ownLeadingPair(value) : undefined;
}

/** `[[west, south], [east, north]]` read descriptor-safely, or `undefined`. */
export function ownBox(value: unknown): readonly [unknown, unknown, unknown, unknown] | undefined {
  const pair = ownPair(value);
  const southWest = pair && ownPair(pair[0]), northEast = pair && ownPair(pair[1]);
  return southWest && northEast ? [southWest[0], southWest[1], northEast[0], northEast[1]] : undefined;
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
export function normalizeFitBounds(bounds: unknown): LyraMapBounds | undefined {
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
export function normalizeFitPadding(padding: unknown): Readonly<Required<LyraMapPadding>> {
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
export function wrapLongitude(longitude: number): number {
  if (longitude >= -180 && longitude <= 180) return longitude;
  const wrapped = ((((longitude + 180) % 360) + 360) % 360) - 180;
  return wrapped === -180 ? 180 : wrapped;
}

/** A camera as `center`/`zoom` hold it: longitude wrapped into `[-180, 180]`. */
export interface MapCamera {
  readonly center: readonly [number, number];
  readonly zoom: number;
}

/** The peer's current camera in `center`/`zoom` form, or `undefined` when it cannot be read. */
export function readPeerCamera(map: MapLibreMapCapability): MapCamera | undefined {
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
