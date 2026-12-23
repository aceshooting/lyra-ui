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
  if (typeof longitude !== 'number' || typeof latitude !== 'number' || !Number.isFinite(longitude) || !Number.isFinite(latitude)) return;
  const lng = longitude < -180 ? -180 : longitude > 180 ? 180 : longitude;
  const lat = latitude < -90 ? -90 : latitude > 90 ? 90 : latitude;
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

/** What is left of one `fitToData()` read, and the containers it has already visited. */
interface FitWalk {
  remaining: number;
  readonly seen: WeakSet<object>;
}

/**
 * Depth-first walk of nested caller arrays. `visit` consumes one node and returns the array to
 * descend into, if any. Slots are read one at a time, in order, and each spends one unit of the
 * budget whatever it holds, so a huge, sparse or repeated array ends with the budget, never queues
 * more than one cursor per open level, and keeps its leading entries when the budget runs out. An
 * unreadable slot is skipped.
 */
function walkFitNodes(root: unknown, walk: FitWalk, visit: (node: unknown) => unknown): void {
  const cursors: { readonly items: readonly unknown[]; readonly length: number; next: number }[] = [];
  const enter = (node: unknown): void => {
    const items = visit(node), length = readLength(items);
    if (length > 0) cursors.push({ items: items as readonly unknown[], length, next: 0 });
  };
  enter(root);
  for (let cursor = cursors.at(-1); cursor && walk.remaining > 0; cursor = cursors.at(-1)) {
    const index = cursor.next++;
    // Leaving an exhausted array before descending keeps a chain of one-entry arrays flat.
    if (cursor.next >= cursor.length) cursors.pop();
    walk.remaining -= 1;
    let entry: unknown;
    try { entry = cursor.items[index]; } catch { continue; }
    enter(entry);
  }
}

/** Whether `node` is an object this walk has not visited yet; marks it visited. */
function firstVisit(walk: FitWalk, node: unknown): node is object {
  if (typeof node !== 'object' || node === null || walk.seen.has(node)) return false;
  walk.seen.add(node);
  return true;
}

/** Directly scans a coordinate array tree without per-ring cursor allocation for standard depths,
 *  spending the same budget and preserving cycle protection on container arrays. */
function scanCoordinates(extent: CoordinateExtent, coordinates: unknown, walk: FitWalk, depth: number): void {
  if (walk.remaining <= 0 || !Array.isArray(coordinates)) return;
  let length: number;
  try {
    length = coordinates.length;
  } catch {
    return;
  }
  if (!Number.isSafeInteger(length) || length <= 0) return;
  if (walk.seen.has(coordinates)) return;
  let first: unknown;
  try {
    first = coordinates[0];
  } catch {
    return;
  }
  if (typeof first === 'number') {
    // Leaf coordinate tuple: reading two numbers cannot cycle.
    walk.seen.add(coordinates);
    let second: unknown;
    try { second = coordinates[1]; } catch { return; }
    extendExtent(extent, first, second);
    return;
  }
  if (depth >= 4) {
    extendExtentWithCoordinates(extent, coordinates, walk);
    return;
  }
  walk.seen.add(coordinates);
  for (let index = 0; index < length && walk.remaining > 0; index += 1) {
    walk.remaining -= 1;
    let entry: unknown;
    try { entry = coordinates[index]; } catch { continue; }
    if (Array.isArray(entry)) scanCoordinates(extent, entry, walk, depth + 1);
  }
}

/**
 * Extends `extent` with every position of a GeoJSON `Feature` or `FeatureCollection`. Iterative,
 * so deeply nested input cannot exhaust the call stack. Every array slot and nested geometry spends
 * one unit of the `MAX_FIT_POSITIONS` budget and every container is visited at most once, so
 * cyclic, sparse or self-referencing input ends; a throwing getter or revoked proxy is skipped. The
 * box is a plain west/east span: data straddling the antimeridian frames the long way round.
 */
export function extendExtentWithGeoJson(extent: CoordinateExtent, geojson: unknown): void {
  const walk: FitWalk = { remaining: MAX_FIT_POSITIONS, seen: new WeakSet() };
  walkFitNodes(geojson, walk, (root) => {
    for (let node = root; walk.remaining > 0 && firstVisit(walk, node);) {
      switch (readField(node, 'type')) {
        case 'FeatureCollection':
          return readField(node, 'features');
        case 'GeometryCollection':
          return readField(node, 'geometries');
        case 'Feature':
          walk.remaining -= 1;
          node = readField(node, 'geometry');
          continue;
        case 'Point': {
          walk.remaining -= 1;
          const coords = readField(node, 'coordinates');
          if (isRuntimeArray(coords)) {
            let lng: unknown;
            let lat: unknown;
            try {
              if (coords.length > 0) {
                lng = coords[0];
                if (typeof lng === 'number') lat = coords[1];
                else { scanCoordinates(extent, coords, walk, 0); return undefined; }
              }
            } catch { return undefined; }
            if (typeof lng === 'number') extendExtent(extent, lng, lat);
          }
          return undefined;
        }
        case 'MultiPoint':
        case 'LineString':
        case 'MultiLineString':
        case 'Polygon':
        case 'MultiPolygon':
          walk.remaining -= 1;
          scanCoordinates(extent, readField(node, 'coordinates'), walk, 0);
          return undefined;
        default:
          return undefined;
      }
    }
    return undefined;
  });
}

/** Walks a GeoJSON `coordinates` tree of any depth on the caller's budget. */
function extendExtentWithCoordinates(extent: CoordinateExtent, coordinates: unknown, walk: FitWalk): void {
  walkFitNodes(coordinates, walk, (node) => {
    if (readLength(node) === 0 || !firstVisit(walk, node)) return undefined;
    try {
      const array = node as readonly unknown[], first = array[0];
      if (typeof first !== 'number') return array;
      extendExtent(extent, first, array[1]);
    } catch { /* An unreadable entry contributes no position. */ }
    return undefined;
  });
}

/** The extent as a fit box, or `undefined` when no position was seen. */
export function extentToBounds(extent: CoordinateExtent): MapCameraBounds | undefined {
  if (extent.count === 0) return undefined;
  return Object.freeze([
    Object.freeze([extent.west, extent.south] as const),
    Object.freeze([extent.east, extent.north] as const),
  ] as const);
}
