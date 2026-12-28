import { fitOrbitCamera, type Lyra3dOrbitCamera } from '../core/orbit.js';
import type { GraphSpatialAppearance } from './spatial-appearance.js';

/**
 * @internal Expands `extent` (min x/y/z then max x/y/z) by the interior axis extrema of one curved edge
 * without allocating; callers bound the endpoints separately.
 */
export function accumulateSpatialCurveExtrema(ax: number, ay: number, az: number, bx: number, by: number, bz: number, curvature: number, extent: Float64Array): void {
  if (!curvature || (ax === bx && ay === by && az === bz)) return;
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const length = Math.hypot(dx, dy, dz);
  let nx: number, ny: number, nz: number;
  if (Math.abs(dx) <= Math.abs(dy) && Math.abs(dx) <= Math.abs(dz)) { nx = 0; ny = dz; nz = -dy; }
  else if (Math.abs(dy) <= Math.abs(dz)) { nx = -dz; ny = 0; nz = dx; }
  else { nx = dy; ny = -dx; nz = 0; }
  const normal = Math.hypot(nx, ny, nz), scale = normal > 0 ? 2 * curvature * length / normal : 0;
  const cx = (ax + bx) / 2 + nx * scale, cy = (ay + by) / 2 + ny * scale, cz = (az + bz) / 2 + nz * scale;
  for (let axis = 0; axis < 3; axis++) {
    const a = axis === 0 ? ax : axis === 1 ? ay : az, c = axis === 0 ? cx : axis === 1 ? cy : cz, b = axis === 0 ? bx : axis === 1 ? by : bz;
    const denominator = a - 2 * c + b, t = denominator === 0 ? 0 : (a - c) / denominator;
    if (!(t > 0 && t < 1)) continue;
    const u = 1 - t;
    const x = u * u * ax + 2 * u * t * cx + t * t * bx, y = u * u * ay + 2 * u * t * cy + t * t * by, z = u * u * az + 2 * u * t * cz + t * t * bz;
    extent[0] = Math.min(extent[0]!, x); extent[1] = Math.min(extent[1]!, y); extent[2] = Math.min(extent[2]!, z);
    extent[3] = Math.max(extent[3]!, x); extent[4] = Math.max(extent[4]!, y); extent[5] = Math.max(extent[5]!, z);
  }
}

interface GraphFitData {
  readonly nodeCount: number;
  readonly source: Uint32Array;
  readonly target: Uint32Array;
  readonly sizes?: Float32Array;
  readonly spatialAppearance?: Pick<GraphSpatialAppearance, 'sizeUnits' | 'edgeCurvatures' | 'dangling'>;
}
/** Frames every node, with its radius in world units, and every curved edge. Loops and stubs do not count. */
export function fitGraphCamera(
  data: GraphFitData | null | undefined,
  positions: ArrayLike<number>,
  pointSize: number,
  size: { readonly width: number; readonly height: number },
  padding?: number,
): Lyra3dOrbitCamera {
  // One scalar pass over nodes and curve extrema.
  const extent = new Float64Array([Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]);
  let curved = false;
  if (data) {
    const world = data.spatialAppearance?.sizeUnits === 'world', sizes = data.sizes;
    for (let row = 0; row < data.nodeCount; row++) {
      const x = positions[row * 3]!, y = positions[row * 3 + 1]!, z = positions[row * 3 + 2]!;
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
      const diameter = world ? sizes?.[row] ?? pointSize : 0, radius = Number.isFinite(diameter) ? Math.max(0, diameter / 2) : 0;
      extent[0] = Math.min(extent[0]!, x - radius); extent[1] = Math.min(extent[1]!, y - radius); extent[2] = Math.min(extent[2]!, z - radius);
      extent[3] = Math.max(extent[3]!, x + radius); extent[4] = Math.max(extent[4]!, y + radius); extent[5] = Math.max(extent[5]!, z + radius);
    }
    const appearance = data.spatialAppearance, curvatures = appearance?.edgeCurvatures;
    if (curvatures && extent[0]! <= extent[3]!) {
      for (let edge = 0; edge < data.source.length; edge++) {
        const curvature = curvatures[edge] ?? 0, source = data.source[edge]!, target = data.target[edge]!;
        if (!curvature || appearance.dangling?.[edge] || source === target || source >= data.nodeCount || target >= data.nodeCount) continue;
        curved = true;
        accumulateSpatialCurveExtrema(positions[source * 3]!, positions[source * 3 + 1]!, positions[source * 3 + 2]!,
          positions[target * 3]!, positions[target * 3 + 1]!, positions[target * 3 + 2]!, curvature, extent);
      }
    }
  }
  const bounds = extent[0]! <= extent[3]! ? { min: { x: extent[0]!, y: extent[1]!, z: extent[2]! }, max: { x: extent[3]!, y: extent[4]!, z: extent[5]! } } : null;
  return curved ? fitOrbitCamera(bounds, size, padding, undefined, { preserveDerivedBounds: true }) : fitOrbitCamera(bounds, size, padding);
}
