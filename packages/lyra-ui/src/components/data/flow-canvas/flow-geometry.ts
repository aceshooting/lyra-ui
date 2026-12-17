// Pure flow-canvas geometry: handle anchors, edge paths, edge-label widths and viewport bounds.
import { DEFAULT_FLOW_INPUTS, DEFAULT_FLOW_OUTPUTS } from '../../../internal/flow-model.js';
import type { LyraOrientation } from '../../../internal/shared-unions.js';
import type { FlowEdge, FlowNode } from './flow-types.js';
import type { FlowViewportBounds } from './flow-viewport-index.js';

const CONNECT_OFFSET_MIN = 24;
const CONNECT_OFFSET_MAX = 120;

export interface FlowPoint { readonly x: number; readonly y: number }

export interface ResolvedFlowNode {
  node: FlowNode;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Evenly distributes `count` handles along a `span`-px edge (index 0-based) — matches
 *  `justify-content: space-around` so `lr-flow-node`'s handle-column CSS lines up with this
 *  exactly. */
function handleOffset(count: number, index: number, span: number): number {
  return count <= 1 ? span / 2 : (span * (index + 0.5)) / count;
}

export function flowHandlePoint(
  resolved: ResolvedFlowNode,
  kind: 'input' | 'output',
  handleId: string,
  orientation: LyraOrientation,
): FlowPoint {
  const handles = kind === 'input' ? (resolved.node.inputs ?? DEFAULT_FLOW_INPUTS) : (resolved.node.outputs ?? DEFAULT_FLOW_OUTPUTS);
  const index = handles.findIndex((h) => h.id === handleId);
  const horizontal = orientation === 'horizontal';
  const edgeSpan = horizontal ? resolved.height : resolved.width;
  const offset = index >= 0 ? handleOffset(handles.length, index, edgeSpan) : edgeSpan / 2;
  if (horizontal) {
    const x = kind === 'input' ? resolved.x : resolved.x + resolved.width;
    return { x, y: resolved.y + offset };
  }
  const y = kind === 'input' ? resolved.y : resolved.y + resolved.height;
  return { x: resolved.x + offset, y };
}

export function flowEdgePath(sourcePt: FlowPoint, targetPt: FlowPoint, orientation: LyraOrientation): string {
  const dx = targetPt.x - sourcePt.x;
  const dy = targetPt.y - sourcePt.y;
  const distance = Math.hypot(dx, dy);
  const offset = Math.min(CONNECT_OFFSET_MAX, Math.max(CONNECT_OFFSET_MIN, distance / 2));
  const horizontal = orientation === 'horizontal';
  const c1x = sourcePt.x + (horizontal ? offset : 0);
  const c1y = sourcePt.y + (horizontal ? 0 : offset);
  const c2x = targetPt.x - (horizontal ? offset : 0);
  const c2y = targetPt.y - (horizontal ? 0 : offset);
  return `M ${sourcePt.x} ${sourcePt.y} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${targetPt.x} ${targetPt.y}`;
}

export function flowEdgeLabelWidth(x: number, y: number, source: ResolvedFlowNode, target: ResolvedFlowNode): number {
  let width = Math.max(source.width, target.width, Math.abs(source.x - target.x));
  for (const card of [source, target]) {
    if (y < card.y || y > card.y + card.height) continue;
    const clearance = Math.max(card.x - x, x - card.x - card.width, 0);
    width = Math.min(width, 2 * clearance);
  }
  return width;
}

export function flowNodeBounds(box: ResolvedFlowNode): FlowViewportBounds {
  return { left: box.x, top: box.y, right: box.x + box.width, bottom: box.y + box.height };
}

export function flowEdgeBounds(edge: FlowEdge, resolved: ReadonlyMap<string, ResolvedFlowNode>): FlowViewportBounds | undefined {
  const source = resolved.get(edge.source), target = resolved.get(edge.target);
  if (!source) return undefined;
  const end = target ?? source;
  return { left: Math.min(source.x, end.x) - CONNECT_OFFSET_MAX,
    top: Math.min(source.y, end.y) - CONNECT_OFFSET_MAX,
    right: Math.max(source.x + source.width, end.x + end.width) + CONNECT_OFFSET_MAX,
    bottom: Math.max(source.y + source.height, end.y + end.height) + CONNECT_OFFSET_MAX };
}

