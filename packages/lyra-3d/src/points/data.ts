import { LYRA_3D_WORLD_LIMIT } from '../core/orbit.js';
import { copyTypedArray, inspectTypedArray } from '../core/typed-arrays.js';
import type { PointsAxis, PointsAxisTick, PointsEngineData } from './types.js';

const POINTS_MAX_ROWS = 1_000_000;
const POINTS_MAX_SEGMENTS = 1_000_000;
const POINTS_MAX_LABEL_TEXT = 4 * 1024 * 1024;
export interface AdmittedPointsData extends PointsEngineData {
  readonly mode: '2d' | '3d';
  readonly axes: readonly PointsAxis[];
}
const world = (value: number) => Number.isFinite(value) && Math.abs(value) <= LYRA_3D_WORLD_LIMIT;
const text = (value: unknown): string => {
  if (typeof value !== 'string') throw new TypeError('Point and axis labels must be plain strings');
  return value.slice(0, 256);
};
/** An array's own length; never runs a getter or iterator. Arrays always own a data `length`. */
const ownLength = (array: readonly unknown[]): number => {
  const descriptor = Object.getOwnPropertyDescriptor(array, 'length');
  return descriptor && typeof descriptor.value === 'number' ? descriptor.value : -1;
};
/** One own data element; accessors, holes and inherited slots are rejected. */
const ownElement = (array: readonly unknown[], index: number): unknown => {
  const descriptor = Object.getOwnPropertyDescriptor(array, index);
  if (!descriptor || !('value' in descriptor)) throw new RangeError('Point arrays must contain own data elements');
  return descriptor.value;
};
/**
 * Atomically validates and copies one immutable revision. No rows are decimated or reordered.
 * Label, axis and tick arrays are read by index as own data elements, never through their
 * iterators, and each axis or tick field is read once.
 */
export function admitPointsData(input: PointsEngineData): AdmittedPointsData {
  if (typeof input !== 'object' || input === null) throw new TypeError('Points data must be an object');
  const checkedPositions = inspectTypedArray(input.positions, ['Float32Array']);
  if (!checkedPositions || checkedPositions.length % 3 !== 0 || checkedPositions.length > POINTS_MAX_ROWS * 3) {
    throw new RangeError('Invalid point positions or world range');
  }
  const positions = copyTypedArray(checkedPositions);
  if (!positions.every(world)) throw new RangeError('Invalid point positions or world range');
  const count = positions.length / 3;
  const rawSizes = input.sizes;
  let sizes: Float32Array | undefined;
  if (rawSizes !== undefined) {
    const checkedSizes = inspectTypedArray(rawSizes, ['Float32Array']);
    if (!checkedSizes || checkedSizes.length !== count) throw new RangeError('Invalid point sizes');
    sizes = copyTypedArray(checkedSizes);
    if (!sizes.every((value) => Number.isFinite(value) && value >= 0 && value <= 1024)) throw new RangeError('Invalid point sizes');
  }
  const rawCategories = input.categories;
  let categories: Uint16Array | undefined;
  if (rawCategories !== undefined) {
    const checkedCategories = inspectTypedArray(rawCategories, ['Uint16Array']);
    if (!checkedCategories || checkedCategories.length !== count) throw new RangeError('Invalid point categories');
    categories = copyTypedArray(checkedCategories);
  }
  let colors: Float32Array | undefined;
  const sourceColors = input.colors;
  if (sourceColors !== undefined) {
    const checkedColors = inspectTypedArray(sourceColors, ['Float32Array']);
    if (!checkedColors || checkedColors.length !== count * 3) throw new RangeError('Invalid point colors');
    colors = copyTypedArray(checkedColors);
    if (!colors.every((value) => Number.isFinite(value) && value >= 0 && value <= 1)) throw new RangeError('Invalid point colors');
  }
  const rawSegments = input.segments;
  let segments: Uint32Array | undefined;
  if (rawSegments !== undefined) {
    const checkedSegments = inspectTypedArray(rawSegments, ['Uint32Array']);
    if (!checkedSegments || checkedSegments.length % 2 !== 0 || checkedSegments.length > POINTS_MAX_SEGMENTS * 2) {
      throw new RangeError('Invalid point segment indices');
    }
    segments = copyTypedArray(checkedSegments);
    if (!segments.every((value) => value < count)) throw new RangeError('Invalid point segment indices');
  }
  const mode = input.mode ?? '3d';
  if (mode !== '2d' && mode !== '3d') throw new RangeError('Invalid points mode');
  const rawLabels = input.labels;
  let labels: string[] | undefined;
  if (rawLabels !== undefined) {
    if (!Array.isArray(rawLabels) || ownLength(rawLabels) !== count) throw new RangeError('Invalid point label rows');
    let total = 0;
    labels = new Array<string>(count);
    for (let row = 0; row < count; row += 1) {
      const value = ownElement(rawLabels, row);
      const result = text(value); total += (value as string).length;
      if (total > POINTS_MAX_LABEL_TEXT) throw new RangeError('Point label text exceeds its limit');
      labels[row] = result;
    }
  }
  const rawAxes = input.axes;
  const axisCount = rawAxes === undefined ? 0 : Array.isArray(rawAxes) ? ownLength(rawAxes) : -1;
  if (axisCount < 0 || axisCount > 3) throw new RangeError('Invalid point axes');
  const seen = new Set<string>();
  const axes: PointsAxis[] = [];
  for (let index = 0; index < axisCount; index += 1) {
    const axis = ownElement(rawAxes!, index);
    if (!axis || typeof axis !== 'object') throw new RangeError('Invalid point axis');
    // Each field is read exactly once, so a getter cannot answer validation and use differently.
    const { axis: name, min, max, ticks: rawTicks, label, grid } = axis as PointsAxis;
    const tickCount = Array.isArray(rawTicks) ? ownLength(rawTicks) : -1;
    if (typeof name !== 'string' || !['x', 'y', 'z'].includes(name) || seen.has(name) || !world(min) || !world(max) || min > max ||
      tickCount < 0 || tickCount > 128 || (grid !== undefined && typeof grid !== 'boolean')) throw new RangeError('Invalid point axis');
    seen.add(name);
    const ticks: PointsAxisTick[] = [];
    for (let tickIndex = 0; tickIndex < tickCount; tickIndex += 1) {
      const tick = ownElement(rawTicks, tickIndex);
      if (!tick || typeof tick !== 'object') throw new RangeError('Invalid point axis tick');
      const { value, label: tickLabel } = tick as PointsAxisTick;
      if (typeof value !== 'number' || typeof tickLabel !== 'string' || !world(value) || value < min || value > max) {
        throw new RangeError('Invalid point axis tick');
      }
      ticks.push({ value, label: text(tickLabel) });
    }
    axes.push({ axis: name, min, max, ticks, label: label === undefined ? undefined : text(label), grid: grid ?? false });
  }
  if (mode === '2d') for (let row = 2; row < positions.length; row += 3) positions[row] = 0;
  return { positions, sizes, categories, colors, segments, labels, axes, mode };
}
