import { copyTypedArray, inspectTypedArray } from '../core/typed-arrays.js';

export type GraphNodeLabelsMode = 'always' | 'zoom' | 'none';
export interface GraphDecorationData {
  labels?: readonly string[];
  edgeLabels?: readonly string[];
  nodeLabels?: GraphNodeLabelsMode;
  withEdgeLabels?: boolean;
  edgeLabelMinZoom?: number;
  directed?: Uint8Array;
  /** Up to eight source-to-target particles per edge; the total is capped at 16,384. */
  particlesPerEdge?: number;
  /** Traversals per second; zero leaves particles stationary. */
  particleSpeed?: number;
}

const MAX_LABEL_LENGTH = 256;
const MAX_LABEL_TEXT = 4 * 1024 * 1024;
export type GraphDecorationScalarName = 'edgeLabelMinZoom' | 'particlesPerEdge' | 'particleSpeed';
const scalarOptions: Readonly<Record<GraphDecorationScalarName, readonly [number, number, number, boolean]>> = {
  edgeLabelMinZoom: [0.6, 0.001, 1000, false],
  particlesPerEdge: [0, 0, 8, true],
  particleSpeed: [0.25, 0, 10, false],
};

/** One combined raw UTF-16 text budget for node and edge labels. */
export function createGraphLabelAdmission(): (value: unknown) => string {
  let total = 0;
  return (value) => {
    if (typeof value !== 'string') throw new TypeError('Graph labels must be plain strings');
    total += value.length;
    if (total > MAX_LABEL_TEXT) throw new RangeError('Graph label text exceeds its limit');
    return value.slice(0, MAX_LABEL_LENGTH);
  };
}

export function admitGraphLabelRows(
  value: unknown,
  count: number,
  admitLabel: (value: unknown) => string = createGraphLabelAdmission(),
): string[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) throw new RangeError('Invalid graph label rows');
  const source = value as readonly unknown[];
  if (source.length !== count) throw new RangeError('Invalid graph label rows');
  const owned = new Array<string>(count);
  for (let row = 0; row < count; row++) owned[row] = admitLabel(source[row]);
  return owned;
}

export function graphDecorationMode(value: unknown): GraphNodeLabelsMode {
  const mode = value ?? 'zoom';
  if (mode !== 'always' && mode !== 'zoom' && mode !== 'none') throw new RangeError('Invalid graph label mode');
  return mode;
}

/** Undefined defaults at the caller boundary; a supplied value must be boolean. */
export function graphEdgeLabelsVisible(value: unknown): boolean {
  if (typeof value !== 'boolean') throw new TypeError('Invalid graph edge label visibility');
  return value;
}

export function graphDecorationScalar(name: GraphDecorationScalarName, value: unknown): number {
  const [fallback, min, max, integer] = scalarOptions[name];
  const result = value ?? fallback;
  if (typeof result !== 'number' || !Number.isFinite(result) || result < min || result > max || (integer && !Number.isInteger(result))) {
    throw new RangeError('Invalid graph decoration option');
  }
  return result;
}

export function isGraphDirectedValue(value: unknown): boolean {
  return value === 0 || value === 1;
}

export function admitGraphDirectedMask(value: unknown, edges: number): Uint8Array | undefined {
  if (value === undefined) return undefined;
  const checkedDirected = inspectTypedArray(value, ['Uint8Array']);
  if (!checkedDirected || checkedDirected.length !== edges) throw new RangeError('Invalid graph directed mask');
  const directed = copyTypedArray(checkedDirected);
  if (!directed.every(isGraphDirectedValue)) throw new RangeError('Invalid graph directed mask');
  return directed;
}

/** Copies and admits decoration inputs before a replacement retires the current scene. Each
 * field and label row is read exactly once, and rows are copied by index without iterators. */
export function admitGraphDecorations(input: GraphDecorationData, nodes: number, edges: number): GraphDecorationData {
  if (input === null || typeof input !== 'object') throw new TypeError('Invalid graph decoration input');
  const rawMode: unknown = input.nodeLabels;
  const rawWithEdgeLabels: unknown = input.withEdgeLabels;
  const rawDirected: unknown = input.directed;
  const rawLabels: unknown = input.labels;
  const rawEdgeLabels: unknown = input.edgeLabels;
  const rawMinZoom: unknown = input.edgeLabelMinZoom;
  const rawPerEdge: unknown = input.particlesPerEdge;
  const rawSpeed: unknown = input.particleSpeed;
  const admitLabel = createGraphLabelAdmission();
  const mode = graphDecorationMode(rawMode);
  const withEdgeLabels = rawWithEdgeLabels === undefined ? false : graphEdgeLabelsVisible(rawWithEdgeLabels);
  const directed = admitGraphDirectedMask(rawDirected, edges);
  return {
    labels: admitGraphLabelRows(rawLabels, nodes, admitLabel),
    edgeLabels: admitGraphLabelRows(rawEdgeLabels, edges, admitLabel),
    nodeLabels: mode,
    withEdgeLabels,
    edgeLabelMinZoom: graphDecorationScalar('edgeLabelMinZoom', rawMinZoom),
    directed,
    particlesPerEdge: graphDecorationScalar('particlesPerEdge', rawPerEdge),
    particleSpeed: graphDecorationScalar('particleSpeed', rawSpeed),
  };
}
