// Redraws the edges attached to a flow node while that node is being dragged.
import { flowEdgeLabelWidth, flowEdgePath, flowHandlePoint, type ResolvedFlowNode } from './flow-geometry.js';
import type { LyraOrientation } from '../../../internal/shared-unions.js';
import type { FlowEdge } from './flow-types.js';

/** One incident edge of the node being dragged, with its records and SVG elements resolved
 *  up-front -- see `buildDragEdgeRefs()`. */
export interface DragEdgeRef {
  edge: FlowEdge;
  /** Endpoint geometry resolved once when the drag starts: an unmeasured endpoint's fallback
   *  size reads computed style, which must not repeat on every pointermove. */
  sourceResolved: ResolvedFlowNode;
  targetResolved: ResolvedFlowNode;
  pathEl: SVGPathElement | null;
  labelEl: Element | null;
}

/** Moves the prefetched edges to follow `nodeId` at `x`, `y`. `mirrored` un-flips the labels of a canvas
 *  that horizontal RTL mirrors. */
export function moveFlowEdges(
  refs: readonly DragEdgeRef[],
  nodeId: string,
  x: number,
  y: number,
  orientation: LyraOrientation,
  mirrored: boolean,
): void {
  for (const { edge, sourceResolved: sourceStart, targetResolved: targetStart, pathEl, labelEl } of refs) {
    const sourceResolved = edge.source === nodeId ? { ...sourceStart, x, y } : sourceStart;
    const targetResolved = edge.target === nodeId ? { ...targetStart, x, y } : targetStart;
    const sourcePt = flowHandlePoint(sourceResolved, 'output', edge.sourceHandle ?? 'out', orientation);
    const targetPt = flowHandlePoint(targetResolved, 'input', edge.targetHandle ?? 'in', orientation);
    pathEl?.setAttribute('d', flowEdgePath(sourcePt, targetPt, orientation));
    if (labelEl) {
      const midX = (sourcePt.x + targetPt.x) / 2;
      labelEl.setAttribute('x', String(midX));
      const midY = (sourcePt.y + targetPt.y) / 2;
      labelEl.setAttribute('y', String(midY));
      const width = flowEdgeLabelWidth(midX, midY, sourceResolved, targetResolved);
      labelEl.firstElementChild?.setAttribute('x', String(midX - width / 2));
      labelEl.firstElementChild?.setAttribute('transform', `translate(0 ${midY})`);
      labelEl.firstElementChild?.setAttribute('width', String(width));
      if (mirrored) {
        labelEl.setAttribute('transform', `translate(${2 * midX} 0) scale(-1 1)`);
      } else {
        labelEl.removeAttribute('transform');
      }
    }
  }
}
