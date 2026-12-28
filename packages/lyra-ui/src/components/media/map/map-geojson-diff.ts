import type { Feature, Geometry } from 'geojson';
import {
  getOwnDataDescriptor,
  isPlainDataRecord,
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
} from '../../../internal/data-descriptors.js';
import { isSafeNonArrayObject } from '../../../internal/object-guards.js';
import type { MapLibreGeoJsonDiff } from './map-loader.js';
import { isRuntimeArray } from './map-descriptor-values.js';


/** Automatic diff ceiling; larger collections can use an explicit caller-authored source diff. */
const GEOJSON_DIFF_FEATURE_LIMIT = 50_000;
/** Up to here every collection is copied for the comparison. A larger one that follows another is
 * copied only when it reuses at least half of its features: otherwise the copy alone costs more than
 * sending the whole source. */
const GEOJSON_DIFF_ALWAYS_FEATURES = 10_000;
/** Maximum values traversed while proving retained GeoJSON geometry unchanged. */
const GEOJSON_DIFF_VALUE_LIMIT = 50_000;
const GEOJSON_DIFF_VALUES_PER_FEATURE = 4_096;
const GEOJSON_DIFF_MAX_VALUES = 10_000_000;
/** Changes that always stay incremental, however large their share of the source is. */
const GEOJSON_DIFF_FREE_CHANGES = 1_000;
/** What a feature costs beside its geometry when the whole source is sent, and what one changed
 * feature costs in a diff, both in the unit of one geometry value. */
const GEOJSON_FEATURE_VALUES = 30;
const GEOJSON_DIFF_CHANGE_VALUES = 72;
const GEOJSON_GEOMETRY_SAMPLES = 16;
/** One `update` entry of {@link GeoJsonUpdateDiff}: the public property diff entry plus the
 * caller's next geometry, present only when a retained feature's geometry changed. */
type GeoJsonUpdateDiffEntry = MapLibreGeoJsonDiff['update'][number] & { readonly newGeometry?: Geometry };

/** The automatic diff this component sends to maplibre-gl's `updateData()`. It is a subtype of
 * the public {@link MapLibreGeoJsonDiff}: every entry also carries `newGeometry` when a retained
 * feature moved, which maplibre-gl's own diff accepts. */
export interface GeoJsonUpdateDiff extends MapLibreGeoJsonDiff {
  readonly update: readonly GeoJsonUpdateDiffEntry[];
}

function geometryWorkLimit(features: number): number {
  return Math.min(GEOJSON_DIFF_MAX_VALUES, Math.max(GEOJSON_DIFF_VALUE_LIMIT, features * GEOJSON_DIFF_VALUES_PER_FEATURE));
}
/** Maximum recursive nesting admitted into the descriptor-safe GeoJSON comparison projection. */
const GEOJSON_PROJECTION_DEPTH_LIMIT = 100;
const INVALID_GEOJSON_PROJECTION_VALUE = /* @__PURE__ */ Symbol('invalid-geojson-projection-value');

/** Per-map projection cache for immutable GeoJSON collections and geometries. Feature fields and
 * property values are read again for every collection, so an in-place edit reaches the next diff. */
export interface GeoJsonProjectionCache {
  comparableValues: WeakMap<object, unknown>;
  aliasedSnapshots: WeakSet<object>;
  collections: WeakMap<object, CanonicalGeoJsonProjection>;
  /** Feature objects of large collections, which tell whether the next one reuses them. */
  admittedFeatures?: WeakSet<object>;
}

/** Allocates an isolated projection cache so refreshing one map never evicts sibling maps. */
export function createGeoJsonProjectionCache(): GeoJsonProjectionCache {
  return {
    comparableValues: new WeakMap(),
    aliasedSnapshots: new WeakSet(),
    collections: new WeakMap(),
  };
}

/** Clears one instance's projection cache before re-projecting explicitly refreshed mutable data. */
export function resetGeoJsonProjectionCache(cache: GeoJsonProjectionCache): void {
  cache.comparableValues = new WeakMap();
  cache.aliasedSnapshots = new WeakSet();
  cache.collections = new WeakMap();
}

interface GeoJsonProjectionBudget {
  remaining: number;
  readonly seen: WeakMap<object, unknown>;
  /** Values currently being projected; re-entry is a JSON-inexpressible cycle, not an alias. */
  readonly active: WeakSet<object>;
  /** Per-geometry visit stamp to detect intra-geometry object aliasing in O(1). */
  readonly visitStamp: WeakMap<object, number>;
  /** Projected snapshots known to contain internal object aliases. */
  readonly aliasedSnapshots: WeakSet<object>;
  stamp: number;
  aliased: boolean;
  hasUntileableProperties: boolean;
}

interface CanonicalGeoJsonDiagnosticFeature {
  readonly id: string | number | undefined;
  readonly index: number;
  /** Own enumerable data descriptors copied in source order; values stay opaque identities. */
  readonly properties: ReadonlyMap<string, unknown>;
}

interface CanonicalGeoJsonFeature extends CanonicalGeoJsonDiagnosticFeature {
  readonly id: string | number;
  /** The peer-facing feature identity; no component code reads it after this projection. */
  readonly feature: Feature;
  readonly geometry: unknown;
  readonly bbox: unknown;
  readonly geometryIdentity: unknown;
  readonly bboxIdentity: unknown;
  readonly geometryAliased: boolean;
  readonly bboxAliased: boolean;
}

interface CanonicalGeoJsonCollection {
  readonly ordered: readonly CanonicalGeoJsonFeature[];
  readonly byId: ReadonlyMap<string | number, CanonicalGeoJsonFeature>;
}

/** Descriptor metadata used internally; the original GeoJSON value remains peer-facing only. */
export interface CanonicalGeoJsonProjection {
  readonly diagnostics: readonly CanonicalGeoJsonDiagnosticFeature[];
  readonly collection: CanonicalGeoJsonCollection | undefined;
  /** True when any projected feature carries a finite numeric property exceeding MAX_SAFE_INTEGER. */
  readonly hasUntileableProperties?: boolean;
  /** Set by an explicit mutable-source refresh: the peer may already hold the mutated objects. */
  readonly refreshed?: boolean;
}

const EMPTY_CANONICAL_GEOJSON_DIAGNOSTICS: readonly CanonicalGeoJsonDiagnosticFeature[] = /* @__PURE__ */ Object.freeze([]);
const EMPTY_CANONICAL_GEOJSON_PROPERTIES: ReadonlyMap<string, unknown> = /* @__PURE__ */ new Map();

function emptyCanonicalProjection(): CanonicalGeoJsonProjection {
  return Object.freeze({
    diagnostics: EMPTY_CANONICAL_GEOJSON_DIAGNOSTICS,
    collection: undefined,
  });
}

function spendGeoJsonProjectionWork(budget: GeoJsonProjectionBudget): boolean {
  if (budget.remaining <= 0) return false;
  budget.remaining -= 1;
  return true;
}

function projectedGeoJsonOwnValue(
  value: object,
  key: PropertyKey,
  budget: GeoJsonProjectionBudget,
): unknown {
  if (!spendGeoJsonProjectionWork(budget)) return INVALID_GEOJSON_PROJECTION_VALUE;
  const descriptor = getOwnDataDescriptor(value, key);
  if (descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) return INVALID_GEOJSON_PROJECTION_VALUE;
  return descriptor === MISSING_OWN_DATA_DESCRIPTOR ? descriptor : descriptor.value;
}

/**
 * Captures the JSON-shaped geometry/bbox data that the incremental diff needs, never the original
 * object. Accessors, custom prototypes, cycles that cannot be represented, and exhausted work
 * reject the fast path while leaving the peer-facing GeoJSON identity intact for `setData()`.
 */
function projectGeoJsonComparableValue(
  value: unknown,
  budget: GeoJsonProjectionBudget,
  depth = 0,
): unknown {
  if (!spendGeoJsonProjectionWork(budget) || depth > GEOJSON_PROJECTION_DEPTH_LIMIT)
    return INVALID_GEOJSON_PROJECTION_VALUE;
  if (
    value === null ||
    value === undefined ||
    typeof value === 'boolean' ||
    typeof value === 'string'
  )
    return value;
  if (typeof value === 'number')
    return Number.isFinite(value) ? value : INVALID_GEOJSON_PROJECTION_VALUE;
  if (typeof value !== 'object') return INVALID_GEOJSON_PROJECTION_VALUE;
  if (budget.active.has(value)) return INVALID_GEOJSON_PROJECTION_VALUE;
  const remembered = budget.seen.get(value);
  if (remembered !== undefined) {
    if (budget.visitStamp.get(value) === budget.stamp || (typeof remembered === 'object' && remembered !== null && budget.aliasedSnapshots.has(remembered))) {
      budget.aliased = true;
    } else {
      budget.visitStamp.set(value, budget.stamp);
    }
    return remembered;
  }

  if (isRuntimeArray(value)) {
    const length = projectedGeoJsonOwnValue(value, 'length', budget);
    if (
      length === INVALID_GEOJSON_PROJECTION_VALUE ||
      length === MISSING_OWN_DATA_DESCRIPTOR ||
      typeof length !== 'number' ||
      !Number.isSafeInteger(length) ||
      length < 0 ||
      length > budget.remaining
    )
      return INVALID_GEOJSON_PROJECTION_VALUE;
    const output: unknown[] = new Array(length);
    const prevAliased = budget.aliased;
    budget.seen.set(value, output);
    budget.visitStamp.set(value, budget.stamp);
    let enteredActive = false;
    let completed = false;
    try {
      for (let index = 0; index < length; index += 1) {
        const entry = projectedGeoJsonOwnValue(value, index, budget);
        if (entry === INVALID_GEOJSON_PROJECTION_VALUE) return entry;
        if (entry === MISSING_OWN_DATA_DESCRIPTOR) continue;
        // Fast inline path for primitive coordinate elements (numbers/strings/booleans/null/undefined).
        if (typeof entry === 'number') {
          if (!spendGeoJsonProjectionWork(budget) || depth + 1 > GEOJSON_PROJECTION_DEPTH_LIMIT || !Number.isFinite(entry)) {
            return INVALID_GEOJSON_PROJECTION_VALUE;
          }
          output[index] = entry;
          continue;
        }
        if (entry === null || entry === undefined || typeof entry === 'boolean' || typeof entry === 'string') {
          if (!spendGeoJsonProjectionWork(budget) || depth + 1 > GEOJSON_PROJECTION_DEPTH_LIMIT) {
            return INVALID_GEOJSON_PROJECTION_VALUE;
          }
          output[index] = entry;
          continue;
        }
        if (!enteredActive) {
          budget.active.add(value);
          enteredActive = true;
        }
        const projected = projectGeoJsonComparableValue(entry, budget, depth + 1);
        if (projected === INVALID_GEOJSON_PROJECTION_VALUE) return projected;
        output[index] = projected;
      }
      if (!prevAliased && budget.aliased) budget.aliasedSnapshots.add(output);
      completed = true;
      return output;
    } finally {
      if (enteredActive) budget.active.delete(value);
      if (!completed) budget.seen.delete(value);
    }
  }

  if (!isPlainDataRecord(value)) return INVALID_GEOJSON_PROJECTION_VALUE;
  const output = Object.create(null) as Record<string, unknown>;
  const prevAliased = budget.aliased;
  budget.seen.set(value, output);
  budget.visitStamp.set(value, budget.stamp);
  budget.active.add(value);
  let completed = false;
  try {
    const keys = Object.keys(value);
    for (let index = 0; index < keys.length; index += 1) {
      const key = keys[index]!;
      const entry = projectedGeoJsonOwnValue(value, key, budget);
      if (entry === INVALID_GEOJSON_PROJECTION_VALUE) return entry;
      if (entry === MISSING_OWN_DATA_DESCRIPTOR) continue;
      if (typeof entry === 'string' || entry === null || entry === undefined || typeof entry === 'boolean') {
        if (!spendGeoJsonProjectionWork(budget) || depth + 1 > GEOJSON_PROJECTION_DEPTH_LIMIT) {
          return INVALID_GEOJSON_PROJECTION_VALUE;
        }
        output[key] = entry;
        continue;
      }
      if (typeof entry === 'number') {
        if (!spendGeoJsonProjectionWork(budget) || depth + 1 > GEOJSON_PROJECTION_DEPTH_LIMIT || !Number.isFinite(entry)) {
          return INVALID_GEOJSON_PROJECTION_VALUE;
        }
        output[key] = entry;
        continue;
      }
      const projected = projectGeoJsonComparableValue(entry, budget, depth + 1);
      if (projected === INVALID_GEOJSON_PROJECTION_VALUE) return projected;
      output[key] = projected;
    }
    if (!prevAliased && budget.aliased) budget.aliasedSnapshots.add(output);
    completed = true;
    return output;
  } catch {
    return INVALID_GEOJSON_PROJECTION_VALUE;
  } finally {
    budget.active.delete(value);
    if (!completed) budget.seen.delete(value);
  }
}

function projectGeoJsonProperties(
  value: unknown,
  budget: GeoJsonProjectionBudget,
): ReadonlyMap<string, unknown> | undefined {
  if (value === null || value === undefined) return EMPTY_CANONICAL_GEOJSON_PROPERTIES;
  if (!isSafeNonArrayObject(value)) return undefined;
  let output: Map<string, unknown> | undefined;
  try {
    const keys = Object.keys(value);
    for (let index = 0; index < keys.length; index += 1) {
      const key = keys[index]!;
      const entry = projectedGeoJsonOwnValue(value, key, budget);
      if (entry === INVALID_GEOJSON_PROJECTION_VALUE) return undefined;
      if (entry === MISSING_OWN_DATA_DESCRIPTOR) continue;
      if (typeof entry === 'number' && Number.isFinite(entry) && Math.abs(entry) > Number.MAX_SAFE_INTEGER) {
        budget.hasUntileableProperties = true;
      }
      output ??= new Map();
      output.set(key, entry);
    }
  } catch {
    return undefined;
  }
  return output ?? EMPTY_CANONICAL_GEOJSON_PROPERTIES;
}

function projectGeoJsonFeature(
  value: unknown,
  index: number,
  budget: GeoJsonProjectionBudget,
): {
  readonly diagnostic: CanonicalGeoJsonDiagnosticFeature;
  readonly feature: CanonicalGeoJsonFeature | undefined;
} | undefined {
  if (!isSafeNonArrayObject(value)) return undefined;
  const type = projectedGeoJsonOwnValue(value, 'type', budget);
  const id = projectedGeoJsonOwnValue(value, 'id', budget);
  const geometry = projectedGeoJsonOwnValue(value, 'geometry', budget);
  const bbox = projectedGeoJsonOwnValue(value, 'bbox', budget);
  const properties = projectedGeoJsonOwnValue(value, 'properties', budget);
  if (properties === INVALID_GEOJSON_PROJECTION_VALUE) return undefined;
  const projectedProperties = projectGeoJsonProperties(
    properties === MISSING_OWN_DATA_DESCRIPTOR ? undefined : properties,
    budget,
  );
  if (!projectedProperties) return undefined;
  const diagnostic: CanonicalGeoJsonDiagnosticFeature = Object.freeze({
    id: typeof id === 'string' || typeof id === 'number' ? id : undefined,
    index,
    properties: projectedProperties,
  });
  if (
    type === INVALID_GEOJSON_PROJECTION_VALUE ||
    id === INVALID_GEOJSON_PROJECTION_VALUE ||
    geometry === INVALID_GEOJSON_PROJECTION_VALUE ||
    bbox === INVALID_GEOJSON_PROJECTION_VALUE ||
    type !== 'Feature' ||
    id === MISSING_OWN_DATA_DESCRIPTOR ||
    (typeof id !== 'string' && typeof id !== 'number')
  )
    return { diagnostic, feature: undefined };
  budget.stamp += 1;
  budget.aliased = false;
  const comparableGeometry = projectGeoJsonComparableValue(
    geometry === MISSING_OWN_DATA_DESCRIPTOR ? undefined : geometry,
    budget,
  );
  const geometryAliased = budget.aliased;
  if (comparableGeometry === INVALID_GEOJSON_PROJECTION_VALUE)
    return { diagnostic, feature: undefined };
  let comparableBbox: unknown;
  let bboxAliased = false;
  if (bbox === MISSING_OWN_DATA_DESCRIPTOR || bbox === undefined) {
    if (!spendGeoJsonProjectionWork(budget)) return { diagnostic, feature: undefined };
    comparableBbox = undefined;
  } else {
    budget.stamp += 1;
    budget.aliased = false;
    comparableBbox = projectGeoJsonComparableValue(bbox, budget);
    bboxAliased = budget.aliased;
    if (comparableBbox === INVALID_GEOJSON_PROJECTION_VALUE)
      return { diagnostic, feature: undefined };
  }
  const feature: CanonicalGeoJsonFeature = {
    id,
    index,
    feature: value as unknown as Feature,
    geometryIdentity: geometry,
    bboxIdentity: bbox,
    geometry: comparableGeometry,
    bbox: comparableBbox,
    geometryAliased,
    bboxAliased,
    properties: projectedProperties,
  };
  return {
    diagnostic,
    feature,
  };
}

/** Whether a large collection consists mostly of feature objects that this map has not seen, as when
 * an application builds all rows again. The first one is never told so: a small change after the load
 * is then incremental. Remembers the features. */
function mostlyNewFeatures(features: readonly unknown[], cache: GeoJsonProjectionCache): boolean {
  const first = !cache.admittedFeatures;
  const admitted = (cache.admittedFeatures ??= new WeakSet());
  let fresh = 0;
  for (let index = 0; index < features.length; index += 1) {
    const entry = getOwnDataDescriptor(features, index);
    if (typeof entry === 'symbol' || typeof entry.value !== 'object' || entry.value === null || admitted.has(entry.value)) continue;
    admitted.add(entry.value);
    fresh += 1;
  }
  return !first && fresh * 2 > features.length;
}

/**
 * Captures bounded descriptor metadata and comparable geometry snapshots. Raw geometry/bbox
 * identities are retained only for identity checks; caller data is never read through accessors.
 * @internal
 */
export function projectGeoJson(
  value: unknown,
  comparableValues = new WeakMap<object, unknown>(),
  aliasedSnapshots = new WeakSet<object>(),
  cache?: GeoJsonProjectionCache,
): CanonicalGeoJsonProjection {
  try {
    if (!isSafeNonArrayObject(value)) return emptyCanonicalProjection();
    const budget: GeoJsonProjectionBudget = {
      remaining: GEOJSON_DIFF_VALUE_LIMIT,
      seen: comparableValues,
      active: new WeakSet(),
      visitStamp: new WeakMap(),
      aliasedSnapshots,
      stamp: 0,
      aliased: false,
      hasUntileableProperties: false,
    };
    const type = projectedGeoJsonOwnValue(value, 'type', budget);
    const features = projectedGeoJsonOwnValue(value, 'features', budget);
    if (
      type !== 'FeatureCollection' ||
      features === INVALID_GEOJSON_PROJECTION_VALUE ||
      features === MISSING_OWN_DATA_DESCRIPTOR ||
      !isRuntimeArray(features)
    )
      return emptyCanonicalProjection();
    const length = projectedGeoJsonOwnValue(features, 'length', budget);
    if (
      length === INVALID_GEOJSON_PROJECTION_VALUE ||
      length === MISSING_OWN_DATA_DESCRIPTOR ||
      typeof length !== 'number' ||
      !Number.isSafeInteger(length) ||
      length < 0 ||
      length > GEOJSON_DIFF_FEATURE_LIMIT
    )
      return emptyCanonicalProjection();
    if (cache && length > GEOJSON_DIFF_ALWAYS_FEATURES && mostlyNewFeatures(features, cache)) return emptyCanonicalProjection();
    budget.remaining = geometryWorkLimit(length);
    const diagnostics: CanonicalGeoJsonDiagnosticFeature[] = [];
    const ordered: CanonicalGeoJsonFeature[] = [];
    const byId = new Map<string | number, CanonicalGeoJsonFeature>();
    let collectionIsAddressable = true;
    for (let index = 0; index < length; index += 1) {
      const candidate = projectedGeoJsonOwnValue(features, index, budget);
      if (
        candidate === INVALID_GEOJSON_PROJECTION_VALUE ||
        candidate === MISSING_OWN_DATA_DESCRIPTOR
      ) {
        collectionIsAddressable = false;
        continue;
      }
      const projected = projectGeoJsonFeature(candidate, index, budget);
      if (!projected) {
        collectionIsAddressable = false;
        continue;
      }
      diagnostics.push(projected.diagnostic);
      const feature = projected.feature;
      if (!feature || byId.has(feature.id)) {
        collectionIsAddressable = false;
        continue;
      }
      ordered.push(feature);
      byId.set(feature.id, feature);
    }
    return Object.freeze({
      diagnostics: Object.freeze(diagnostics),
      ...(budget.hasUntileableProperties ? { hasUntileableProperties: true } : {}),
      collection:
        collectionIsAddressable && ordered.length === length
          ? Object.freeze({ ordered: Object.freeze(ordered), byId })
          : undefined,
    });
  } catch {
    return emptyCanonicalProjection();
  }
}

interface GeoJsonValueComparison {
  remaining: number;
  /** Set once the shared work budget runs out, so an unproven result never reads as "changed". */
  exhausted: boolean;
  readonly forward?: WeakMap<object, object>;
  readonly reverse?: WeakMap<object, object>;
}

/** Bounded equality for the trusted internal JSON snapshots created by `projectGeoJsonComparableValue`.
 * Preserves sparse-array, member-order and alias distinctions without per-slot descriptor reflection. */
function sameGeoJsonValue(
  previous: unknown,
  next: unknown,
  comparison: GeoJsonValueComparison,
): boolean {
  if (comparison.remaining <= 0) {
    comparison.exhausted = true;
    return false;
  }
  comparison.remaining -= 1;
  if (Object.is(previous, next)) return true;
  if (
    previous === null ||
    next === null ||
    typeof previous !== 'object' ||
    typeof next !== 'object'
  )
    return false;

  const forward = comparison.forward;
  if (forward) {
    const reverse = comparison.reverse!;
    const pairedNext = forward.get(previous);
    if (pairedNext) return pairedNext === next;
    const pairedPrevious = reverse.get(next);
    if (pairedPrevious) return pairedPrevious === previous;
    forward.set(previous, next);
    reverse.set(next, previous);
  }

  const previousIsArray = Array.isArray(previous);
  const nextIsArray = Array.isArray(next);
  if (previousIsArray || nextIsArray) {
    if (!previousIsArray || !nextIsArray || previous.length !== next.length) return false;
    for (let index = 0; index < previous.length; index += 1) {
      const hasBefore = index in previous;
      const hasAfter = index in next;
      if (hasBefore !== hasAfter) return false;
      if (!hasBefore) continue;
      const beforeVal = previous[index];
      const afterVal = next[index];
      if (typeof beforeVal !== 'object' || beforeVal === null) {
        if (comparison.remaining <= 0) { comparison.exhausted = true; return false; }
        comparison.remaining -= 1;
        if (!Object.is(beforeVal, afterVal)) return false;
      } else if (!sameGeoJsonValue(beforeVal, afterVal, comparison)) {
        return false;
      }
    }
    return true;
  }

  const prevRecord = previous as Record<string, unknown>;
  const nextRecord = next as Record<string, unknown>;
  const previousKeys = Object.keys(prevRecord);
  const nextKeys = Object.keys(nextRecord);
  if (previousKeys.length !== nextKeys.length) return false;
  for (let index = 0; index < previousKeys.length; index += 1) {
    const key = previousKeys[index]!;
    if (key !== nextKeys[index]) return false;
    const beforeVal = prevRecord[key];
    const afterVal = nextRecord[key];
    if (typeof beforeVal !== 'object' || beforeVal === null) {
      if (comparison.remaining <= 0) { comparison.exhausted = true; return false; }
      comparison.remaining -= 1;
      if (!Object.is(beforeVal, afterVal)) return false;
    } else if (!sameGeoJsonValue(beforeVal, afterVal, comparison)) {
      return false;
    }
  }
  return true;
}

/** Whether a projected geometry snapshot can travel as maplibre-gl's `newGeometry`, which the
 * engine ignores when falsy; null, missing, and non-object geometry stay on `setData()`. */
function isGeometrySnapshot(value: unknown): boolean {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function countGeometryValues(value: unknown): number {
  if (typeof value !== 'object' || value === null) return 1;
  let count = 1;
  for (const entry of Array.isArray(value) ? value : Object.values(value)) count += countGeometryValues(entry);
  return count;
}

/** Mean number of values in a geometry, from features spread over the collection. */
function typicalGeometryValues(ordered: readonly CanonicalGeoJsonFeature[]): number {
  const samples = Math.min(GEOJSON_GEOMETRY_SAMPLES, ordered.length);
  let count = 0;
  for (let sample = 0; sample < samples; sample += 1)
    count += countGeometryValues(ordered[Math.floor((sample * ordered.length) / samples)]!.geometry);
  return count / samples;
}

/**
 * Builds a maplibre-gl `updateData()` diff when stable feature ids make the change addressable,
 * and returns `null` otherwise so the caller replaces the whole source instead. Property changes,
 * geometry changes, additions, removals, and order changes all stay on the incremental path.
 *
 * `setData()` unconditionally re-tiles and repaints an entire source with no diffing. That is
 * invisible on a static map and expensive on an animated one: advancing a choropleth a step every
 * few hundred milliseconds, or moving tracked points, re-tiles every feature each time when only a
 * few values or coordinates changed.
 *
 * Both collections must be addressable: every feature is a `Feature` with a string or number `id`
 * unique within its collection (ids are compared with `Map` semantics, so `1` and `'1'` differ).
 * Missing or duplicate ids, accessors, custom prototypes, cycles, or exhausted comparison work
 * return `null`. A retained feature whose geometry changed to another geometry object emits
 * `newGeometry` with the caller's next geometry; a geometry that becomes null or missing, or a
 * changed `bbox`, has no `updateData()` form and returns `null`. So does a geometry change made in
 * place (the same feature or geometry object, or an explicit mutable-source refresh): the engine
 * reads the old geometry it holds to invalidate the tiles a moved feature leaves. Geometry is
 * compared through a bounded, descriptor-safe projection of its JSON data graph; caller data is
 * never mutated, and the peer receives the caller's own feature and geometry identities exactly as
 * `setData()` would.
 *
 * MapLibre applies removals before additions. To preserve the feature collection's observable
 * order, the longest next-order prefix already appearing in previous order stays in place; the
 * remaining suffix is removed and re-added in its exact next order. Appends and ordinary removals
 * therefore remain minimal, while a reorder changes only the suffix it invalidated. The work is
 * linear in the feature count plus the compared geometry values.
 *
 * A diff of most features costs more than the whole source: the engine merges the change list with
 * the one that still waits, and copies both. So the comparison stops and returns `null` once the
 * changes outweigh the source. Many small features reach that at about half; features with a
 * detailed geometry stay incremental when only their properties change.
 */
export function buildProjectedGeoJsonPropertyDiff(
  previous: CanonicalGeoJsonProjection,
  next: CanonicalGeoJsonProjection,
): GeoJsonUpdateDiff | null {
  const previousCollection = previous.collection;
  const nextCollection = next.collection;
  if (!previousCollection || !nextCollection) return null;

  const retained = new Set<string | number>();
  let previousIndex = -1;
  for (const feature of nextCollection.ordered) {
    const before = previousCollection.byId.get(feature.id);
    if (!before || before.index <= previousIndex) break;
    retained.add(feature.id);
    previousIndex = before.index;
  }

  const features = nextCollection.ordered.length;
  let changes = features - retained.size;
  let movedGeometries = changes;
  let geometryValues: number | undefined;
  const outweighsSource = (): boolean => {
    if (changes <= GEOJSON_DIFF_FREE_CHANGES) return false;
    geometryValues ??= typicalGeometryValues(nextCollection.ordered);
    return changes * GEOJSON_DIFF_CHANGE_VALUES + movedGeometries * geometryValues >
      features * (GEOJSON_FEATURE_VALUES + geometryValues);
  };
  if (outweighsSource()) return null;

  // One work budget spans every compared feature; alias pairing stays per compared value pair and
  // is allocated only when at least one side actually carries internal object aliasing.
  const budget = { remaining: geometryWorkLimit(features), exhausted: false };
  const same = (before: unknown, after: unknown, aliased: boolean): boolean => {
    // Immutable inputs reuse the same snapshot; explicit mutable refresh creates a new one.
    if (Object.is(before, after)) return true;
    const comparison: GeoJsonValueComparison = aliased
      ? { remaining: budget.remaining, exhausted: false, forward: new WeakMap(), reverse: new WeakMap() }
      : { remaining: budget.remaining, exhausted: false };
    const result = sameGeoJsonValue(before, after, comparison);
    budget.remaining = comparison.remaining;
    if (comparison.exhausted) budget.exhausted = true;
    return result;
  };

  const update: {
    id: string | number;
    newGeometry?: Geometry;
    addOrUpdateProperties: { key: string; value: unknown }[];
    removeProperties: string[];
  }[] = [];

  for (const after of nextCollection.ordered) {
    if (!retained.has(after.id)) continue;
    const before = previousCollection.byId.get(after.id)!;
    if (!same(before.bbox, after.bbox, before.bboxAliased || after.bboxAliased)) return null;
    const geometryChanged = !same(before.geometry, after.geometry, before.geometryAliased || after.geometryAliased);
    if (budget.exhausted) return null;
    // MapLibre invalidates the tiles under the geometry it already holds, so that geometry must
    // still be the previous one: an in-place mutation or a refresh keeps the full replacement.
    if (
      geometryChanged &&
      (next.refreshed === true ||
        !isGeometrySnapshot(after.geometry) ||
        before.feature === after.feature ||
        before.geometryIdentity === after.geometryIdentity)
    )
      return null;
    const beforeProps = before.properties;
    const afterProps = after.properties;
    let addOrUpdateProperties: { key: string; value: unknown }[] | undefined;
    let removeProperties: string[] | undefined;
    if (beforeProps !== afterProps) {
      let matchedBefore = 0;
      for (const [key, value] of afterProps) {
        const had = beforeProps.has(key);
        if (had) matchedBefore += 1;
        if (!had || !Object.is(beforeProps.get(key), value)) {
          (addOrUpdateProperties ??= []).push({ key, value });
        }
      }
      if (matchedBefore < beforeProps.size) {
        removeProperties = [];
        for (const key of beforeProps.keys()) {
          if (!afterProps.has(key)) removeProperties.push(key);
        }
      }
    }
    if (!geometryChanged && !addOrUpdateProperties && !removeProperties) continue;
    changes += 1;
    if (geometryChanged) movedGeometries += 1;
    if (outweighsSource()) return null;
    update.push({
      id: after.id,
      ...(geometryChanged ? { newGeometry: after.geometryIdentity as Geometry } : {}),
      addOrUpdateProperties: addOrUpdateProperties ?? [],
      removeProperties: removeProperties ?? [],
    });
  }

  const allPreviousRetained = retained.size === previousCollection.ordered.length;
  const allNextRetained = retained.size === nextCollection.ordered.length;
  const remove = allPreviousRetained
    ? undefined
    : previousCollection.ordered
        .filter((feature) => !retained.has(feature.id))
        .map((feature) => feature.id);
  const add = allNextRetained
    ? undefined
    : nextCollection.ordered
        .filter((feature) => !retained.has(feature.id))
        .map((feature) => feature.feature);

  return {
    ...(remove?.length ? { remove } : {}),
    ...(add?.length ? { add } : {}),
    update,
  };
}

let defaultAdmittedCache: GeoJsonProjectionCache | undefined;

/** Reuse admitted immutable GeoJSON, or reproject it after an explicit mutable-source refresh. */
export function projectAdmittedGeoJson(
  value: unknown,
  refresh = false,
  cache?: GeoJsonProjectionCache,
): CanonicalGeoJsonProjection {
  if (!isSafeNonArrayObject(value)) return projectGeoJson(value);
  const targetCache = cache ?? (defaultAdmittedCache ??= createGeoJsonProjectionCache());
  if (refresh) {
    // Re-project with fresh maps without wiping unrelated caches or sibling map instances.
    const freshComparable = new WeakMap<object, unknown>();
    const freshAliased = new WeakSet<object>();
    const projection = Object.freeze({
      ...projectGeoJson(value, freshComparable, freshAliased),
      refreshed: true,
    });
    targetCache.collections.set(value, projection);
    return projection;
  }
  let projection = targetCache.collections.get(value);
  if (!projection) {
    projection = projectGeoJson(value, targetCache.comparableValues, targetCache.aliasedSnapshots, targetCache);
    targetCache.collections.set(value, projection);
  }
  return projection;
}

/** {@link buildProjectedGeoJsonPropertyDiff} over two raw GeoJSON values, keeping `newGeometry`
 * in the result type.
 * @internal
 */
export function buildGeoJsonUpdateDiff(previous: unknown, next: unknown): GeoJsonUpdateDiff | null {
  const comparableValues = new WeakMap<object, unknown>();
  const aliasedSnapshots = new WeakSet<object>();
  return buildProjectedGeoJsonPropertyDiff(
    projectGeoJson(previous, comparableValues, aliasedSnapshots),
    projectGeoJson(next, comparableValues, aliasedSnapshots),
  );
}

/** Builds the automatic `updateData()` diff between two GeoJSON values, or `null` when the change
 * needs a whole-source `setData()`. A retained feature whose geometry moved also carries the
 * caller's next geometry as `newGeometry` on its `update` entry. */
export function buildGeoJsonPropertyDiff(
  previous: unknown,
  next: unknown,
): MapLibreGeoJsonDiff | null {
  return buildGeoJsonUpdateDiff(previous, next);
}
