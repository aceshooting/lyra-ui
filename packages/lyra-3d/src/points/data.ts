import { LYRA_3D_WORLD_LIMIT } from '../core/orbit.js';
import { copyTypedArray, inspectTypedArray } from '../core/typed-arrays.js';
import type { PointsAxis, PointsEngineData } from './types.js';

const POINTS_MAX_ROWS = 1_000_000;
const POINTS_MAX_SEGMENTS = 1_000_000;
const POINTS_MAX_LABEL_TEXT = 4 * 1024 * 1024;
export interface AdmittedPointsData extends PointsEngineData {
  readonly mode: '2d' | '3d';
  readonly axes: readonly PointsAxis[];
}
const world = (value: number) => Number.isFinite(value) && Math.abs(value) <= LYRA_3D_WORLD_LIMIT;
const text = (value: string) => {
  if (typeof value !== 'string') throw new TypeError('Point and axis labels must be plain strings');
  return value.slice(0, 256);
};
/** Atomically validates and copies one immutable revision. No rows are decimated or reordered. */
export function admitPointsData(input: PointsEngineData): AdmittedPointsData {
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
    if (!Array.isArray(rawLabels) || rawLabels.length !== count) throw new RangeError('Invalid point label rows');
    let total = 0;
    labels = Array.from(rawLabels, (value) => {
      const result = text(value); total += value.length;
      if (total > POINTS_MAX_LABEL_TEXT) throw new RangeError('Point label text exceeds its limit');
      return result;
    });
  }
  const rawAxes = input.axes;
  if (rawAxes !== undefined && (!Array.isArray(rawAxes) || rawAxes.length > 3)) throw new RangeError('Invalid point axes');
  const seen = new Set<string>();
  const axes: PointsAxis[] = Array.from(rawAxes ?? [], (axis) => {
    if (!axis || !['x', 'y', 'z'].includes(axis.axis) || seen.has(axis.axis) || !world(axis.min) || !world(axis.max) || axis.min > axis.max || !Array.isArray(axis.ticks) || axis.ticks.length > 128 || (axis.grid !== undefined && typeof axis.grid !== 'boolean')) throw new RangeError('Invalid point axis');
    seen.add(axis.axis);
    const ticks = Array.from(axis.ticks, (tick) => {
      if (!tick || typeof tick !== 'object' || !('value' in tick) || typeof tick.value !== 'number' ||
        !('label' in tick) || typeof tick.label !== 'string' || !world(tick.value) ||
        tick.value < axis.min || tick.value > axis.max) throw new RangeError('Invalid point axis tick');
      return { value: tick.value, label: text(tick.label) };
    });
    return { axis: axis.axis, min: axis.min, max: axis.max, ticks, label: axis.label === undefined ? undefined : text(axis.label), grid: axis.grid ?? false };
  });
  if (mode === '2d') for (let row = 2; row < positions.length; row += 3) positions[row] = 0;
  return { positions, sizes, categories, colors, segments, labels, axes, mode };
}
