import { finiteRange } from '../../../internal/numbers.js';
import { graphCurvePoint, normalizeGraphCurvature } from './graph-curvature.js';
import type { GraphComponentEngine } from './graph-engine-adapter.js';
import {
  graphLinkIdentity,
  ownGraphText,
  type LyraGraphCamera,
  type LyraGraphEdge,
  type LyraGraphPosition,
} from './graph-model.js';
import {
  projectSpatialPoint,
  selectedIds,
  spatialCanvasAllocation,
  type GraphBuiltin3dPaint,
  type SpatialHit,
  type SpatialViewport,
  type SpatialWorldNode,
} from './graph-spatial-camera.js';

export interface SpatialEngineLabelsInput {
  readonly engineSurface?: HTMLElement;
  readonly engine?: GraphComponentEngine;
  readonly hasColumnScene: boolean;
  readonly usingDefaultGl2: boolean;
  readonly world: readonly SpatialWorldNode[];
  readonly worldById: ReadonlyMap<string, SpatialWorldNode>;
  readonly nodeIndexById: ReadonlyMap<string, number>;
  readonly edges: readonly LyraGraphEdge[];
  readonly camera: LyraGraphCamera;
  readonly fittedDistance: number;
  readonly nodeLabels?: string;
  readonly withEdgeLabels: boolean;
  readonly edgeLabelMinZoom: number;
  readonly selectedNodeIds: readonly string[];
  readonly dimmedNodeIds: readonly string[];
  readonly dimmedEdgeIds: readonly string[];
  readonly focusNodeId: string | null;
  readonly hover?: SpatialHit;
  readonly paint: GraphBuiltin3dPaint;
  readonly size: SpatialViewport;
}

/** Paints projected 2D node and edge labels over a WebGL 3D graph canvas. */
export function drawSpatialEngineLabels(input: SpatialEngineLabelsInput): void {
  const canvas = input.engineSurface?.querySelector<HTMLCanvasElement>('[data-graph-labels]');
  const ctx = canvas?.getContext('2d');
  const engine = input.engine;
  if (!canvas || !ctx || !engine) return;
  if (input.hasColumnScene) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    return;
  }
  const { paint, size } = input;
  const allocation = spatialCanvasAllocation(canvas, size);
  const width = allocation.pixelWidth;
  const height = allocation.pixelHeight;
  // Resizing reallocates the backing store, so an unchanged size only clears it.
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  } else {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, width, height);
  }
  ctx.setTransform(allocation.scaleX, 0, 0, allocation.scaleY, 0, 0);
  ctx.font = `${paint.fontSize}px ${paint.font}`;
  ctx.fillStyle = paint.text;
  ctx.textBaseline = 'middle';
  ctx.globalAlpha = 1;
  const zoom = input.fittedDistance / input.camera.distance;
  if (input.nodeLabels !== 'none' && (input.nodeLabels === 'always' || zoom >= 0.5)) {
    // The projection places the label beyond the physical right edge of the node.
    ctx.textAlign = 'left';
    const dimmedNodes = selectedIds(input.dimmedNodeIds);
    const count = input.world.length;
    if (count <= 64) {
      for (let row = 0; row < count; row++) {
        const point = engine.project?.(row);
        const position = engine.positionOf?.(row);
        if (!point || !position) continue;
        const label = ownGraphText(input.world[row]!.node, 'label') ?? input.world[row]!.node.id;
        const id = input.world[row]!.node.id;
        const projected = projectSpatialPoint(position, input.camera, size);
        const radius = input.world[row]?.radius ?? 15;
        if (!projected || point.x < -512 || point.x > size.width || point.y < 0 || point.y > size.height) continue;
        ctx.globalAlpha = dimmedNodes.has(id) ? paint.dimmedOpacity : 1;
        if (paint.labelHalo) {
          ctx.strokeStyle = paint.labelHalo;
          ctx.lineWidth = 2;
          ctx.strokeText(label, point.x + radius * projected.scale + 4, point.y);
        }
        ctx.fillText(label, point.x + radius * projected.scale + 4, point.y);
      }
    } else {
      // Dense graphs bucket labels into 128px screen cells and cap total text draws per frame
      // so pan/zoom/hover never paint thousands of overlapping labels.
      const selectedNodes = selectedIds(input.selectedNodeIds);
      const focusId = input.focusNodeId;
      const hoverId = input.hover?.kind === 'node' ? input.hover.id : undefined;
      const cam = input.camera;
      const cy = Math.cos(cam.yaw);
      const sy = Math.sin(cam.yaw);
      const cp = Math.cos(cam.pitch);
      const sp = Math.sin(cam.pitch);
      const tx = cam.target.x;
      const ty = cam.target.y;
      const tz = cam.target.z;
      const dist = cam.distance;
      const near = Math.max(0.01, dist * 0.0001);
      const focalPx = size.height / (2 * Math.tan(Math.PI / 8));
      const halfW = size.width * 0.5;
      const halfH = size.height * 0.5;
      const useWorldCoords = input.usingDefaultGl2;
      const cellPx = 128;
      const buckets = new Map<number, { x: number; y: number; text: string; priority: number; dimmed: boolean }[]>();
      for (let row = 0; row < count; row++) {
        const entry = input.world[row]!;
        const pos = useWorldCoords ? entry.position : engine.positionOf?.(row);
        if (!pos) continue;
        const dx = pos.x - tx;
        const dy = pos.y - ty;
        const dz = pos.z - tz;
        const rx = cy * dx - sy * dz;
        const rz = sy * dx + cy * dz;
        const eyeZ = dist - (sp * dy + cp * rz);
        if (!(eyeZ >= near)) continue;
        const scale = focalPx / eyeZ;
        const px = halfW + rx * scale;
        const py = halfH + (cp * dy - sp * rz) * scale;
        if (px < -128 || px > size.width + 64 || py < -32 || py > size.height + 32) continue;
        const id = entry.node.id;
        const label = ownGraphText(entry.node, 'label') ?? id;
        const isSelected = selectedNodes.has(id);
        const isFocused = focusId === id;
        const isHovered = hoverId === id;
        const priority =
          (isSelected ? 1_000_000 : 0) +
          (isFocused ? 900_000 : 0) +
          (isHovered ? 500_000 : 0) +
          entry.radius;
        const cx = Math.floor(px / cellPx);
        const cyCell = Math.floor(py / cellPx);
        const bucketKey = (cx + 0x40000) * 0x80000 + (cyCell + 0x40000);
        let bucket = buckets.get(bucketKey);
        if (!bucket) {
          bucket = [];
          buckets.set(bucketKey, bucket);
        }
        const candidate = {
          x: px + entry.radius * scale + 4,
          y: py,
          text: label,
          priority,
          dimmed: !isSelected && !isFocused && !isHovered && dimmedNodes.has(id),
        };
        if (bucket.length < 2) {
          bucket.push(candidate);
          if (bucket.length === 2 && bucket[1]!.priority > bucket[0]!.priority) {
            const tmp = bucket[0]!;
            bucket[0] = bucket[1]!;
            bucket[1] = tmp;
          }
        } else if (priority > bucket[1]!.priority) {
          bucket[1] = candidate;
          if (bucket[1]!.priority > bucket[0]!.priority) {
            const tmp = bucket[0]!;
            bucket[0] = bucket[1]!;
            bucket[1] = tmp;
          }
        }
      }
      const winners: { x: number; y: number; text: string; priority: number; dimmed: boolean }[] = [];
      for (const bucket of buckets.values()) {
        for (let i = 0; i < bucket.length; i++) winners.push(bucket[i]!);
      }
      if (winners.length > 256) {
        winners.sort((a, b) => b.priority - a.priority);
        winners.length = 256;
      }
      if (paint.labelHalo) {
        ctx.strokeStyle = paint.labelHalo;
        ctx.lineWidth = 2;
      }
      for (let i = 0; i < winners.length; i++) {
        const item = winners[i]!;
        ctx.globalAlpha = item.dimmed ? paint.dimmedOpacity : 1;
        if (paint.labelHalo) ctx.strokeText(item.text, item.x, item.y);
        ctx.fillText(item.text, item.x, item.y);
      }
    }
  }
  if (!input.hasColumnScene && input.withEdgeLabels && zoom >= finiteRange(input.edgeLabelMinZoom, 0.6, 0.001, 1000)) {
    const dimmedEdges = selectedIds(input.dimmedEdgeIds);
    // Each endpoint is read from the engine once per frame, however many labeled edges share it.
    const positions = new Map<string, LyraGraphPosition | null | undefined>();
    const endpointPosition = (id: string): LyraGraphPosition | null | undefined => {
      if (positions.has(id)) return positions.get(id);
      const row = input.nodeIndexById.get(id);
      const pos = row !== undefined ? engine.positionOf?.(row) : undefined;
      positions.set(id, pos);
      return pos;
    };
    // Edge labels keep the direction-relative anchor; a retained context may still hold 'left'.
    ctx.textAlign = 'start';
    for (const edge of input.edges) {
      const label = ownGraphText(edge, 'label');
      if (!label || !paint.visibleEdges.has(graphLinkIdentity(edge))) continue;
      const a = endpointPosition(edge.source);
      const b = endpointPosition(edge.target);
      if (!a) continue;
      const radius = input.worldById.get(edge.source)?.radius ?? 15;
      const curvature = normalizeGraphCurvature(edge.curvature);
      const anchor =
        edge.source === edge.target
          ? { x: a.x, y: a.y - radius * 3.2, z: a.z }
          : b
            ? curvature !== 0
              ? graphCurvePoint(a, b, curvature, 0.5)
              : { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 }
            : { x: a.x + 14, y: a.y - 14, z: a.z };
      const point = projectSpatialPoint(anchor, input.camera, size);
      if (!point) continue;
      ctx.globalAlpha = dimmedEdges.has(graphLinkIdentity(edge)) ? paint.dimmedOpacity : 1;
      ctx.fillText(label, point.x, point.y - paint.fontSize);
    }
  }
  ctx.globalAlpha = 1;
}
