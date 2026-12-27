import { finiteRange } from '../../../internal/numbers.js';
import { sanitizeCssColor } from '../../../internal/safe-css.js';
import {
  getOwnDataDescriptor,
  MISSING_OWN_DATA_DESCRIPTOR,
  ownDataDescriptorValue,
  readOwnArrayLength,
  UNSAFE_OWN_DATA_DESCRIPTOR,
} from '../../../internal/data-descriptors.js';

// Descriptor readers shared by the map's always-loaded legend and its on-demand data-layer runtime.

/** Upper bound on rendered gradient stops. A ramp needs a handful of stops; anything
 *  past this is a data bug, and an unbounded loop here would build a pathological gradient. */
const MAX_MAP_LEGEND_GRADIENT_STOPS = 64;

/**
 * Array and record admission is deliberately separate from projection. A value can revoke between
 * either operation, so every boundary reader is contained and later code only sees its canonical
 * result rather than the caller-owned object.
 */
export function isRuntimeArray(value: unknown): value is readonly unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

const isString = (value: unknown): value is string => typeof value === 'string';

export function boundedOwnArrayLength(value: unknown, limit: number): number | undefined {
  if (!isRuntimeArray(value)) return undefined;
  const length = readOwnArrayLength(value);
  return length === undefined ? undefined : Math.min(length, limit);
}

export function isUnsafeDescriptor(
  descriptor: ReturnType<typeof getOwnDataDescriptor>,
): descriptor is typeof UNSAFE_OWN_DATA_DESCRIPTOR {
  return descriptor === UNSAFE_OWN_DATA_DESCRIPTOR;
}

/** A descriptor's value, or `undefined` when it is missing or unsafe. */
export const optionalDescriptorValue = ownDataDescriptorValue;

/** The usable `[number, output]` rows of a bounded list, in the order given, or `undefined` for no list. */
export function readNumberedStops<T>(
  value: unknown,
  limit: number,
  isOutput: (candidate: unknown) => candidate is T,
): [number, T][] | undefined {
  const scanCount = boundedOwnArrayLength(value, limit);
  if (scanCount === undefined) return undefined;
  const usable: [number, T][] = [];
  for (let index = 0; index < scanCount; index += 1) {
    const stopDescriptor = getOwnDataDescriptor(value as object, String(index));
    if (
      stopDescriptor === MISSING_OWN_DATA_DESCRIPTOR ||
      isUnsafeDescriptor(stopDescriptor)
    )
      continue;
    const stop = stopDescriptor.value;
    const stopLength = boundedOwnArrayLength(stop, 2);
    if (stopLength === undefined || stopLength < 2) continue;
    const numberDescriptor = getOwnDataDescriptor(stop as object, '0');
    const outputDescriptor = getOwnDataDescriptor(stop as object, '1');
    if (
      numberDescriptor === MISSING_OWN_DATA_DESCRIPTOR ||
      outputDescriptor === MISSING_OWN_DATA_DESCRIPTOR ||
      isUnsafeDescriptor(numberDescriptor) ||
      isUnsafeDescriptor(outputDescriptor) ||
      typeof numberDescriptor.value !== 'number' ||
      !Number.isFinite(numberDescriptor.value) ||
      !isOutput(outputDescriptor.value)
    )
      continue;
    usable.push([numberDescriptor.value, outputDescriptor.value]);
  }
  return usable;
}

/**
 * Keeps only finite-value stops carrying a color CSS actually accepts, sorted ascending by value
 * and bounded. Returns an empty array when fewer than two usable stops survive: a one-stop
 * "gradient" is a flat block that describes nothing, so it falls back to rendering no bar at all
 * rather than a misleading solid one.
 */
export function normalizeMapLegendGradient(
  value: unknown,
): readonly (readonly [number, string])[] {
  try {
    const usable: (readonly [number, string])[] = [];
    for (const [number, output] of readNumberedStops(value, MAX_MAP_LEGEND_GRADIENT_STOPS, isString) ?? []) {
      const color = sanitizeCssColor(output);
      if (color) usable.push([number, color]);
    }
    return usable.length < 2 ? [] : Object.freeze(usable.sort((a, b) => a[0] - b[0]));
  } catch {
    return [];
  }
}

export { boundedLegendText } from '../../../internal/choropleth-no-data.js';

/** Point-icon defaults, applied by the projector below, so every admitted icon carries them. */
const DEFAULT_ICON_VIEW_BOX = Object.freeze([0, 0, 24, 24]) as readonly [
  number,
  number,
  number,
  number,
];
const DEFAULT_ICON_STROKE_WIDTH = 2;
/** Markup, URLs and non-path commands are rejected: only SVG path data survives this. */
const ICON_PATH_GRAMMAR = /^[MmLlHhVvCcSsQqTtAaZz\d.eE+,\s-]+$/u;
const MAX_ICON_PATH_LENGTH = 8192;

/** How a point icon's path is painted. The existing filled-path behavior remains the default. */
export type LyraMapPointIconMode = 'fill' | 'stroke' | 'fill-stroke';
/** Shape of an open point-icon stroke's endpoints. */
export type LyraMapPointIconLineCap = 'butt' | 'round' | 'square';
/** Shape where point-icon stroke segments meet. */
export type LyraMapPointIconLineJoin = 'miter' | 'round' | 'bevel';

/**
 * Descriptor-safe projection of one hostile-input icon record, minus the point layer's category
 * key. Returns undefined for anything unusable so each caller decides what an omission means —
 * a point keeps its circle, a legend row keeps its color swatch.
 */
export function projectIconPaint(row: object) {
  const path = optionalDescriptorValue(getOwnDataDescriptor(row, 'path'));
  if (
    typeof path !== 'string' ||
    path.length === 0 ||
    path.length > MAX_ICON_PATH_LENGTH ||
    !ICON_PATH_GRAMMAR.test(path)
  )
    return undefined;
  const rawBox = optionalDescriptorValue(getOwnDataDescriptor(row, 'viewBox'));
  const box: number[] = [];
  if (rawBox === undefined) box.push(...DEFAULT_ICON_VIEW_BOX);
  else {
    if (boundedOwnArrayLength(rawBox, 4) !== 4) return undefined;
    for (let index = 0; index < 4; index++) {
      const coordinate = optionalDescriptorValue(getOwnDataDescriptor(rawBox as object, String(index)));
      if (typeof coordinate !== 'number' || !Number.isFinite(coordinate) || Math.abs(coordinate) > 10_000) return undefined;
      box.push(coordinate);
    }
    if (box[2]! < 0.001 || box[3]! < 0.001) return undefined;
  }
  const mode = optionalDescriptorValue(getOwnDataDescriptor(row, 'mode'));
  const strokeWidth = optionalDescriptorValue(getOwnDataDescriptor(row, 'strokeWidth'));
  const lineCap = optionalDescriptorValue(getOwnDataDescriptor(row, 'lineCap'));
  const lineJoin = optionalDescriptorValue(getOwnDataDescriptor(row, 'lineJoin'));
  return Object.freeze({
    path,
    viewBox: Object.freeze(box) as unknown as readonly [number, number, number, number],
    mode: mode === 'stroke' || mode === 'fill-stroke' ? mode : 'fill',
    strokeWidth: finiteRange(
      typeof strokeWidth === 'number' ? strokeWidth : NaN,
      DEFAULT_ICON_STROKE_WIDTH,
      0,
      200,
    ),
    lineCap: lineCap === 'butt' || lineCap === 'square' ? lineCap : 'round',
    lineJoin: lineJoin === 'miter' || lineJoin === 'bevel' ? lineJoin : 'round',
  });
}

/**
 * The validated paint half of an icon record, shared by a point layer's `icons` and a legend
 * entry's `icon`: the same grammar, bounds and defaults reach both, so a consumer can hand one
 * record to each without either admitting something the other rejects.
 */
export type CanonicalIconPaint = NonNullable<ReturnType<typeof projectIconPaint>>;
