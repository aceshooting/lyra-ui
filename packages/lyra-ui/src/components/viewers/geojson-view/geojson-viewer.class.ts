import { declaredDefaultConverter } from '../../../internal/converters.js';
import type { LyraViewerDiagnosticEventDetail } from '../viewer-diagnostics.js';
import { resolveViewerSourceError, viewerFailureMessage } from '../../../internal/viewer-failure-message.js';
import { trackScrollRegions } from '../../../internal/scroll-region.js';
import { ViewerSourceController, type ViewerSourceToken } from '../../../internal/viewer-source-controller.js';
import { guard } from 'lit/directives/guard.js';
import { keyed } from 'lit/directives/keyed.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { styleMap } from '../../../internal/style-map.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { registerForRoot } from '../../../internal/definition-registry.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { tag } from '../../../internal/prefix.js';
import { awaitLazyChildren, ensureLazyChildren } from '../../../internal/lazy-children.js';
import {
  TextViewerTarget,
  type LyraSearchChangeDetail,
  type LyraTextViewerTargetEventMap,
} from '../../../internal/text-viewer-target.js';
import {
  LyraResourceLimitError,
  LyraUserFacingError,
} from '../../../internal/resource-loader.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { normalizeLabel, resolveAccessibleName } from '../../../internal/accessible-name.js';
import { viewerSemanticLabel, viewerSemanticRole } from '../viewer-semantic-owner.js';
import { sanitizeCssLength } from '../../../internal/safe-css.js';
import { mapFailed, setMapCanvasReadyCallback } from '../../../internal/map-canvas-ready.js';
import { loadMaplibre } from '../../../internal/maplibre-loader.js';
import type {
  LyraMapEventMap,
  LyraMapGeoJsonDataLayer,
  LyraMap,
  LyraMapStyleSpecification,
} from '../../media/map/map.class.js';
import { containShadowChildEvents } from '../../../internal/child-event-containment.js';
import { styles } from './geojson-view.styles.js';
import { ViewerAnnouncementController } from '../viewer-announcements.js';
import type {
  AnchorResultDetail,
  TextSelectDetail,
} from '../../../internal/document-anchors.js';
import { isSafeNonArrayObject } from '../../../internal/object-guards.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_anchorJumped, LYRA_DEFAULT_anchorJumpedToPage, LYRA_DEFAULT_anchorNotFound, LYRA_DEFAULT_documentPreviewEmpty, LYRA_DEFAULT_scrollerLabel } from '../../../internal/default-strings/shared.generated.js';
import { LYRA_DEFAULT_documentPreviewFailedToLoad, LYRA_DEFAULT_documentPreviewResourceTooLarge, LYRA_DEFAULT_documentPreviewTypeDocument, LYRA_DEFAULT_documentPreviewUrlNotAllowed, LYRA_DEFAULT_geojsonViewFeatureCount, LYRA_DEFAULT_geojsonViewInvalid, LYRA_DEFAULT_geojsonViewLabel, LYRA_DEFAULT_geojsonViewMissingMapLibrary, LYRA_DEFAULT_loadingDocument } from '../../../internal/default-strings/viewers.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

/** Every event the internal `<lr-map>` raises. The record type makes a newly added map event a
 *  type error here until it is listed, so none can escape as if it were this viewer's own. */
const MAP_CHILD_EVENTS: Readonly<Record<keyof LyraMapEventMap, 1>> = {
  'lr-map-anchor-close': 1, 'lr-map-anchor-close-request': 1, 'lr-map-anchor-disconnect': 1, 'lr-map-attribution-toggle': 1,
  'lr-map-camera-interrupt': 1, 'lr-map-click': 1, 'lr-map-contextmenu': 1, 'lr-map-coordinate-copy': 1, 'lr-map-draw-cancel': 1,
  'lr-map-draw-change': 1, 'lr-map-draw-complete': 1, 'lr-map-draw-start': 1,
  'lr-map-draw-vertex-end': 1, 'lr-map-export-error': 1, 'lr-map-feature-enter': 1,
  'lr-map-feature-leave': 1, 'lr-map-geolocate': 1, 'lr-map-geolocate-error': 1,
  'lr-map-geolocate-out-of-bounds': 1, 'lr-map-idle': 1, 'lr-map-layer-change': 1, 'lr-map-legend-panel-toggle-request': 1,
  'lr-map-legend-toggle-request': 1, 'lr-map-load': 1, 'lr-map-marker-activate': 1, 'lr-map-move': 1,
  'lr-map-pick': 1, 'lr-map-pick-cancel': 1, 'lr-map-pick-cancel-request': 1,
  'lr-map-playback-ended': 1, 'lr-map-playback-progress': 1, 'lr-map-pointer-leave': 1, 'lr-map-pointer-move': 1,
  'lr-map-projection-change': 1,
  'lr-map-projection-change-request': 1, 'lr-map-scene-activate': 1, 'lr-map-scene-state': 1,
  'lr-map-style-load': 1, 'lr-map-terrain-change': 1, 'lr-map-terrain-change-request': 1,
  'lr-map-view-change': 1,
};

/** The three structural container tags accepted by the GeoJSON bridge. */
export type GeoJsonTypeTag =
  | 'Feature'
  | 'FeatureCollection'
  | 'GeometryCollection';

type GeoJsonLike = Record<string, unknown> & { type: string };
type GeometryType =
  | 'Point'
  | 'LineString'
  | 'Polygon'
  | 'MultiPoint'
  | 'MultiLineString'
  | 'MultiPolygon'
  | 'GeometryCollection';
type GeoTask =
  | {
      kind: 'geo';
      value: unknown;
      depth: number;
      mode: 'any' | 'feature' | 'geometry';
    }
  | {
      kind:
        | 'position'
        | 'positions'
        | 'line'
        | 'ring'
        | 'polygon'
        | 'multi-line'
        | 'multi-polygon';
      value: unknown;
      depth: number;
    };
type CoordinateTaskKind = Exclude<GeoTask['kind'], 'geo'>;
interface GeoBounds {
  minLng: number;
  maxLng: number;
  minShiftedLng: number;
  maxShiftedLng: number;
  minLat: number;
  maxLat: number;
}
interface GeoJsonAnalysis {
  value: GeoJsonLike;
  metadata: string;
  featureCount: number;
  bounds: GeoBounds | null;
}

const GEOMETRY_TYPES = new Set<GeometryType>([
  'Point',
  'LineString',
  'Polygon',
  'MultiPoint',
  'MultiLineString',
  'MultiPolygon',
  'GeometryCollection',
]);
const MAX_GEOJSON_POSITIONS = 10_000;
const MAX_GEOJSON_NODES = 50_000;
const MAX_GEOJSON_DEPTH = 64;
const MAX_GEOJSON_TEXT_UNITS = 2 * 1024 * 1024;
const MAX_GEOJSON_SERIALIZED_UNITS = 4 * 1024 * 1024;
/** Network-silent base; the validated GeoJSON is added through `dataLayers`, so no tile source is
 *  required and a bare viewer never inherits a third-party map provider. */
const GEOJSON_BASE_MAP_STYLE: LyraMapStyleSpecification = {
  version: 8,
  sources: {},
  layers: [],
};

/** Budgets every value and object key in the parsed JSON graph before geometry validation,
 *  pretty serialization, json-viewer handoff, or MapLibre handoff. Geometry has stricter rules
 *  below; this first pass also covers Feature properties, foreign members, and arrays unrelated
 *  to coordinates. */
function assertGeoJsonSerializedSize(root: unknown): void {
  let units = 0;
  const stringUnits = (text: string): number => {
    let length = 2;
    for (let index = 0; index < text.length; index++) {
      const code = text.charCodeAt(index);
      if (code >= 0xd800 && code <= 0xdbff && text.charCodeAt(index + 1) >= 0xdc00 && text.charCodeAt(index + 1) <= 0xdfff) {
        length += 2; index++;
      } else length += code >= 0xd800 && code <= 0xdfff ? 6
        : code < 32 ? ([8, 9, 10, 12, 13].includes(code) ? 2 : 6)
        : code === 34 || code === 92 ? 2 : 1;
    }
    return length;
  };
  const tasks = [{ value: root, depth: 0 }];
  while (tasks.length) {
    const { value, depth } = tasks.pop()!;
    if (value === null) units += 4;
    else if (typeof value === 'string') units += stringUnits(value);
    else if (typeof value !== 'object') units += String(value).length;
    else {
      const isArray = Array.isArray(value);
      const keys = isArray ? null : Object.keys(value);
      const count = keys ? keys.length : (value as unknown[]).length;
      units += 2;
      if (count) units += count * (2 * (depth + 1) + 2) + 2 * depth;
      for (let index = 0; index < count; index++) {
        if (keys) {
          const key = keys[index]!;
          units += stringUnits(key) + 2;
          tasks.push({ value: (value as Record<string, unknown>)[key], depth: depth + 1 });
        } else tasks.push({ value: (value as unknown[])[index], depth: depth + 1 });
      }
    }
    if (units > MAX_GEOJSON_SERIALIZED_UNITS) throw new LyraResourceLimitError('The serialized GeoJSON is too large.');
  }
}

type GraphParent = Record<string, unknown> | unknown[];

/** Writes one cloned member the way `JSON.parse` would, so a `__proto__` key stays an own data
 *  property instead of replacing the clone's prototype. */
function defineClonedMember(parent: GraphParent, key: string | number, value: unknown): void {
  if (key === '__proto__') {
    Object.defineProperty(parent, key, { value, enumerable: true, writable: true, configurable: true });
  } else (parent as Record<string | number, unknown>)[key] = value;
}

/** Brand checks that succeed only on a built-in carrying internal slots. Each reads the slot
 *  directly, so neither a prototype swap nor `Symbol.toStringTag` can disguise or fake one. */
const SLOT_BRAND_CHECKS: ReadonlyArray<(value: object) => unknown> = [
  (value) => Date.prototype.getTime.call(value),
  (value) => Reflect.apply(Object.getOwnPropertyDescriptor(Map.prototype, 'size')!.get!, value, []),
  (value) => Reflect.apply(Object.getOwnPropertyDescriptor(Set.prototype, 'size')!.get!, value, []),
  (value) => WeakMap.prototype.has.call(value as WeakMap<object, unknown>, value),
  (value) => WeakSet.prototype.has.call(value as WeakSet<object>, value),
  (value) => Reflect.apply(Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'byteLength')!.get!, value, []),
  (value) => Reflect.apply(Object.getOwnPropertyDescriptor(RegExp.prototype, 'source')!.get!, value, []),
  (value) => Boolean.prototype.valueOf.call(value),
  (value) => Number.prototype.valueOf.call(value),
  (value) => String.prototype.valueOf.call(value),
];

/** Whether `value` is a typed array, `DataView` or another slot-backed built-in object. */
function isSlotBackedBuiltin(value: object): boolean {
  if (ArrayBuffer.isView(value)) return true;
  for (const check of SLOT_BRAND_CHECKS) {
    try {
      check(value);
      return true;
    } catch {
      // Not this brand.
    }
  }
  return false;
}

/** Walks the graph under the node/depth/text ceilings, rejecting cycles, shared objects and
 *  non-JSON values (including slot-backed built-ins such as `Date` or `Map`). With `copy`, the same single read of every own enumerable member also builds
 *  a plain private clone (an own getter is rejected without being invoked, and an inherited
 *  `toJSON()` never runs), returned as
 *  the admitted value; without it the walk only validates and returns `root`. */
function admitGeoJsonGraph(root: unknown, copy = false): unknown {
  const tasks: Array<{ value: unknown; depth: number; parent: GraphParent | null; key: string | number }> = [
    { value: root, depth: 0, parent: null, key: 0 },
  ];
  let result: unknown = root;
  const place = (task: { parent: GraphParent | null; key: string | number }, value: unknown): void => {
    if (!copy) return;
    if (task.parent === null) result = value;
    else defineClonedMember(task.parent, task.key, value);
  };
  const seen = new WeakSet<object>();
  let graphUnits = 0;
  let textUnits = 0;
  /** Every container clone, frozen once the walk completes so the published snapshot is immutable. */
  const frozen: object[] = [];

  const accountGraphUnit = (): void => {
    graphUnits++;
    if (graphUnits + tasks.length > MAX_GEOJSON_NODES) {
      throw new LyraResourceLimitError(
        'The GeoJSON contains too many nested values.'
      );
    }
  };
  const accountText = (value: string): void => {
    textUnits += value.length;
    if (textUnits > MAX_GEOJSON_TEXT_UNITS) {
      throw new LyraResourceLimitError('The GeoJSON contains too much text.');
    }
  };

  while (tasks.length > 0) {
    const task = tasks.pop()!;
    if (task.depth > MAX_GEOJSON_DEPTH) {
      throw new LyraResourceLimitError('The GeoJSON nesting is too deep.');
    }
    accountGraphUnit();
    const value = task.value;
    if (typeof value === 'string') {
      accountText(value);
      place(task, value);
      continue;
    }
    if (value === null || typeof value === 'boolean') {
      place(task, value);
      continue;
    }
    if (typeof value === 'number') {
      if (!Number.isFinite(value)) throw new Error('invalid JSON number');
      place(task, value);
      continue;
    }
    if (typeof value !== 'object') throw new Error('invalid JSON value');
    if (seen.has(value)) throw new Error('cyclic JSON graph');
    seen.add(value);

    if (Array.isArray(value)) {
      const length = value.length;
      if (graphUnits + tasks.length + length > MAX_GEOJSON_NODES) {
        throw new LyraResourceLimitError(
          'The GeoJSON contains too many nested values.'
        );
      }
      const clone: unknown[] | null = copy ? new Array<unknown>(length) : null;
      if (clone) frozen.push(clone);
      place(task, clone);
      for (let index = length - 1; index >= 0; index--) {
        const descriptor = Object.getOwnPropertyDescriptor(value, index);
        if (!descriptor || !('value' in descriptor)) throw new TypeError('invalid JSON value');
        tasks.push({ value: descriptor.value, depth: task.depth + 1, parent: clone, key: index });
      }
      continue;
    }

    // JSON has no Date, Map, Set, typed-array or similar built-in values: their contents live in
    // internal slots, so copying own members would silently render `{}` in their place.
    if (isSlotBackedBuiltin(value)) throw new TypeError('invalid JSON value');
    const clone: Record<string, unknown> | null = copy ? {} : null;
    if (clone) frozen.push(clone);
    place(task, clone);
    for (const key of Object.keys(value)) {
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (!descriptor || !('value' in descriptor)) throw new TypeError('invalid JSON value');
      accountGraphUnit(); // object keys consume the same structural work budget as values
      accountText(key);
      tasks.push({
        value: descriptor.value,
        depth: task.depth + 1,
        parent: clone,
        key,
      });
    }
  }
  for (const container of frozen) Object.freeze(container);
  return result;
}

/**
 * Validates the complete GeoJSON structure and derives bounds in one bounded iterative pass. It
 * never recursively descends or retains a second coordinate array, so adversarial nesting and
 * large coordinate sets have explicit depth/node/position ceilings before map rendering. Every node
 * visited here is a distinct value of the graph that `admitGeoJsonGraph` has already
 * admitted under `MAX_GEOJSON_NODES` (keys and scalar members included), so the walk needs no
 * second node count.
 */
function analyzeGeoJson(value: unknown, admitted = false): GeoJsonAnalysis {
  if (!admitted) admitGeoJsonGraph(value);
  if (!isSafeNonArrayObject(value)) throw new Error('not a GeoJSON object');
  const root = value as GeoJsonLike;
  const tasks: GeoTask[] = [{ kind: 'geo', value, depth: 0, mode: 'any' }];
  let positionCount = 0;
  let bounds: GeoBounds | null = null;

  const pushTask = (task: GeoTask): void => {
    if (task.depth > MAX_GEOJSON_DEPTH)
      throw new LyraResourceLimitError('The GeoJSON nesting is too deep.');
    tasks.push(task);
  };
  const pushArray = (
    items: unknown[],
    kind: CoordinateTaskKind,
    depth: number
  ): void => {
    for (let index = items.length - 1; index >= 0; index--) {
      pushTask({ kind, value: items[index], depth });
    }
  };
  const requireArray = (candidate: unknown, minimum = 0): unknown[] => {
    if (!Array.isArray(candidate) || candidate.length < minimum)
      throw new Error('invalid GeoJSON coordinates');
    return candidate;
  };

  while (tasks.length > 0) {
    const task = tasks.pop()!;
    if (task.depth > MAX_GEOJSON_DEPTH)
      throw new LyraResourceLimitError('The GeoJSON nesting is too deep.');

    if (task.kind === 'position') {
      const position = requireArray(task.value, 2);
      if (
        !position.every(
          (coordinate) =>
            typeof coordinate === 'number' && Number.isFinite(coordinate)
        )
      ) {
        throw new Error('invalid GeoJSON position');
      }
      const [lng, lat] = position as number[];
      if (lng! < -180 || lng! > 180 || lat! < -90 || lat! > 90)
        throw new Error('invalid GeoJSON position');
      positionCount++;
      if (positionCount > MAX_GEOJSON_POSITIONS) {
        throw new LyraResourceLimitError(
          'The GeoJSON contains too many positions.'
        );
      }
      const shiftedLng = lng! < 0 ? lng! + 360 : lng!;
      if (!bounds) {
        bounds = {
          minLng: lng!,
          maxLng: lng!,
          minShiftedLng: shiftedLng,
          maxShiftedLng: shiftedLng,
          minLat: lat!,
          maxLat: lat!,
        };
      } else {
        bounds.minLng = Math.min(bounds.minLng, lng!);
        bounds.maxLng = Math.max(bounds.maxLng, lng!);
        bounds.minShiftedLng = Math.min(bounds.minShiftedLng, shiftedLng);
        bounds.maxShiftedLng = Math.max(bounds.maxShiftedLng, shiftedLng);
        bounds.minLat = Math.min(bounds.minLat, lat!);
        bounds.maxLat = Math.max(bounds.maxLat, lat!);
      }
      continue;
    }

    if (
      task.kind === 'positions' ||
      task.kind === 'line' ||
      task.kind === 'ring'
    ) {
      const minimum = task.kind === 'ring' ? 4 : task.kind === 'line' ? 2 : 0;
      const positions = requireArray(task.value, minimum);
      if (task.kind === 'ring') {
        const first = positions[0];
        const last = positions[positions.length - 1];
        if (
          !Array.isArray(first) ||
          !Array.isArray(last) ||
          first.length !== last.length ||
          first.some((item, index) => item !== last[index])
        ) {
          throw new Error('GeoJSON polygon rings must be closed');
        }
      }
      pushArray(positions, 'position', task.depth + 1);
      continue;
    }

    if (task.kind === 'polygon' || task.kind === 'multi-line') {
      const parts = requireArray(task.value);
      pushArray(
        parts,
        task.kind === 'polygon' ? 'ring' : 'line',
        task.depth + 1
      );
      continue;
    }

    if (task.kind === 'multi-polygon') {
      pushArray(requireArray(task.value), 'polygon', task.depth + 1);
      continue;
    }

    if (task.kind !== 'geo')
      throw new Error('invalid GeoJSON coordinate structure');
    if (!isSafeNonArrayObject(task.value) || typeof task.value['type'] !== 'string')
      throw new Error('invalid GeoJSON member');
    const member = task.value as GeoJsonLike;
    const type = member['type'];
    if (task.mode === 'feature' && type !== 'Feature')
      throw new Error('FeatureCollection contains a non-Feature');
    if (task.mode === 'geometry' && !GEOMETRY_TYPES.has(type as GeometryType))
      throw new Error('invalid GeoJSON geometry');

    if (type === 'Feature') {
      if (
        task.mode === 'geometry' ||
        !Object.hasOwn(member, 'geometry') ||
        !Object.hasOwn(member, 'properties')
      ) {
        throw new Error('invalid GeoJSON Feature');
      }
      if (member['properties'] !== null && !isSafeNonArrayObject(member['properties']))
        throw new Error('invalid GeoJSON Feature properties');
      if (member['geometry'] !== null) {
        pushTask({
          kind: 'geo',
          value: member['geometry'],
          depth: task.depth + 1,
          mode: 'geometry',
        });
      }
      continue;
    }
    if (type === 'FeatureCollection') {
      if (task.mode !== 'any' || !Array.isArray(member['features']))
        throw new Error('invalid GeoJSON FeatureCollection');
      for (let index = member['features'].length - 1; index >= 0; index--) {
        pushTask({
          kind: 'geo',
          value: member['features'][index],
          depth: task.depth + 1,
          mode: 'feature',
        });
      }
      continue;
    }
    if (!GEOMETRY_TYPES.has(type as GeometryType))
      throw new Error('invalid GeoJSON type');
    if (type === 'GeometryCollection') {
      if (!Array.isArray(member['geometries']))
        throw new Error('invalid GeoJSON GeometryCollection');
      for (let index = member['geometries'].length - 1; index >= 0; index--) {
        pushTask({
          kind: 'geo',
          value: member['geometries'][index],
          depth: task.depth + 1,
          mode: 'geometry',
        });
      }
      continue;
    }
    if (!Object.hasOwn(member, 'coordinates'))
      throw new Error('GeoJSON geometry has no coordinates');
    const coordinateKind: Record<
      Exclude<GeometryType, 'GeometryCollection'>,
      CoordinateTaskKind
    > = {
      Point: 'position',
      LineString: 'line',
      Polygon: 'polygon',
      MultiPoint: 'positions',
      MultiLineString: 'multi-line',
      MultiPolygon: 'multi-polygon',
    };
    pushTask({
      kind: coordinateKind[type as Exclude<GeometryType, 'GeometryCollection'>],
      value: member['coordinates'],
      depth: task.depth + 1,
    });
  }

  const count =
    root['type'] === 'FeatureCollection' && Array.isArray(root['features'])
      ? root['features'].length
      : 1;
  assertGeoJsonSerializedSize(root);
  const metadata = JSON.stringify(root, null, 2);
  if (metadata.length > MAX_GEOJSON_SERIALIZED_UNITS) {
    throw new LyraResourceLimitError('The serialized GeoJSON is too large.');
  }
  return { value: root, metadata, featureCount: count, bounds };
}

const FIT_PADDING = 24;
const MAX_FIT_ZOOM = 18;

/** True when the shifted (0..360) longitude span is narrower than the standard one. The epsilon
 *  keeps float noise on a box that does not cross from reading as a crossing one. */
function crossesAntimeridian(bounds: GeoBounds): boolean {
  return (
    bounds.maxShiftedLng - bounds.minShiftedLng <
    bounds.maxLng - bounds.minLng - 1e-9
  );
}

const WORLD_VIEW: { center: [number, number]; zoom: number } = { center: [0, 0], zoom: 1 };

/** Placeholder camera shown until the map exists: a Web-Mercator-fit approximation with padding
 *  (latitude span weighted ~2x). Once the map is constructed, `LyraMap.fitBounds()` replaces it
 *  with an exact, size-aware fit. */
function fitBboxToView(bounds: GeoBounds): {
  center: [number, number];
  zoom: number;
} {
  const crosses = crossesAntimeridian(bounds);
  let centerLng = crosses
    ? (bounds.minShiftedLng + bounds.maxShiftedLng) / 2
    : (bounds.minLng + bounds.maxLng) / 2;
  if (centerLng > 180) centerLng -= 360;
  const center: [number, number] = [
    centerLng,
    (bounds.minLat + bounds.maxLat) / 2,
  ];
  const lngSpan = Math.max(
    crosses
      ? bounds.maxShiftedLng - bounds.minShiftedLng
      : bounds.maxLng - bounds.minLng,
    0.0001
  );
  const latSpan = Math.max(bounds.maxLat - bounds.minLat, 0.0001);
  const span = Math.max(lngSpan, latSpan * 2) * 1.4; // 40% padding so the shape doesn't touch the edges
  const zoom = Math.max(0, Math.min(MAX_FIT_ZOOM, Math.floor(Math.log2(360 / span))));
  return { center, zoom };
}

type GeoJsonDataSnapshot =
  | { kind: 'ok'; value: unknown }
  | { kind: 'error'; error: unknown };

interface GeoJsonLoadedState {
  kind: 'loaded';
  value: GeoJsonLike;
  metadata: string;
  featureCount: number;
  center: [number, number];
  zoom: number;
  peerAvailable: boolean;
  dataLayers: readonly LyraMapGeoJsonDataLayer[];
  /** Data bounds, kept to frame a map that was rebuilt after a genuine reconnect. */
  bounds?: GeoBounds | null;
}

type GeoJsonViewerState = { kind: 'idle' } | { kind: 'loading' } | GeoJsonLoadedState | { kind: 'error'; message: () => string };

export interface LyraGeoJsonViewerEventMap
  extends LyraTextViewerTargetEventMap {
  'lr-load': CustomEvent<null>;
  'lr-viewer-diagnostic': CustomEvent<LyraViewerDiagnosticEventDetail>;
  'lr-render-error': CustomEvent<{ error: unknown }>;
  'lr-search-change': CustomEvent<LyraSearchChangeDetail>;
  'lr-anchor-result': CustomEvent<AnchorResultDetail>;
  'lr-text-select': CustomEvent<TextSelectDetail>;
}

class LyraGeoJsonViewerBase extends LyraElement<LyraGeoJsonViewerEventMap> {}

/**
 * `<lr-geojson-viewer>` — document-registry bridge rendering a fetched GeoJSON file, or
 * already-parsed host `data` under the same validation and ceilings, through `<lr-map>`'s
 * `dataLayers`.
 * The inherited fragment path performs an exact DOM `id` lookup, but the generated metadata,
 * status, and map output define no fragment ids; such a jump reports `found: false`. Use a
 * text-quote anchor for the serialized metadata. Responses are limited to 4 MiB before JSON
 * parsing; pretty metadata is limited to 4,194,304 UTF-16 units before serialization. Loaded
 * documents are retained across disconnect/reconnect while src is unchanged. Every `lr-map-*`
 * event the internal map raises stays inside the viewer.
 *
 * @customElement lr-geojson-viewer
 * @event lr-load - Fired after rendering a successfully parsed document. Bubbles and is composed with a `null` detail.
 * @event lr-viewer-diagnostic - Reports a recoverable maplibre-gl failure while the fallback remains visible.
 * @event lr-render-error - Fetch, parse, or shape-validation failure. A missing map library is
 *   recoverable and reported only through `lr-viewer-diagnostic`.
 *   `detail: { error }`. A missing optional MapLibre peer leaves the serialized metadata fallback
 *   visible while reporting the degraded map capability.
 * @event {CustomEvent<LyraSearchChangeDetail>} lr-search-change - Fired whenever searchable
 *   metadata state changes. `matchCountExact=false` makes the retained count a lower bound.
 *   Bubbling, composed, and non-cancelable.
 * @event {CustomEvent<AnchorResultDetail>} lr-anchor-result - Fired after an `anchor` assignment or
 *   `scrollToAnchor()` call is applied. `detail: { found: boolean }`. Bubbling, composed, and
 *   non-cancelable.
 * @event {CustomEvent<TextSelectDetail>} lr-text-select - Fired after a selection ends inside the
 *   searchable metadata. `detail: { text: string; anchor: LyraAnchor | null; rects: DOMRect[] }`.
 *   Bubbling, composed, and non-cancelable.
 * @csspart base - The root container with explicit `aria-busy`. It owns the named region in
 *   non-map states, the missing-peer fallback, and while a lazy map initializes; the loaded map
 *   canvas then owns that landmark.
 * @csspart status - The ordinary feature-count line; a successful transition announces through
 *   the shared document-level polite region.
 * @csspart metadata - Searchable, selectable serialized GeoJSON metadata; scrolls inline rather
 *   than widening a narrow allocation.
 * @csspart missing-library - The missing-maplibre-gl callout shown alongside the json-viewer fallback.
 * @csspart error - Visible ordinary error text; transitions announce through the shared
 *   document-level assertive region.
 * @csspart spinner - The decorative loading placeholder and its ordinary visually-hidden label;
 *   transitions announce through the shared document-level polite region.
 * @cssprop [--lr-geojson-viewer-max-height=none] - Maximum block size of `[part="base"]`, covering
 *   the loaded map, the serialized metadata, and the missing-peer fallback alike. Also settable via
 *   the `maxHeight` property.
 * @status stable
 * @since 9.0.0
 */
export class LyraGeoJsonViewer extends TextViewerTarget(LyraGeoJsonViewerBase) {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    anchorJumped: LYRA_DEFAULT_anchorJumped,
    anchorJumpedToPage: LYRA_DEFAULT_anchorJumpedToPage,
    anchorNotFound: LYRA_DEFAULT_anchorNotFound,
    documentPreviewEmpty: LYRA_DEFAULT_documentPreviewEmpty,
    documentPreviewFailedToLoad: LYRA_DEFAULT_documentPreviewFailedToLoad,
    documentPreviewResourceTooLarge: LYRA_DEFAULT_documentPreviewResourceTooLarge,
    documentPreviewTypeDocument: LYRA_DEFAULT_documentPreviewTypeDocument,
    documentPreviewUrlNotAllowed: LYRA_DEFAULT_documentPreviewUrlNotAllowed,
    geojsonViewFeatureCount: LYRA_DEFAULT_geojsonViewFeatureCount,
    geojsonViewInvalid: LYRA_DEFAULT_geojsonViewInvalid,
    geojsonViewLabel: LYRA_DEFAULT_geojsonViewLabel,
    geojsonViewMissingMapLibrary: LYRA_DEFAULT_geojsonViewMissingMapLibrary,
    loadingDocument: LYRA_DEFAULT_loadingDocument,
    scrollerLabel: LYRA_DEFAULT_scrollerLabel,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles, srOnly];
  private readonly hostDescription = new HostDescriptionController(
    this, () => this.mapReady
      ? this.mapCanvas
      : this.renderRoot.querySelector<HTMLElement>('[part="base"][role="region"]'),
  );

  /** URL of the GeoJSON document to fetch and render; empty shows the idle state. Ignored while
   *  `data` is set. */
  @property({ converter: declaredDefaultConverter('') }) src = '';
  private _data: unknown = null;
  private dataSnapshot: GeoJsonDataSnapshot | null = null;
  private dataSource?: WeakRef<object>;

  /**
   * Already-parsed GeoJSON (a `FeatureCollection`, `Feature` or bare geometry) to render instead of
   * fetching `src`. When set to anything but `null`/`undefined` it takes precedence over `src`,
   * which is not fetched; `null` restores `src`. The value must be JSON-compatible plain data (no
   * `undefined`, functions, accessors, non-finite numbers, object reused at two places in the
   * graph, or slot-backed built-in such as a `Date`, `Map`, `Set` or typed array) and is
   * admitted under the same shape validation and feature, position, nesting, text and
   * serialized-size ceilings as a fetched document, rendering the localized invalid or too-large
   * message on failure. Assignment synchronously snapshots each own data member into a private,
   * deeply frozen copy (the value this getter returns) and never calls getters or `toJSON()`: later
   * mutation of the host object never reaches the view, so reassign a new object to change it.
   */
  @property({ attribute: false, noAccessor: true, hasChanged: () => true })
  get data(): unknown {
    return this._data;
  }
  set data(value: unknown) {
    const normalized = value ?? null;
    if (normalized === null) {
      if (this._data === null && this.dataSnapshot === null) return;
      // Clearing host data supersedes its in-flight admission at once, like a new assignment does.
      this.transport?.cancel();
      const previous = this._data;
      this._data = null;
      this.dataSnapshot = null;
      this.dataSource = undefined;
      this.requestUpdate('data', previous);
      return;
    }
    const referenceable = typeof normalized === 'object';
    if (normalized === this._data || (referenceable && this.dataSource?.deref() === normalized)) return;
    const previous = this._data;
    this.transport?.cancel();
    try {
      const snapshot = admitGeoJsonGraph(normalized, true);
      this._data = snapshot;
      this.dataSnapshot = { kind: 'ok', value: snapshot };
    } catch (error) {
      this._data = null;
      this.dataSnapshot = { kind: 'error', error };
    }
    this.dataSource = referenceable ? new WeakRef(normalized) : undefined;
    this.requestUpdate('data', previous);
  }
  /** Accessible-name fallback for the current region owner: the root in non-map states, or the
   * loaded map canvas when the optional peer is available. */
  @property({ converter: declaredDefaultConverter('') }) name = '';
  /** A CSS `max-height` capping `[part="base"]`; invalid values are ignored. */
  @property({ attribute: 'max-height', converter: declaredDefaultConverter('') }) maxHeight = '';
  @state() private loadState: GeoJsonViewerState = { kind: 'idle' };
  @state() private mapReady = false;
  private mapCanvas: HTMLCanvasElement | null = null;
  private pendingFitBounds: GeoBounds | null = null;
  private readonly transport = new ViewerSourceController(this, {
    load: (response, token) => this.readDocument(response, token),
    isSuperseded: () => this.sourceChanged,
    onError: error => {
      const { failure, message } = resolveViewerSourceError(error, this.localize.bind(this), () => this.localize('geojsonViewInvalid'));
      this.loadState = { kind: 'error', message };
      this.emit('lr-render-error', { error: failure });
    },
  });
  private lastLoadSrc = '';
  /** The host data behind the latest load; null when it came from `src`. */
  private lastLoadData: GeoJsonDataSnapshot | null = null;
  /** Whether another document was assigned after the latest load. `src` is ignored while `data` is set. */
  private get sourceChanged(): boolean {
    return this.dataSnapshot !== this.lastLoadData || (this.dataSnapshot === null && this.src !== this.lastLoadSrc);
  }
  private registeredMap: LyraMap | null = null;
  /** Raised by each load that may not reuse the map, also when no other state is drawn in between. */
  private mapKey = 0;
  private readonly announcements = new ViewerAnnouncementController(this);

  /** @internal test-only hook forcing the missing-peer fallback path without needing to actually
   *  uninstall `maplibre-gl` in this test environment. */
  forceMissingMaplibreForTesting = false;

  /** Only loaded content is searchable and quotable, never the empty-note, spinner or error text. */
  protected override textContentRoot(): Element | null {
    return this.loadState.kind === 'loaded' && !this.sourceChanged ? this.renderRoot.querySelector('[part="base"]') : null;
  }

  private stopChildEvent(event: Event): void {
    event.stopPropagation();
  }

  protected override createRenderRoot(): HTMLElement | DocumentFragment {
    const root = super.createRenderRoot();
    containShadowChildEvents(root, Object.keys(MAP_CHILD_EVENTS));
    return root;
  }

  private onMapCanvasReady(map: LyraMap, canvas: HTMLCanvasElement): void {
    if (
      !this.isConnected ||
      map !== this.registeredMap ||
      this.shadowRoot?.querySelector(tag('map')) !== map ||
      this.loadState.kind !== 'loaded' ||
      !this.loadState.peerAvailable ||
      this.sourceChanged // this canvas shows the old document
    )
      return;
    this.mapReady = true;
    this.mapCanvas = canvas;
    // The callback runs in the same stack that constructs MapLibre's already-semantic canvas.
    // Remove the outer landmark synchronously so no observer can see two named regions before Lit's
    // state-driven render commits the same ownership change.
    const base = this.shadowRoot?.querySelector('[part="base"]');
    base?.removeAttribute('role');
    base?.removeAttribute('aria-label');
    this.hostDescription.refresh();
  }

  private syncMapCanvasReadyCallback(): void {
    const next = this.shadowRoot?.querySelector(tag('map')) as LyraMap | null;
    if (next === this.registeredMap) return;
    if (this.registeredMap) setMapCanvasReadyCallback(this.registeredMap, null);
    this.registeredMap = next;
    if (next) {
      setMapCanvasReadyCallback(next, (canvas) =>
        this.onMapCanvasReady(next, canvas)
      );
      this.takeLiveCanvas(next);
    }
  }

  /** A same-task move or new data keeps the map's live canvas without constructing it again, so hand
   *  the landmark to that canvas (after this update) instead of waiting for a construction that
   *  never comes. */
  private takeLiveCanvas(map: LyraMap): void {
    const canvas = (map.map as { getCanvas?: () => HTMLCanvasElement | undefined } | undefined)?.getCanvas?.();
    if (canvas) this.scheduleAfterUpdate(() => this.onMapCanvasReady(map, canvas), 'map-canvas');
  }

  private scrollRegionsTracked = false;

  override connectedCallback(): void {
    super.connectedCallback();
    // Registered on first connection; the controller follows later disconnects, reconnects and
    // adoptions itself. The base only gains a tab stop when it overflows: its role and name stay
    // Lit-owned (the viewer region outside map ownership), so the helper never adds or strips them.
    if (!this.scrollRegionsTracked) {
      this.scrollRegionsTracked = true;
      trackScrollRegions(this, () => {
        const base = this.renderRoot.querySelector<HTMLElement>('[part="base"]');
        const metadata = this.renderRoot.querySelector<HTMLElement>('[part="metadata"]');
        return [
          base ? { el: base, role: false } : null,
          metadata ? { el: metadata, name: this.localize('scrollerLabel') } : null,
        ];
      });
    }
    this.announcements.connect();
    // A loaded document survives reconnection; its map is framed again once it is rebuilt.
    if (this.hasUpdated && this.loadState.kind === 'loaded' && this.loadState.peerAvailable) this.reframeAfterReconnect = true;
    if (this.hasUpdated && (this.dataSnapshot !== null || (this.src.trim() && this.src === this.lastLoadSrc)) && this.loadState.kind !== 'loaded') {
      this.scheduleAfterUpdate(() => {
        void this.load();
      });
    }
  }

  override disconnectedCallback(): void {
    this.transport.cancel();
    this.pendingFitBounds = null;
    this.fitGeneration++;
    if (this.registeredMap) setMapCanvasReadyCallback(this.registeredMap, null);
    this.registeredMap = null;
    if (this.loadState.kind !== 'loaded') this.loadState = { kind: 'idle' };
    this.mapReady = false;
    this.mapCanvas = null;
    this.announcements.disconnect();
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.hostDescription.adopted();
    this.announcements.adopted();
  }

  protected override anchorSource(): unknown { return this.dataSnapshot ?? this.src; }

  protected override getUpdateComplete(): Promise<boolean> {
    const base = super.getUpdateComplete();
    return this.loadState.kind === 'loading' ? awaitLazyChildren(this, base) : base;
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this.loadState.kind === 'loading') ensureLazyChildren(this, 'geojson-viewer');
    if (this.loadState.kind === 'loaded') {
      const peerAvailable = this.loadState.peerAvailable;
      this.announcements.transition(
        'load',
        peerAvailable ? 'loaded' : 'error',
        peerAvailable
          ? this.featureCountStatus(this.loadState.featureCount)
          : this.localize('geojsonViewMissingMapLibrary'),
        peerAvailable ? 'polite' : 'assertive'
      );
    } else {
      this.announcements.transition(
        'load',
        this.loadState.kind,
        this.loadState.kind === 'error'
          ? this.loadState.message()
          : this.localize('loadingDocument')
      );
    }
    this.syncMapCanvasReadyCallback();
    if (this.reframeAfterReconnect) {
      this.reframeAfterReconnect = false;
      const map = this.registeredMap;
      // A same-task move keeps the live engine and the reader's camera; only a rebuilt map reframes.
      const live = (map?.map as { getCanvas?: () => HTMLCanvasElement | undefined } | undefined)?.getCanvas?.();
      if (map && !live && this.loadState.kind === 'loaded' && this.loadState.bounds) this.pendingFitBounds = this.loadState.bounds;
    }
    this.fitLoadedData();
    // While data is set, src is ignored: a src-only write keeps the rendered data and its map.
    if (changed.has('data') || (changed.has('src') && this.dataSnapshot === null))
      this.scheduleAfterUpdate(() => {
        void this.load();
      });
    else if (changed.has('src')) this.lastLoadSrc = this.src;
    if (this.isConnected && changed.has('loadState') && this.loadState.kind === 'loaded') this.emit('lr-load', null);
  }

  private fitGeneration = 0;
  private reframeAfterReconnect = false;

  private fitLoadedData(): void {
    const bounds = this.pendingFitBounds;
    const map = this.registeredMap;
    if (!bounds || !map || this.loadState.kind !== 'loaded') return;
    this.pendingFitBounds = null;
    const generation = ++this.fitGeneration;
    const crosses = crossesAntimeridian(bounds);
    const west = crosses ? bounds.minShiftedLng : bounds.minLng;
    const east = crosses ? bounds.maxShiftedLng : bounds.maxLng;
    const fit = (): void => {
      if (!this.isConnected || this.registeredMap !== map || this.loadState.kind !== 'loaded' || this.fitGeneration !== generation) return;
      map.fitBounds(
        [
          [west, bounds.minLat],
          [east, bounds.maxLat],
        ],
        { padding: FIT_PADDING, maxZoom: MAX_FIT_ZOOM, animate: false }
      );
    };
    if (typeof map.fitBounds === 'function') fit();
    else void this.ownerDocument.defaultView?.customElements.whenDefined(map.localName).then(fit);
  }

  private async load(): Promise<void> {
    const { registeredMap, loadState, lastLoadData } = this;
    this.lastLoadSrc = this.src;
    this.lastLoadData = this.dataSnapshot;
    // New data after data goes into the map that is there, which keeps its engine and its canvas. A map that
    // failed to start does not start again, so it is replaced.
    if (registeredMap && loadState.kind === 'loaded' && lastLoadData !== null && this.dataSnapshot?.kind === 'ok'
      && !this.forceMissingMaplibreForTesting && loadState.peerAvailable
      && !mapFailed(registeredMap) && this.replaceData(this.dataSnapshot.value, registeredMap, loadState)) {
      if (!this.mapReady) this.takeLiveCanvas(registeredMap);
      return;
    }
    this.mapKey += 1;
    this.mapReady = false;
    this.mapCanvas = null;
    if (this.dataSnapshot !== null) {
      await this.loadData(this.dataSnapshot);
      return;
    }
    this.loadState = this.src ? { kind: 'loading' } : { kind: 'idle' };
    await this.transport.begin(this.src);
  }

  /** Shows `value` in the map on the page; `false` leaves a value that is not valid to the ordinary load. */
  private replaceData(value: unknown, map: LyraMap, former: GeoJsonLoadedState): boolean {
    let analysis: GeoJsonAnalysis;
    try {
      analysis = analyzeGeoJson(value, true);
    } catch {
      return false;
    }
    this.transport.cancel();
    this.showLoaded(analysis, true, map.map ? former : undefined);
    // A camera that a fit has moved does not follow a property that gets the value it had before.
    if (!analysis.bounds) map.jumpTo(WORLD_VIEW);
    return true;
  }

  private showLoaded(analysis: GeoJsonAnalysis, peerAvailable: boolean, former?: GeoJsonLoadedState): void {
    const bounds = analysis.bounds ?? null;
    // `fitBounds()` moves the camera of a live map; new properties would move it once more.
    const { center, zoom } = bounds ? former ?? fitBboxToView(bounds) : WORLD_VIEW;
    this.pendingFitBounds = peerAvailable ? bounds : null;
    this.loadState = {
      kind: 'loaded',
      value: analysis.value,
      metadata: analysis.metadata,
      featureCount: analysis.featureCount,
      center,
      zoom,
      peerAvailable,
      bounds,
      dataLayers: Object.freeze([{ sourceId: 'lr-geojson', geojson: analysis.value as never }]),
    };
  }

  /** Host-supplied data supersedes any in-flight fetch and shares its generation guard. */
  private async loadData(snapshot: NonNullable<typeof this.dataSnapshot>): Promise<void> {
    this.transport.cancel();
    const view = this.ownerDocument.defaultView;
    if (!view) return;
    const token: ViewerSourceToken = { generation: this.transport.generation, signal: undefined, view: view as Window & typeof globalThis };
    this.loadState = { kind: 'loading' };
    try {
      if (snapshot.kind === 'error') throw snapshot.error;
      await this.admitParsed(snapshot.value, token, true);
    } catch (error) {
      if (this.transport.isStale(token)) return;
      this.loadState = { kind: 'error', message: viewerFailureMessage(error, this.localize.bind(this), () => this.localize('geojsonViewInvalid')) };
      this.emit('lr-render-error', { error });
    }
  }

  private async readDocument(response: Response, token: ViewerSourceToken): Promise<void> {
    const text = await this.transport.readText(response, MAX_GEOJSON_SERIALIZED_UNITS);
    if (this.transport.isStale(token)) return;
    await this.admitParsed(JSON.parse(text) as unknown, token);
  }

  private async admitParsed(parsed: unknown, token: ViewerSourceToken, admitted = false): Promise<void> {
    const analysis = analyzeGeoJson(parsed, admitted);
    const maplibre = this.forceMissingMaplibreForTesting
      ? null
      : await loadMaplibre();
    if (this.transport.isStale(token)) return;
    if (maplibre) {
      await registerForRoot(this.renderRoot, [tag('map')], () => import('../../lr-map.js'));
    } else {
      await registerForRoot(this.renderRoot, [tag('json-viewer')], () => import('../../lr-json-viewer.js'));
    }
    if (this.transport.isStale(token)) return;
    this.showLoaded(analysis, maplibre !== null);
    if (!maplibre) {
      const error = new LyraUserFacingError(this.localize('geojsonViewMissingMapLibrary'));
      this.emit('lr-viewer-diagnostic', { diagnostic: { code: 'geojson-map-unavailable', severity: 'warning', fatal: false, source: 'maplibre-gl', cause: error } });
    }
  }

  /** The resolved viewer name for the map landmark, which owns the semantics once it is ready. An
   *  explicitly empty host label stays empty, like the shared viewer rule. */
  private get effectiveLabel(): string {
    if (hostAriaLabel(this) === '') return '';
    return resolveAccessibleName(this, this.name) ?? this.localize('geojsonViewLabel');
  }

  private featureCountStatus(featureCount: number): string {
    return this.localize('geojsonViewFeatureCount', undefined, {
      count: getNumberFormat(this.effectiveLocale).format(featureCount),
      pluralCount: featureCount,
    });
  }

  private renderBody(): TemplateResult {
    switch (this.loadState.kind) {
      case 'loaded': {
        const { value, metadata, featureCount, center, zoom, peerAvailable, dataLayers } =
          this.loadState;
        const statusText = this.featureCountStatus(featureCount);
        if (!peerAvailable) {
          return html`
            <p part="missing-library">
              ${this.localize('geojsonViewMissingMapLibrary')}
            </p>
            <pre part="metadata">${metadata}</pre>
            <lr-json-viewer
              .data=${value}
              .strings=${this.strings}
              expand-depth="2"
              @lr-copy=${this.stopChildEvent}
              @lr-search-change=${this.stopChildEvent}
              @lr-error=${this.stopChildEvent}
              @lr-copy-error=${this.stopChildEvent}
            ></lr-json-viewer>
          `;
        }
        return html`
          <div part="status">${statusText}</div>
          <pre part="metadata">${metadata}</pre>
          ${keyed(this.mapKey, html`<lr-map
            engine="maplibre"
            .center=${center}
            .zoom=${zoom}
            .mapStyle=${GEOJSON_BASE_MAP_STYLE}
            .dataLayers=${guard([dataLayers], () => dataLayers)}
            label=${this.effectiveLabel}
            .strings=${this.strings}
          ></lr-map>`)}
        `;
      }
      case 'loading':
        return html`<div part="spinner">
          <lr-skeleton shape="rect" .announce=${false} .strings=${this.strings}></lr-skeleton>
          <span class="sr-only">${this.localize('loadingDocument')}</span>
        </div>`;
      case 'error':
        return html`<div part="error">${this.loadState.message()}</div>`;
      case 'idle':
      default:
        return html`<p class="empty-note">
          ${this.localize('documentPreviewEmpty', undefined, {
            type: this.localize('documentPreviewTypeDocument'),
          })}
        </p>`;
    }
  }

  override render(): TemplateResult {
    const mapOwnsLandmark =
      this.loadState.kind === 'loaded' &&
      this.loadState.peerAvailable &&
      this.mapReady;
    const maxHeight = sanitizeCssLength(this.maxHeight);
    const role = viewerSemanticRole(this, mapOwnsLandmark ? null : 'region');
    const label = mapOwnsLandmark
      ? null
      : viewerSemanticLabel(this, normalizeLabel(this.name) ?? this.localize('geojsonViewLabel'));
    return html`<div
      part="base"
      role=${role ?? nothing}
      style=${styleMap(maxHeight ? { '--lr-geojson-viewer-max-height': maxHeight } : {})}
      aria-label=${label ?? nothing}
      aria-busy=${this.loadState.kind === 'loading' ? 'true' : 'false'}
    >
      ${this.renderBody()}
    </div>${this.renderAnchorLiveRegion()}`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-geojson-viewer': LyraGeoJsonViewer;
  }
}
