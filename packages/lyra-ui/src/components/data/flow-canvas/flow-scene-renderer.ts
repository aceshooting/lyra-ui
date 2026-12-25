import { html, nothing, svg, type SVGTemplateResult, type TemplateResult } from 'lit';
import { guard } from 'lit/directives/guard.js';
import { ref } from 'lit/directives/ref.js';
import { repeat } from 'lit/directives/repeat.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { normalizeFlowStatusLabel } from '../../../internal/flow-model.js';
import type { LyraElement } from '../../../internal/lyra-element.js';
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { prefersReducedMotion } from '../../../internal/motion.js';
import { tag } from '../../../internal/prefix.js';
import type { LyraOrientation, LyraToolStatus } from '../../../internal/shared-unions.js';
import { styleMap } from '../../../internal/style-map.js';
import type { LyraVariant } from '../../../internal/variants.js';
import {
  flowEdgeLabelWidth,
  flowEdgePath,
  flowHandlePoint,
  type ResolvedFlowNode,
} from './flow-geometry.js';
import { renderFlowNodeCard } from './flow-node-card.js';
import type { FlowEdge, FlowNode, FlowRunDecoration, FlowRunDecorations } from './flow-types.js';

export function flowDecorationOf(
  decorations: FlowRunDecorations | null,
  id: string,
): Readonly<FlowRunDecoration> | undefined {
  return decorations && Object.hasOwn(decorations, id) ? decorations[id] : undefined;
}

function flowStatusTone(status: LyraToolStatus): LyraVariant {
  if (status === 'running') return 'brand';
  if (status === 'success') return 'success';
  if (status === 'error') return 'danger';
  if (status === 'denied') return 'warning';
  return 'neutral';
}

/** The state name a card shows for a decoration: the caller's own label or the built-in name. */
export function flowStatusName(decoration: Readonly<FlowRunDecoration>, localize: LyraElement['localize']): string {
  const own = normalizeFlowStatusLabel(decoration.statusLabel);
  if (own) return own;
  switch (decoration.status) {
    case 'pending': return localize('statusPending');
    case 'running': return localize('statusRunning');
    case 'success': return localize('statusSuccess');
    case 'error': return localize('statusError');
    case 'denied': return localize('statusDenied');
  }
}

export function flowNodeHeading(node: FlowNode): string {
  return normalizeLabel(node.data?.['label']) ?? node.id;
}

export interface FlowEdgesRenderOptions {
  readonly host: HTMLElement;
  readonly renderedEdges: readonly FlowEdge[];
  readonly resolvedById: ReadonlyMap<string, ResolvedFlowNode>;
  readonly edgeIndex: Map<string, number>;
  /** Whether edges are controls; otherwise each is a named image. */
  readonly selectable: boolean;
  readonly activeIndex: number;
  readonly selectedEdgeIds: readonly string[];
  readonly decorations: FlowRunDecorations | null;
  readonly orientation: LyraOrientation;
  readonly effectiveDirection: 'ltr' | 'rtl';
  readonly renderEpoch: number;
  readonly arrowMarkerIds: Readonly<Record<LyraVariant, string>>;
  readonly edgeWrappers: Map<string, SVGElement>;
  readonly isCurrent: () => boolean;
  readonly edgeAccessibleText: (edge: FlowEdge) => string;
  readonly onEdgeActivate: (edge: FlowEdge, additive: boolean) => void;
  readonly onItemFocus: (index: number) => void;
  readonly onItemKeyDown: (e: KeyboardEvent, index: number, activate: (additive: boolean) => void) => void;
}

/** Renders the culled SVG edge paths, hit areas, stubs, and labels. */
export function renderFlowEdges(options: FlowEdgesRenderOptions): SVGTemplateResult {
  const {
    host,
    renderedEdges,
    resolvedById,
    edgeIndex,
    selectable,
    activeIndex,
    selectedEdgeIds,
    decorations,
    orientation,
    effectiveDirection,
    renderEpoch,
    arrowMarkerIds,
    edgeWrappers,
    isCurrent,
    edgeAccessibleText,
    onEdgeActivate,
    onItemFocus,
    onItemKeyDown,
  } = options;
  const selectedEdges = new Set(selectedEdgeIds);
  const ownerWindow = host.ownerDocument?.defaultView;
  const reducedMotion = !ownerWindow || prefersReducedMotion(host);
  const counterMirrorLabels =
    orientation === 'horizontal' &&
    renderedEdges.some((edge) => normalizeLabel(edge.label) !== undefined) &&
    effectiveDirection === 'rtl';

  return svg`${repeat(
    renderedEdges,
    (edge) => edge.id,
    (edge) =>
      guard(
        [
          edge,
          resolvedById.get(edge.source),
          resolvedById.get(edge.target),
          edgeIndex,
          selectedEdges.has(edge.id),
          flowDecorationOf(decorations, edge.id),
          reducedMotion,
          counterMirrorLabels,
          renderEpoch,
        ],
        () => {
          const sourceResolved = resolvedById.get(edge.source);
          if (!sourceResolved) return nothing; // no position to draw from -- dropped entirely
          const targetResolved = resolvedById.get(edge.target);
          const sourcePt = flowHandlePoint(sourceResolved, 'output', edge.sourceHandle ?? 'out', orientation);
          if (!targetResolved) {
            const stubPt = { x: sourcePt.x + 14, y: sourcePt.y + 14 };
            return svg`<line
              part="stub"
              aria-hidden="true"
              x1=${sourcePt.x} y1=${sourcePt.y}
              x2=${stubPt.x} y2=${stubPt.y}
            ></line>`;
          }
          const targetPt = flowHandlePoint(targetResolved, 'input', edge.targetHandle ?? 'in', orientation);
          const midX = (sourcePt.x + targetPt.x) / 2;
          const midY = (sourcePt.y + targetPt.y) / 2;
          const labelWidth = flowEdgeLabelWidth(midX, midY, sourceResolved, targetResolved);
          const index = edgeIndex.get(edge.id) ?? 0;
          const active = activeIndex === index;
          const selected = selectedEdges.has(edge.id);
          const path = flowEdgePath(sourcePt, targetPt, orientation);
          const status = flowDecorationOf(decorations, edge.id)?.status;
          const tone = status ? flowStatusTone(status) : edge.tone ?? 'neutral';
          const label = normalizeLabel(edge.label);
          const activate = (e: MouseEvent): void => {
            if (isCurrent()) onEdgeActivate(edge, e.ctrlKey || e.metaKey);
          };

          return svg`<g data-edge-id=${edge.id} ${ref((element) => {
            if (element) edgeWrappers.set(edge.id, element as SVGElement);
            else edgeWrappers.delete(edge.id);
          })}>
            ${selectable
              ? svg`<path
                  part="edge-hit-area"
                  aria-hidden="true"
                  tabindex="-1"
                  d=${path}
                  @click=${activate}
                ></path>`
              : nothing}
            <path
              part="edge"
              role=${selectable ? 'button' : 'img'}
              tabindex=${selectable ? (active ? '0' : '-1') : nothing}
              aria-label=${edgeAccessibleText(edge)}
              aria-pressed=${selectable ? (selected ? 'true' : 'false') : nothing}
              data-selected=${selected ? '' : nothing}
              d=${path}
              marker-end="url(#${arrowMarkerIds[tone]})"
              data-tone=${tone}
              data-running=${status === 'running' && !reducedMotion ? '' : nothing}
              data-running-static=${status === 'running' && reducedMotion ? '' : nothing}
              @click=${selectable ? activate : nothing}
              @focus=${() => {
                if (selectable && isCurrent()) onItemFocus(index);
              }}
              @keydown=${(e: KeyboardEvent) =>
                selectable && isCurrent() &&
                onItemKeyDown(e, index, (additive) => {
                  if (isCurrent()) onEdgeActivate(edge, additive);
                })}
            ></path>
            ${label !== undefined
              ? svg`<g
                  aria-hidden="true"
                  part="edge-label"
                  x=${midX}
                  y=${midY}
                  transform=${counterMirrorLabels ? `translate(${2 * midX} 0) scale(-1 1)` : nothing}
                ><foreignObject x=${midX - labelWidth / 2} transform="translate(0 ${midY})" y="-1em" width=${labelWidth} height="1.25em">${html`<div class="edge-caption" title=${label}>${label}</div>`}</foreignObject></g>`
              : ''}
          </g>`;
        },
      ),
  )}`;
}

export interface FlowNodesRenderOptions {
  readonly host: HTMLElement;
  readonly renderedNodes: readonly FlowNode[];
  readonly resolvedById: ReadonlyMap<string, ResolvedFlowNode>;
  readonly nodeIndex: Map<string, number>;
  readonly activeIndex: number;
  readonly selectedNodeIds: readonly string[];
  readonly decorations: FlowRunDecorations | null;
  readonly orientation: LyraOrientation;
  readonly connectTargetId: string | undefined;
  readonly renderEpoch: number;
  readonly strings: LyraLocaleStrings;
  readonly isCurrent: () => boolean;
  readonly nodeAccessibleText: (node: FlowNode) => string;
  readonly bindNodeWrapper: (id: string, element: Element | undefined, released?: Element) => void;
  readonly onNodeClick: (e: MouseEvent, node: FlowNode) => void;
  readonly onNodePointerDown: (e: PointerEvent, node: FlowNode) => void;
  readonly onNodeContentKeyDown: (e: KeyboardEvent, nodeId: string) => void;
  readonly onNodeActivate: (node: FlowNode, additive: boolean) => void;
  readonly onItemFocus: (index: number) => void;
  readonly onItemKeyDown: (e: KeyboardEvent, index: number, activate: (additive: boolean) => void) => void;
}

/** Renders the culled HTML node wrappers, roving controls, and fallback cards. */
export function renderFlowNodes(options: FlowNodesRenderOptions): TemplateResult {
  const renderNode = flowNodeRenderer(options);
  return html`${repeat(options.renderedNodes, (node) => node.id, (node) => renderNode(node))}`;
}

/** Tracks a node's wrapper with a stable ref, so presentation changes do not detach its observer. */
function trackNodeWrapper(id: string, bind: FlowNodesRenderOptions['bindNodeWrapper']) {
  let bound: Element | undefined;
  return ref((element) => {
    if (element) bind(id, (bound = element));
    else bind(id, undefined, bound);
  });
}

/** Returns the template for one node. `list` places it in flow, without handles; `describedBy` is
 *  the id of the text that describes its control there. */
export function flowNodeRenderer(
  options: FlowNodesRenderOptions,
  list = false,
): (node: FlowNode, describedBy?: string) => unknown {
  const {
    host,
    resolvedById,
    nodeIndex,
    activeIndex,
    selectedNodeIds,
    decorations,
    orientation,
    connectTargetId,
    renderEpoch,
    strings,
    isCurrent,
    nodeAccessibleText,
    bindNodeWrapper,
    onNodeClick,
    onNodePointerDown,
    onNodeContentKeyDown,
    onNodeActivate,
    onItemFocus,
    onItemKeyDown,
  } = options;
  const selectedNodes = new Set(selectedNodeIds);
  const ownerRegistry = host.ownerDocument?.defaultView?.customElements;
  // An adopted canvas cannot share constructed sheets across realms. Use native markup
  // when the new document lacks the node definition, and the canonical tag for SSR.
  const canRenderFlowNode = !ownerRegistry || !!ownerRegistry.get(tag('flow-node'));

  return (node, describedBy) => {
    const nodeId = node.id;
    const resolved = list ? undefined : resolvedById.get(node.id)!;
    const index = nodeIndex.get(node.id) ?? 0;
    const active = activeIndex === index;
    const selected = selectedNodes.has(node.id);
    const heading = flowNodeHeading(node);
    const decoration = flowDecorationOf(decorations, node.id);
    return guard(
      [node, resolved, index, selected, decoration, orientation, connectTargetId === node.id, renderEpoch, describedBy],
      () => {
        const name = nodeAccessibleText(node);
        return html`<div
        part="node"
        data-node-id=${node.id}
        ${guard([nodeId], () => trackNodeWrapper(nodeId, bindNodeWrapper))}
        data-type=${node.type ?? nothing}
        data-connect-target=${node.id === connectTargetId ? '' : nothing}
        data-selected=${selected ? '' : nothing}
        role="group"
        aria-label=${name}
        aria-disabled=${node.disabled ? 'true' : nothing}
        style=${styleMap(resolved ? { transform: `translate(${resolved.x}px,${resolved.y}px)` } : {})}
        @click=${(e: MouseEvent) => {
          if (isCurrent()) onNodeClick(e, node);
        }}
        @pointerdown=${(e: PointerEvent) => {
          if (isCurrent()) onNodePointerDown(e, node);
        }}
        @keydown=${(e: KeyboardEvent) => {
          if (isCurrent()) onNodeContentKeyDown(e, node.id);
        }}
      >
        <button
          part="node-control"
          class="sr-only"
          type="button"
          ?disabled=${node.disabled === true}
          tabindex=${active ? '0' : '-1'}
          aria-label=${name}
          aria-pressed=${selected ? 'true' : 'false'}
          aria-describedby=${describedBy ?? nothing}
          @click=${(e: MouseEvent) => {
            e.stopPropagation();
            if (isCurrent()) onNodeActivate(node, e.ctrlKey || e.metaKey);
          }}
          @focus=${() => {
            if (isCurrent()) onItemFocus(index);
          }}
          @keydown=${(e: KeyboardEvent) =>
            isCurrent() &&
            onItemKeyDown(e, index, (additive) => {
              if (isCurrent()) onNodeActivate(node, additive);
            })}
        ></button>
        <slot name=${`node-${node.id}`}>
          ${renderFlowNodeCard({
            node,
            heading,
            orientation,
            selected,
            decoration,
            strings,
            canRenderFlowNode,
            handles: !list,
          })}
        </slot>
      </div>`;
      },
    );
  };
}
