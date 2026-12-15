import { finiteRange } from '../../../internal/numbers.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';

/** `[[west, south], [east, north]]`, the order maplibre-gl takes. */
export type MapCameraBounds = readonly [readonly [number, number], readonly [number, number]];

/** A camera target accepted by `flyTo()`, `easeTo()` and `jumpTo()`. Every field is optional; an
 *  omitted or unusable field keeps the camera's current value. */
export interface LyraMapCameraOptions {
  /** `[longitude, latitude]`; longitude is clamped into `[-180, 180]`, latitude into `[-90, 90]`. */
  readonly center?: readonly [number, number] | undefined;
  /** Zoom level, clamped into the map's zoom limits (`minZoom`/`maxZoom`, `[0, 22]` by default). */
  readonly zoom?: number | undefined;
  /** Bearing in degrees, clockwise from north. Very large values are reduced modulo 360. */
  readonly bearing?: number | undefined;
  /** Pitch in degrees, clamped into `[0, 85]`. */
  readonly pitch?: number | undefined;
  /** Animation length in milliseconds for `flyTo()` and `easeTo()`, capped at 60000; a negative or
   *  non-finite value uses the engine's own default. Ignored by `jumpTo()` and under `prefers-reduced-motion`. */
  readonly duration?: number | undefined;
}

/** A validated camera target, ready for the engine. */
export interface MapCameraTarget {
  readonly center?: [number, number];
  readonly zoom?: number;
  readonly bearing?: number;
  readonly pitch?: number;
  readonly duration?: number;
}

const MAX_CAMERA_DURATION_MS = 60_000;

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** Validates a camera command's options, or returns `undefined` when nothing in them is usable.
 *  Each field is read once, so a getter cannot pass validation with one value and supply another;
 *  options that throw while being read (a revoked proxy, a throwing getter) are unusable. */
export function normalizeCameraOptions(options: unknown, zoomLimits: readonly [number, number] = [0, 22]): MapCameraTarget | undefined {
  if (typeof options !== 'object' || options === null) return undefined;
  const target: {
    center?: [number, number];
    zoom?: number;
    bearing?: number;
    pitch?: number;
    duration?: number;
  } = {};
  let duration: unknown;
  try {
    const source = options as Record<string, unknown>;
    const center = source['center'];
    if (isRuntimeArray(center) && center.length === 2) {
      const longitude = center[0], latitude = center[1];
      if (isFiniteNumber(longitude) && isFiniteNumber(latitude)) {
        target.center = [finiteRange(longitude, 0, -180, 180), finiteRange(latitude, 0, -90, 90)];
      }
    }
    const zoom = source['zoom'];
    if (isFiniteNumber(zoom)) target.zoom = finiteRange(zoom, zoomLimits[0], zoomLimits[0], zoomLimits[1]);
    const bearing = source['bearing'];
    if (isFiniteNumber(bearing)) {
      // Leave room for the engine to offset the bearing by a full turn without losing precision.
      target.bearing = Math.abs(bearing) > Number.MAX_SAFE_INTEGER - 360 ? bearing % 360 : bearing;
    }
    const pitch = source['pitch'];
    if (isFiniteNumber(pitch)) target.pitch = finiteRange(pitch, 0, 0, 85);
    duration = source['duration'];
  } catch {
    return undefined;
  }
  if (
    target.center === undefined &&
    target.zoom === undefined &&
    target.bearing === undefined &&
    target.pitch === undefined
  ) return undefined;
  if (isFiniteNumber(duration) && duration >= 0) target.duration = finiteRange(duration, 0, 0, MAX_CAMERA_DURATION_MS);
  return Object.freeze(target);
}

/** Running extent of the positions seen so far. */
export interface CoordinateExtent {
  west: number;
  south: number;
  east: number;
  north: number;
  count: number;
}

export function emptyExtent(): CoordinateExtent {
  return { west: Infinity, south: Infinity, east: -Infinity, north: -Infinity, count: 0 };
}

/** Adds one `[longitude, latitude]` to the extent. A non-finite coordinate is skipped; an
 *  out-of-range one is clamped, because the fit validates its box and rejects what a clamp keeps. */
export function extendExtent(extent: CoordinateExtent, longitude: unknown, latitude: unknown): void {
  if (!isFiniteNumber(longitude) || !isFiniteNumber(latitude)) return;
  const lng = finiteRange(longitude, 0, -180, 180);
  const lat = finiteRange(latitude, 0, -90, 90);
  if (lng < extent.west) extent.west = lng;
  if (lng > extent.east) extent.east = lng;
  if (lat < extent.south) extent.south = lat;
  if (lat > extent.north) extent.north = lat;
  extent.count += 1;
}

/** Most positions one `fitToData()` call reads; geometry beyond it is ignored. */
const MAX_FIT_POSITIONS = 5_000_000;

/** Reads one property of caller data; a throwing getter or revoked proxy reads as `undefined`. */
function readField(record: object, key: string): unknown {
  try { return (record as Record<string, unknown>)[key]; } catch { return undefined; }
}

/** Length of a caller array, or `0` when it is not a readable array. */
function readLength(value: unknown): number {
  if (!isRuntimeArray(value)) return 0;
  try {
    const length = value.length;
    return Number.isSafeInteger(length) && length > 0 ? length : 0;
  } catch { return 0; }
}

/**
 * Extends `extent` with every position of a GeoJSON `Feature` or `FeatureCollection`. Iterative,
 * so deeply nested input cannot exhaust the call stack. Every visited object and array spends one
 * unit of the `MAX_FIT_POSITIONS` budget and is visited at most once, so cyclic or self-referencing
 * input ends; a throwing getter or revoked proxy is skipped. The box is a plain west/east span:
 * data straddling the antimeridian frames the long way round.
 */
export function extendExtentWithGeoJson(extent: CoordinateExtent, geojson: unknown): void {
  const budget = { remaining: MAX_FIT_POSITIONS };
  const seen = new WeakSet<object>();
  const stack: unknown[] = [geojson];
  const pushAll = (items: unknown): void => {
    for (let i = readLength(items) - 1; i >= 0 && budget.remaining > 0; i -= 1) {
      let item: unknown;
      try { item = (items as readonly unknown[])[i]; } catch { continue; }
      stack.push(item);
    }
  };
  while (stack.length > 0 && budget.remaining > 0) {
    const node = stack.pop();
    if (typeof node !== 'object' || node === null || seen.has(node)) continue;
    seen.add(node);
    budget.remaining -= 1;
    switch (readField(node, 'type')) {
      case 'FeatureCollection':
        pushAll(readField(node, 'features'));
        break;
      case 'Feature':
        stack.push(readField(node, 'geometry'));
        break;
      case 'GeometryCollection':
        pushAll(readField(node, 'geometries'));
        break;
      case 'Point':
      case 'MultiPoint':
      case 'LineString':
      case 'MultiLineString':
      case 'Polygon':
      case 'MultiPolygon':
        extendExtentWithCoordinates(extent, readField(node, 'coordinates'), budget, seen);
        break;
      default:
        break;
    }
  }
}

/** Walks a GeoJSON `coordinates` tree of any depth, spending one budget unit per array visited. */
function extendExtentWithCoordinates(
  extent: CoordinateExtent,
  coordinates: unknown,
  budget: { remaining: number },
  seen: WeakSet<object>,
): void {
  const stack: unknown[] = [coordinates];
  while (stack.length > 0 && budget.remaining > 0) {
    const node = stack.pop();
    const length = readLength(node);
    if (length === 0 || seen.has(node as object)) continue;
    seen.add(node as object);
    budget.remaining -= 1;
    try {
      const array = node as readonly unknown[];
      const first = array[0];
      if (typeof first === 'number') {
        extendExtent(extent, first, array[1]);
      } else {
        for (let i = length - 1; i >= 0 && stack.length < budget.remaining; i -= 1) stack.push(array[i]);
      }
    } catch { /* An unreadable entry contributes no position. */ }
  }
}

/** The extent as a fit box, or `undefined` when no position was seen. */
export function extentToBounds(extent: CoordinateExtent): MapCameraBounds | undefined {
  if (extent.count === 0) return undefined;
  return Object.freeze([
    Object.freeze([extent.west, extent.south] as const),
    Object.freeze([extent.east, extent.north] as const),
  ] as const);
}
