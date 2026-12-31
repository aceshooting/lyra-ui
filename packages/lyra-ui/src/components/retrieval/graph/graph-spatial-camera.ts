/** Lightweight spatial camera math, surface helpers, and shared 3D types used by both WebGL and builtin 3D views. */
import { finiteRange } from '../../../internal/numbers.js';
import { resolveBoundedCanvasAllocation } from '../../../internal/canvas.js';
import { layoutScale } from '../../../internal/layout-scale.js';
import { graphCurveExtrema, normalizeGraphCurvature } from './graph-curvature.js';
import { normalizeGraphCamera } from './graph-spatial-model.js';
import type { LyraGraphCamera, LyraGraphEdge, LyraGraphNode, LyraGraphPosition } from './graph-model.js';

const FIELD_OF_VIEW = Math.PI / 4;
const NO_POSITION: LyraGraphPosition = Object.freeze({ x: 0, y: 0, z: 0 });
/** Backing-store bounds shared by the builtin 3D canvas and the WebGL label overlay. */
const SPATIAL_CANVAS_MAX_DIMENSION = 8192;
const SPATIAL_CANVAS_MAX_PIXELS = 16_777_216;

export interface SpatialViewport { readonly width: number; readonly height: number }
export interface SpatialWorldNode {
  readonly node: LyraGraphNode;
  readonly position: LyraGraphPosition;
  readonly radius: number;
  readonly shape: 'circle' | 'square' | 'diamond';
}
export interface SpatialProjectedPoint { readonly x: number; readonly y: number; readonly depth: number; readonly scale: number }
export interface SpatialProjectedNode extends SpatialWorldNode, SpatialProjectedPoint { readonly screenRadius: number }
export interface SpatialSegment {
  readonly edge: LyraGraphEdge;
  readonly id: string;
  readonly a: SpatialProjectedPoint;
  readonly b: SpatialProjectedPoint;
  readonly depth: number;
  readonly last: boolean;
  readonly middle: boolean;
  readonly labelPoint?: SpatialProjectedPoint;
  readonly dangling: boolean;
  readonly offset: number;
  readonly arrowDirection?: { readonly x: number; readonly y: number };
  readonly curved?: boolean;
}
export type SpatialPrimitive = { readonly kind: 'node'; readonly value: SpatialProjectedNode; readonly depth: number } |
  { readonly kind: 'link'; readonly value: SpatialSegment; readonly depth: number };
export interface SpatialScene {
  readonly nodes: readonly SpatialProjectedNode[];
  readonly segments: readonly SpatialSegment[];
  readonly primitives: readonly SpatialPrimitive[];
}
export type SpatialHit = { readonly kind: 'node'; readonly id: string; readonly node: LyraGraphNode } |
  { readonly kind: 'link'; readonly id: string; readonly edge: LyraGraphEdge };

export interface GraphBuiltin3dPaint {
  readonly nodes: ReadonlyMap<string, string>;
  readonly edges: ReadonlyMap<string, string>;
  readonly visibleEdges: ReadonlySet<string>;
  readonly text: string;
  readonly labelHalo?: string;
  readonly selected: string;
  readonly font: string;
  readonly fontSize: number;
  readonly dimmedOpacity: number;
}

export interface GraphBuiltin3dFrame {
  readonly world: readonly SpatialWorldNode[];
  readonly edges: readonly LyraGraphEdge[];
  readonly camera: LyraGraphCamera;
  readonly viewport: SpatialViewport;
  readonly paint: GraphBuiltin3dPaint;
  readonly fittedDistance: number;
  readonly selectedNodeIds: readonly string[];
  readonly selectedEdgeIds: readonly string[];
  readonly dimmedNodeIds: readonly string[];
  readonly dimmedEdgeIds: readonly string[];
  readonly focusNodeId: string | null;
  readonly hover?: SpatialHit;
  readonly nodeLabels?: string;
  readonly withEdgeLabels: boolean;
  readonly edgeLabelMinZoom: number;
}

export function cameraPoint(point: LyraGraphPosition, camera: LyraGraphCamera): LyraGraphPosition {
  const dx = point.x - camera.target.x;
  const dy = point.y - camera.target.y;
  const dz = point.z - camera.target.z;
  const x = Math.cos(camera.yaw) * dx - Math.sin(camera.yaw) * dz;
  const z = Math.sin(camera.yaw) * dx + Math.cos(camera.yaw) * dz;
  return {
    x,
    y: Math.cos(camera.pitch) * dy - Math.sin(camera.pitch) * z,
    z: camera.distance - (Math.sin(camera.pitch) * dy + Math.cos(camera.pitch) * z),
  };
}

export function perspective(point: LyraGraphPosition, viewport: SpatialViewport): SpatialProjectedPoint {
  const scale = viewport.height / (2 * Math.tan(FIELD_OF_VIEW / 2) * point.z);
  return { x: viewport.width / 2 + point.x * scale, y: viewport.height / 2 + point.y * scale, depth: point.z, scale };
}

export function nearPlane(camera: LyraGraphCamera): number { return Math.max(0.01, camera.distance * 0.0001); }

export function projectSpatialPoint(point: LyraGraphPosition, camera: LyraGraphCamera, viewport: SpatialViewport): SpatialProjectedPoint | undefined {
  const transformed = cameraPoint(point, camera);
  return transformed.z < nearPlane(camera) ? undefined : perspective(transformed, viewport);
}

export function fittedGraphCamera(nodes: readonly SpatialWorldNode[], viewport: SpatialViewport, padding = 24, edges: readonly LyraGraphEdge[] = []): LyraGraphCamera {
  if (!nodes.length) return normalizeGraphCamera(undefined, { yaw: 0, pitch: 0, distance: 500, target: NO_POSITION });
  let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (const { position: p, radius } of nodes) {
    minX = Math.min(minX, p.x - radius); maxX = Math.max(maxX, p.x + radius);
    minY = Math.min(minY, p.y - radius); maxY = Math.max(maxY, p.y + radius);
    minZ = Math.min(minZ, p.z - radius); maxZ = Math.max(maxZ, p.z + radius);
  }
  let hasCurve = false;
  let byId: Map<string, SpatialWorldNode> | undefined;
  for (const edge of edges) {
    const curvature = normalizeGraphCurvature(edge.curvature);
    if (edge.source === edge.target || curvature === 0) continue;
    byId ??= new Map(nodes.map((node) => [node.node.id, node]));
    const a = byId.get(edge.source), b = byId.get(edge.target);
    if (!a || !b) continue;
    hasCurve = true;
    for (const p of graphCurveExtrema(a.position, b.position, curvature)) {
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
      minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
    }
  }
  let target = { x: (minX + maxX) / 2, y: (minY + maxY) / 2, z: (minZ + maxZ) / 2 };
  if (hasCurve) target = normalizeGraphCamera({ target }, { yaw: 0, pitch: 0, distance: 500, target: NO_POSITION }).target;
  const radius = hasCurve ? Math.max(1, Math.hypot(Math.max(Math.abs(maxX - target.x), Math.abs(minX - target.x)),
    Math.max(Math.abs(maxY - target.y), Math.abs(minY - target.y)), Math.max(Math.abs(maxZ - target.z), Math.abs(minZ - target.z)))) :
    Math.max(1, Math.hypot(maxX - minX, maxY - minY, maxZ - minZ) / 2);
  const safePadding = finiteRange(padding, 24, 0, Math.min(viewport.width, viewport.height) * 0.45);
  const aspect = Math.min((viewport.width - 2 * safePadding) / viewport.height, (viewport.height - 2 * safePadding) / viewport.height);
  const angle = Math.atan(Math.tan(FIELD_OF_VIEW / 2) * Math.max(0.01, aspect));
  return normalizeGraphCamera({ yaw: 0, pitch: 0, distance: radius / Math.sin(angle), target }, { yaw: 0, pitch: 0, distance: 500, target: NO_POSITION });
}

/** Move the orbit target along the camera's right/down basis, leaving its facing unchanged. */
export function panGraphCamera(camera: LyraGraphCamera, dx: number, dy: number, viewport: SpatialViewport, normalize = normalizeGraphCamera): LyraGraphCamera {
  const units = 2 * camera.distance * Math.tan(FIELD_OF_VIEW / 2) / viewport.height;
  const sy = Math.sin(camera.yaw), cy = Math.cos(camera.yaw), sp = Math.sin(camera.pitch), cp = Math.cos(camera.pitch);
  return normalize({
    ...camera,
    target: {
      x: camera.target.x - units * (cy * dx - sy * sp * dy),
      y: camera.target.y - units * cp * dy,
      z: camera.target.z - units * (-sy * dx - cy * sp * dy),
    },
  }, camera);
}

const positiveFinite = (value: number): boolean => Number.isFinite(value) && value > 0;

/**
 * Moves the camera to `distance` while keeping the target-plane point under `point` (layout pixels
 * of `viewport`) fixed on screen. When `point` is absent/invalid, at the viewport center, or the
 * normalized distance does not change, returns the distance-only camera without shifting `target`.
 */
export function zoomGraphCameraAt(
  camera: LyraGraphCamera,
  distance: number,
  point: { readonly x: number; readonly y: number } | undefined,
  viewport: SpatialViewport,
  normalize = normalizeGraphCamera,
): LyraGraphCamera {
  const zoomed = normalize({ ...camera, distance }, camera);
  if (
    !point ||
    !positiveFinite(camera.distance) ||
    !Number.isFinite(point.x) ||
    !Number.isFinite(point.y) ||
    !positiveFinite(viewport.width) ||
    !positiveFinite(viewport.height)
  ) {
    return zoomed;
  }
  const offsetX = point.x - viewport.width / 2;
  const offsetY = point.y - viewport.height / 2;
  const ratio = zoomed.distance / camera.distance;
  if ((offsetX === 0 && offsetY === 0) || !Number.isFinite(ratio) || ratio === 1) {
    return zoomed;
  }
  const shift = -(1 - ratio);
  const panned = panGraphCamera(camera, shift * offsetX, shift * offsetY, viewport, normalize);
  return normalize({ ...zoomed, target: panned.target }, zoomed);
}

/** The bounded backing store for a CSS-sized spatial 2D canvas at the device pixel ratio. */
export function spatialCanvasAllocation(canvas: HTMLCanvasElement, size: { readonly width: number; readonly height: number }) {
  return resolveBoundedCanvasAllocation({
    cssWidth: size.width,
    cssHeight: size.height,
    desiredScale: finiteRange(canvas.ownerDocument.defaultView?.devicePixelRatio ?? 1, 1, 1, 4),
    maxDimension: SPATIAL_CANVAS_MAX_DIMENSION,
    maxPixels: SPATIAL_CANVAS_MAX_PIXELS,
  });
}

const selectionSets = new WeakMap<readonly string[], ReadonlySet<string>>();
/** A frozen id list as a Set, built once per list; an unfrozen list may still change, so it is never cached. */
export function selectedIds(ids: readonly string[]): ReadonlySet<string> {
  if (!Object.isFrozen(ids)) return new Set(ids);
  let result = selectionSets.get(ids);
  if (!result) { result = new Set(ids); selectionSets.set(ids, result); }
  return result;
}

/** A viewport point as layout pixels of a spatial surface (the projection's space), dividing out
 *  any ancestor transform scale. Undefined for a surface with no rendered box. */
export function spatialSurfacePoint(surface: Element, clientX: number, clientY: number): { x: number; y: number } | undefined {
  const bounds = surface.getBoundingClientRect();
  if (!(bounds.width > 0) || !(bounds.height > 0)) return undefined;
  const scale = layoutScale(surface);
  return { x: (clientX - bounds.left) / scale.x, y: (clientY - bounds.top) / scale.y };
}
