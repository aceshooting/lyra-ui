// Leases the named slots of author-supplied node cards and pushes node state onto them.
import { devWarnOnce } from '../../../internal/dev-mode-attribute-warning.js';
import { attributeOf } from '../../../internal/safe-dom-read.js';
import { DEFAULT_FLOW_INPUTS, DEFAULT_FLOW_OUTPUTS } from '../../../internal/flow-model.js';
import type { LyraOrientation, LyraToolStatus } from '../../../internal/shared-unions.js';
import type { FlowHandle, FlowNode, FlowRunDecoration } from './flow-types.js';

const UNMATCHED_AUTHORED_CARD_WARNING = 'lyra-flow-canvas-unmatched-authored-card';

/** A consumer-authored card assigned to a node's generated named slot — a structural type, not an
 *  import of `LyraFlowNode`, so this module never depends on the `flow-node` component module load
 *  order. */
interface FlowNodeCardEl extends HTMLElement {
  nodeId: string;
  flowType: string;
  heading: string;
  orientation: LyraOrientation;
  status: LyraToolStatus | null;
  progress: number | null;
  statusDetail: string;
  durationMs: number | null;
  statusVariant: string;
  statusLabel: string;
  selected: boolean;
  inputs: readonly FlowHandle[];
  outputs: readonly FlowHandle[];
}

/** The author-owned slot value and the last lease value this canvas assigned to one direct card. */
interface AuthoredCardSlotLease {
  authoredSlot: string | null;
  appliedSlot: string | null;
  authorOwnsSlot: boolean;
}

/** What a card push reads. Each flag limits the push to properties that can have changed. */
export interface FlowCardPush {
  readonly nodes: readonly FlowNode[];
  readonly nodesChanged: boolean;
  /** Whether cards draw connection handles; `false` empties their inputs and outputs. */
  readonly handles: boolean;
  readonly decorationsChanged: boolean;
  readonly decorationOf: (id: string) => Readonly<FlowRunDecoration> | undefined;
  /** The orientation to push, or `undefined` when it is unchanged. */
  readonly orientation: LyraOrientation | undefined;
  /** The selection to push, or `undefined` when it is unchanged. */
  readonly selectedNodeIds: readonly string[] | undefined;
}

export class FlowAuthoredCards {
  private readonly leases = new Map<Element, AuthoredCardSlotLease>();

  constructor(private readonly host: Element) {}

  /** Leases the slot of every direct child whose `node-id` names a node, and releases the others. */
  sync(nodeIds: ReadonlyMap<string, unknown>): void {
    const adopted = new Set<Element>();
    for (const child of Array.from(this.host.children)) {
      const nodeId = attributeOf(child, 'node-id');
      if (nodeId && nodeIds.has(nodeId)) {
        this.lease(child, nodeId);
        adopted.add(child);
        continue;
      }
      this.release(child);
      if (nodeId) {
        devWarnOnce(
          UNMATCHED_AUTHORED_CARD_WARNING,
          '<lr-flow-canvas> has a direct child with a node-id that matches no node; it will not render.',
        );
      }
    }
    for (const child of [...this.leases.keys()]) {
      if (!adopted.has(child)) this.release(child);
    }
  }

  private lease(child: Element, nodeId: string): void {
    let lease = this.leases.get(child);
    if (!lease) {
      const slot = attributeOf(child, 'slot');
      lease = { authoredSlot: slot, appliedSlot: slot, authorOwnsSlot: false };
      this.leases.set(child, lease);
    }
    if (lease.authorOwnsSlot || attributeOf(child, 'slot') !== lease.appliedSlot) {
      lease.authorOwnsSlot = true;
      return;
    }
    const slot = `node-${nodeId}`;
    if (attributeOf(child, 'slot') !== slot) Element.prototype.setAttribute.call(child, 'slot', slot);
    lease.appliedSlot = attributeOf(child, 'slot');
  }

  private release(child: Element): void {
    const lease = this.leases.get(child);
    if (!lease) return;
    if (!lease.authorOwnsSlot && attributeOf(child, 'slot') === lease.appliedSlot) {
      if (lease.authoredSlot === null) Element.prototype.removeAttribute.call(child, 'slot');
      else Element.prototype.setAttribute.call(child, 'slot', lease.authoredSlot);
    }
    this.leases.delete(child);
  }

  restore(): void {
    for (const child of [...this.leases.keys()]) {
      this.release(child);
    }
  }

  /** Pushes changed node/selection/decoration state onto every currently leased direct card. A
   * card's property setter is consumer code, so one rejected projection cannot stop later cards. */
  push({ nodes, nodesChanged, handles, decorationsChanged, decorationOf, orientation, selectedNodeIds: selected }: FlowCardPush): void {
    const cardsByNodeId = new Map<string, FlowNodeCardEl>();
    for (const child of Array.from(this.host.children)) {
      const nodeId = attributeOf(child, 'node-id');
      if (nodeId && this.leases.has(child)) {
        cardsByNodeId.set(nodeId, child as FlowNodeCardEl);
      }
    }
    const selectedNodeIds = selected && new Set(selected);

    for (const node of nodes) {
      const card = cardsByNodeId.get(node.id);
      if (!card) continue;
      if (nodesChanged) {
        setCardProperties(card, {
          inputs: handles ? node.inputs ?? DEFAULT_FLOW_INPUTS : [],
          outputs: handles ? node.outputs ?? DEFAULT_FLOW_OUTPUTS : [],
          flowType: node.type ?? '',
        });
      }
      if (orientation) setCardProperties(card, { orientation });
      if (selectedNodeIds) setCardProperties(card, { selected: selectedNodeIds.has(node.id) });
      if (decorationsChanged) setCardProperties(card, flowDecorationProperties(decorationOf(node.id)));
    }
  }
}

/** The `lr-flow-node` properties a run decoration sets; an absent decoration resets them. */
function flowDecorationProperties(decoration: Readonly<FlowRunDecoration> | undefined) {
  return {
    status: decoration?.status ?? null,
    progress: decoration?.progress ?? null,
    statusDetail: decoration?.detail ?? '',
    durationMs: decoration?.durationMs ?? null,
    statusVariant: decoration?.statusVariant ?? '',
    statusLabel: decoration?.statusLabel ?? '',
  };
}

function setCardProperties(card: Element, values: Partial<FlowNodeCardEl>): void {
  for (const [property, value] of Object.entries(values)) {
    try {
      (card as unknown as Record<string, unknown>)[property] = value;
    } catch {
      // A consumer card can reject one optional projection without interrupting its siblings.
    }
  }
}
