import { copyTypedArray, inspectTypedArray } from '../core/typed-arrays.js';
import { admitGraphNodeMeshes, type GraphNodeMesh, type GraphNodeMeshData } from './node-mesh.js';
import { createGraphDashAdmission, graphCurvatureValue, graphSpatialDimmedOpacity, graphSpatialLabelLimit, graphSpatialSizeLimit, graphSpatialSizeUnits, GRAPH_DASH_LENGTH_LIMIT, isGraphCurvatureValue, isGraphDashValue, isGraphSpatialFloatValue, isGraphSpatialMaskValue, isGraphSpatialSizeValue, type GraphSpatialColumnName } from './spatial-appearance-admission.js';

const meshData = new WeakMap<GraphSpatialAppearance, GraphNodeMeshData>();
/** Internal owned geometry associated with an admitted appearance. */
export function graphSpatialNodeMeshData(appearance: GraphSpatialAppearance): GraphNodeMeshData | undefined { return meshData.get(appearance); }

/** Resolved spatial graph paint. All colors are interleaved sRGB RGBA in [0,1]. */
export interface GraphSpatialAppearance {
  /** Optional bounded triangle bodies in original node row order. Null keeps the ordinary glyph. */
  readonly nodeMeshes?: readonly (GraphNodeMesh | null)[];
  /** Node sizes remain diameters (CSS up to 1024, world up to 20,000,000); world mode preserves perspective scaling. */
  readonly sizeUnits?: 'css' | 'world';
  /** 0 circle, 1 square, 2 diamond. Squares and diamonds have the circle's area. */
  readonly nodeShapes?: Uint8Array;
  readonly nodeColors?: Float32Array;
  readonly expandable?: Uint8Array;
  readonly edgeColors?: Float32Array;
  /** CSS-pixel widths in [0,1000]; zero removes line, label, arrow and pick geometry. */
  readonly edgeWidths?: Float32Array;
  /** Signed world-space quadratic bow per edge, clamped to [-1,1]. Zero is straight; loops and dangling stubs ignore it. */
  readonly edgeCurvatures?: Float32Array;
  /** One CSS-pixel dash sequence per edge, each at most 32 entries; empty means solid. At most 65,534 authored distinct patterns. */
  readonly edgeDashes?: readonly (readonly number[])[];
  /** Dangling rows draw a non-pickable stub; their layout target must equal their source. */
  readonly dangling?: Uint8Array;
  readonly dimmedOpacity?: number;
  /** Painted text rows, 0..20,000. Defaults to the companion's bounded 256-label policy. */
  readonly labelLimit?: number;
}
/** Validates and copies all appearance columns before a live graph revision changes. */
export function admitGraphSpatialAppearance(value: GraphSpatialAppearance, nodes: number, edges: number, isCurrent?: () => boolean): GraphSpatialAppearance {
  if (value === null || typeof value !== 'object') throw new TypeError('Invalid graph spatial appearance');
  const bytes = (array: Uint8Array | undefined, count: number, name: GraphSpatialColumnName) => {
    if (array === undefined) return undefined;
    const checked = inspectTypedArray(array, ['Uint8Array']);
    if (!checked || checked.length !== count) throw new RangeError('Invalid graph appearance mask');
    const copy = copyTypedArray(checked);
    if (!copy.every((item) => isGraphSpatialMaskValue(name, item))) throw new RangeError('Invalid graph appearance mask');
    return copy;
  };
  const floats = (array: Float32Array | undefined, count: number, name: GraphSpatialColumnName) => {
    if (array === undefined) return undefined;
    const checked = inspectTypedArray(array, ['Float32Array']);
    if (!checked || checked.length !== count) throw new RangeError('Invalid graph appearance values');
    const copy = copyTypedArray(checked);
    if (!copy.every((item) => isGraphSpatialFloatValue(name, item))) throw new RangeError('Invalid graph appearance values');
    return copy;
  };
  // Signed curvature has its own admission rule; paint widths and colors stay nonnegative.
  const curvatureDescriptor = Object.getOwnPropertyDescriptor(value, 'edgeCurvatures');
  if (curvatureDescriptor && !('value' in curvatureDescriptor)) throw new TypeError('Invalid graph curvature column');
  const rawCurvatures: unknown = curvatureDescriptor?.value;
  let edgeCurvatures: Float32Array | undefined;
  if (rawCurvatures !== undefined) {
    const checkedCurvatures = inspectTypedArray(rawCurvatures, ['Float32Array']);
    if (!checkedCurvatures || checkedCurvatures.length !== edges) throw new RangeError('Invalid graph curvature values');
    const copiedCurvatures = copyTypedArray(checkedCurvatures);
    if (!copiedCurvatures.every(isGraphCurvatureValue)) throw new RangeError('Invalid graph curvature values');
    edgeCurvatures = copiedCurvatures.map(graphCurvatureValue);
  }
  const rawSizeUnits = value.sizeUnits, rawDimmedOpacity = value.dimmedOpacity;
  const sizeUnits = graphSpatialSizeUnits(rawSizeUnits);
  const labelLimit = graphSpatialLabelLimit(value.labelLimit);
  const dimmedOpacity = graphSpatialDimmedOpacity(rawDimmedOpacity);
  const rawEdgeDashes = value.edgeDashes;
  let edgeDashes: readonly (readonly number[])[] | undefined;
  if (rawEdgeDashes !== undefined) {
    if (!Array.isArray(rawEdgeDashes)) throw new RangeError('Invalid graph dash rows');
    const rows = rawEdgeDashes as readonly unknown[];
    if (rows.length !== edges) throw new RangeError('Invalid graph dash rows');
    const admitDash = createGraphDashAdmission(), owned = new Array<readonly number[]>(edges);
    // Indexed single reads into owned rows: iterators and getters cannot extend, repeat or change
    // a pattern between validation and the copy that fills the dash atlas.
    for (let row = 0; row < edges; row++) {
      const dash: unknown = rows[row];
      if (!Array.isArray(dash)) throw new RangeError('Invalid graph dash pattern');
      const values = dash as readonly unknown[], length = values.length;
      if (!Number.isSafeInteger(length) || length > GRAPH_DASH_LENGTH_LIMIT) throw new RangeError('Invalid graph dash pattern');
      const pattern = new Array<number>(length);
      for (let index = 0; index < length; index++) {
        const value = values[index];
        if (!isGraphDashValue(value)) throw new RangeError('Invalid graph dash pattern');
        pattern[index] = value as number;
      }
      admitDash(pattern); owned[row] = Object.freeze(pattern);
    }
    edgeDashes = owned;
  }
  const descriptor = Object.getOwnPropertyDescriptor(value, 'nodeMeshes');
  if (descriptor && !('value' in descriptor)) throw new TypeError('Invalid graph node meshes');
  const meshes = admitGraphNodeMeshes(descriptor?.value, nodes, isCurrent);
  const result: GraphSpatialAppearance = { ...(meshes ? { nodeMeshes: meshes.nodeMeshes } : {}), sizeUnits, dimmedOpacity, labelLimit, nodeShapes: bytes(value.nodeShapes, nodes, 'nodeShapes'), nodeColors: floats(value.nodeColors, nodes * 4, 'nodeColors'), expandable: bytes(value.expandable, nodes, 'expandable'), edgeColors: floats(value.edgeColors, edges * 4, 'edgeColors'), edgeWidths: floats(value.edgeWidths, edges, 'edgeWidths'), edgeCurvatures, dangling: bytes(value.dangling, edges, 'dangling'), edgeDashes };
  if (meshes) meshData.set(result, meshes);
  return result;
}

/** Explicit spatial glyph bounds keep derived loop coordinates finite in GPU attributes. */
export function validateGraphSpatialSizes(sizes: Float32Array | undefined, count: number, appearance: GraphSpatialAppearance): void {
  if (sizes === undefined) return;
  const limit = graphSpatialSizeLimit(appearance.sizeUnits);
  const checked = inspectTypedArray(sizes, ['Float32Array']);
  if (!checked || checked.length !== count || !sizes.every((size) => isGraphSpatialSizeValue(size, limit))) throw new RangeError('Graph spatial diameters exceed the supported range');
}
