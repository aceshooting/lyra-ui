import { copyTypedArray, inspectTypedArray } from '../core/typed-arrays.js';
import { drainGraphProgress, type GraphProgressBudget } from './octree.js';
import type { GraphLayoutInput, GraphLayoutOptions, GraphLayoutPinUpdate } from './types.js';

function parameter(value: number | undefined, fallback: number, min: number, max: number, integer = false): number {
  const result = value ?? fallback;
  if (!Number.isFinite(result) || result < min || result > max || (integer && !Number.isInteger(result))) {
    throw new RangeError('Invalid graph layout option');
  }
  return result;
}

function graphLayoutSettings(input: GraphLayoutOptions = {}): Required<GraphLayoutOptions> {
  return {
    seed: parameter(input.seed, 1, 0, 0xffffffff, true),
    charge: parameter(input.charge, 80, 0, 1e6),
    linkStrength: parameter(input.linkStrength, 0.03, 0, 1),
    linkDistance: parameter(input.linkDistance, 30, 0, 1e12),
    centerStrength: parameter(input.centerStrength, 0.002, 0, 1),
    theta: parameter(input.theta, 0.7, 0, 2),
    softening: parameter(input.softening, 1, 1e-6, 1e12),
    damping: parameter(input.damping, 0.75, 0, 0.999),
    maxSpeed: parameter(input.maxSpeed, 10, 1e-6, 1e12),
    maxSteps: parameter(input.maxSteps, 500, 1, 100_000, true),
    cooling: parameter(input.cooling, 0.98, 0, 1),
    minAlpha: parameter(input.minAlpha, 0.001, 0, 1),
    tolerance: parameter(input.tolerance, 0.01, 0, 1e12),
    stableSteps: parameter(input.stableSteps, 10, 1, 1000, true),
  };
}

function* coordinates(value: Float32Array, count: number, budget?: GraphProgressBudget): Generator<void, void> {
  const checked = inspectTypedArray(value, ['Float32Array']);
  if (!checked || checked.length !== count * 3) {
    throw new TypeError('Graph positions must contain finite xyz coordinates for every node');
  }
  for (const coordinate of value) {
    if (!Number.isFinite(coordinate)) throw new TypeError('Graph positions must contain finite xyz coordinates for every node');
    if (!budget || --budget.remaining === 0) yield;
  }
}

function* pinMask(value: Uint8Array, count: number, budget?: GraphProgressBudget): Generator<void, void> {
  const checked = inspectTypedArray(value, ['Uint8Array']);
  if (!checked || checked.length !== count) {
    throw new TypeError('Graph pinned mask must contain one 0 or 1 per node');
  }
  for (const pin of value) {
    if (pin !== 0 && pin !== 1) throw new TypeError('Graph pinned mask must contain one 0 or 1 per node');
    if (!budget || --budget.remaining === 0) yield;
  }
}

/** Validation can be drained synchronously or sliced over an exclusively owned input. */
export function* validateGraphLayoutInputProgress(input: GraphLayoutInput, budget?: GraphProgressBudget): Generator<void, Required<GraphLayoutOptions>> {
  const count = input.nodeCount;
  if (!Number.isInteger(count) || count < 0 || count > 200_000) throw new RangeError('Invalid graph node count');
  const options = graphLayoutSettings(input.options);
  const checkedSource = inspectTypedArray(input.source, ['Uint32Array']);
  const checkedTarget = inspectTypedArray(input.target, ['Uint32Array']);
  if (!checkedSource || !checkedTarget || checkedSource.length !== checkedTarget.length || checkedSource.length > 1_000_000) {
    throw new RangeError('Graph edge index or length is invalid');
  }
  for (const indices of [input.source, input.target]) for (const index of indices) {
    if (index >= count) throw new RangeError('Graph edge index or length is invalid');
    if (!budget || --budget.remaining === 0) yield;
  }
  if (input.positions) yield* coordinates(input.positions, count, budget);
  if (input.pinned) yield* pinMask(input.pinned, count, budget);
  return options;
}

/** Copies untrusted layout columns once before validating them so caller mutation cannot bypass checks. */
export function snapshotGraphLayoutInput(input: GraphLayoutInput): {
  readonly nodeCount: number;
  readonly source: Uint32Array;
  readonly target: Uint32Array;
  readonly positions?: Float32Array;
  readonly pinned?: Uint8Array;
  readonly unpinned: number;
  readonly options: Required<GraphLayoutOptions>;
} {
  const nodeCount = input.nodeCount;
  if (!Number.isInteger(nodeCount) || nodeCount < 0 || nodeCount > 200_000) throw new RangeError('Invalid graph node count');
  const options = graphLayoutSettings(input.options);
  const checkedSource = inspectTypedArray(input.source, ['Uint32Array']);
  const checkedTarget = inspectTypedArray(input.target, ['Uint32Array']);
  if (!checkedSource || !checkedTarget || checkedSource.length !== checkedTarget.length || checkedSource.length > 1_000_000) {
    throw new RangeError('Graph edge index or length is invalid');
  }
  const source = copyTypedArray(checkedSource);
  const target = copyTypedArray(checkedTarget);
  for (const indices of [source, target]) for (const index of indices) {
    if (index >= nodeCount) throw new RangeError('Graph edge index or length is invalid');
  }
  let positions: Float32Array | undefined;
  const rawPositions = input.positions;
  if (rawPositions !== undefined) {
    const checkedPositions = inspectTypedArray(rawPositions, ['Float32Array']);
    if (!checkedPositions || checkedPositions.length !== nodeCount * 3) {
      throw new TypeError('Graph positions must contain finite xyz coordinates for every node');
    }
    positions = copyTypedArray(checkedPositions);
    for (const coordinate of positions) {
      if (!Number.isFinite(coordinate)) throw new TypeError('Graph positions must contain finite xyz coordinates for every node');
    }
  }
  let pinned: Uint8Array | undefined;
  const rawPinned = input.pinned;
  let unpinned = rawPinned === undefined && !positions ? nodeCount : 0;
  if (rawPinned !== undefined) {
    const checkedPinned = inspectTypedArray(rawPinned, ['Uint8Array']);
    if (!checkedPinned || checkedPinned.length !== nodeCount) {
      throw new TypeError('Graph pinned mask must contain one 0 or 1 per node');
    }
    pinned = copyTypedArray(checkedPinned);
    for (const pin of pinned) {
      if (pin === 0) unpinned++;
      else if (pin !== 1) throw new TypeError('Graph pinned mask must contain one 0 or 1 per node');
    }
  }
  return { nodeCount, source, target, positions, pinned, unpinned, options };
}

/** Validate and own the whole transaction before altering numerical state or epochs. */
export function snapshotGraphLayoutPins(input: GraphLayoutPinUpdate, count: number): GraphLayoutPinUpdate {
  const checkedIndices = inspectTypedArray(input.indices, ['Uint32Array']);
  if (!checkedIndices || checkedIndices.length > count) throw new RangeError('Invalid graph pin index');
  const indices = copyTypedArray(checkedIndices);
  const checkedPositions = inspectTypedArray(input.positions, ['Float32Array']);
  if (!checkedPositions || checkedPositions.length !== indices.length * 3) {
    throw new TypeError('Graph positions must contain finite xyz coordinates for every node');
  }
  const positions = copyTypedArray(checkedPositions);
  drainGraphProgress(coordinates(positions, indices.length, { remaining: Infinity }));
  const checkedPinned = inspectTypedArray(input.pinned, ['Uint8Array']);
  if (!checkedPinned || checkedPinned.length !== indices.length) {
    throw new TypeError('Graph pinned mask must contain one 0 or 1 per node');
  }
  const pinned = copyTypedArray(checkedPinned);
  drainGraphProgress(pinMask(pinned, indices.length, { remaining: Infinity }));
  const unique = new Set<number>();
  for (const index of indices) {
    if (index >= count || unique.has(index)) throw new RangeError('Invalid graph pin index');
    unique.add(index);
  }
  return { indices, positions, pinned };
}
