// Computes positions for the flow nodes that declare none.
import { layeredLayout } from '../../../internal/layered-layout.js';
import type { LyraOrientation } from '../../../internal/shared-unions.js';
import type { FlowEdge, FlowNode } from './flow-types.js';

export interface FlowAutoLayoutInput {
  readonly nodes: readonly FlowNode[];
  readonly nodeIds: ReadonlyMap<string, unknown>;
  readonly edges: readonly FlowEdge[];
  readonly orientation: LyraOrientation;
  readonly nodeGap: number;
  readonly layerGap: number;
  readonly sizeOf: (id: string) => { readonly width: number; readonly height: number };
}

/** Lays out every node currently missing an explicit `position`, leaving explicitly-positioned
 *  nodes exactly as given (routed through as `fixedPositions` so the shared util lays out around
 *  them). A no-op when every node already has a `position`.
 *
 *  Axis mapping: `../../internal/layered-layout.ts` assigns coordinates top -> bottom (block
 *  axis), left -> right within a layer -- i.e. its `y` is the layer/downstream axis and its `x`
 *  is the in-layer sibling axis. `swap` below reconciles that frame with the canvas's: canvas
 *  `orientation="vertical"` (downstream = y) already matches the util's native frame directly,
 *  so only `orientation="horizontal"` (downstream = x) needs both axes swapped when talking to
 *  the util, and `gapX`/`gapY` are always passed as `nodeGap`/`layerGap` respectively (never
 *  swapped) since those map to the util's own fixed sibling/layer axes regardless of how the
 *  *result* is later remapped into canvas space. The util also returns raw box centers, whereas
 *  this canvas's own `position` convention (see `render()`'s `translate(x,y)` and
 *  `[part='node']`'s `inset-block-start/inline-start: 0`) is a top-left corner -- `sizeOf()`
 *  is used to convert between the two in both directions (`fixedPositions` in, the returned map
 *  out). Negative or larger-than-safe-integer centers stay caller-controlled/rendered but are
 *  omitted from the bounded layout utility's fixed-anchor input. */
export function flowAutoLayout(
  { nodes, nodeIds, edges, orientation, nodeGap, layerGap, sizeOf }: FlowAutoLayoutInput,
): { positions: Map<string, { x: number; y: number }>; truncated: boolean } {
  const swap = orientation === 'horizontal';
  const graphNodes = nodes.map((n) => {
    const size = sizeOf(n.id);
    return { id: n.id, width: swap ? size.height : size.width, height: swap ? size.width : size.height };
  });
  const graphEdges = edges
    .filter((e) => nodeIds.has(e.source) && nodeIds.has(e.target))
    .map((e) => ({ source: e.source, target: e.target }));
  const fixedPositions = new Map<string, { x: number; y: number }>();
  for (const n of nodes) {
    if (!n.position) continue;
    if (n.position.x < 0 || n.position.y < 0) continue;
    const size = sizeOf(n.id);
    const center = { x: n.position.x + size.width / 2, y: n.position.y + size.height / 2 };
    if (
      !Number.isSafeInteger(Math.trunc(center.x)) ||
      !Number.isSafeInteger(Math.trunc(center.y))
    ) continue;
    fixedPositions.set(n.id, swap ? { x: center.y, y: center.x } : center);
  }
  const result = layeredLayout({
    nodes: graphNodes,
    edges: graphEdges,
    options: { gapX: nodeGap, gapY: layerGap, fixedPositions },
  });
  const positions = new Map<string, { x: number; y: number }>();
  for (const n of nodes) {
    const raw = n.position ? undefined : result.positions.get(n.id);
    if (!raw) continue;
    const center = swap ? { x: raw.y, y: raw.x } : { x: raw.x, y: raw.y };
    const size = sizeOf(n.id);
    positions.set(n.id, { x: center.x - size.width / 2, y: center.y - size.height / 2 });
  }
  return { positions, truncated: result.truncated };
}
