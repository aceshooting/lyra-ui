// Renders the card a flow node shows when the author supplies none.
import { html, nothing, type TemplateResult } from 'lit';
import { DEFAULT_FLOW_INPUTS, DEFAULT_FLOW_OUTPUTS } from '../../../internal/flow-model.js';
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import type { LyraOrientation } from '../../../internal/shared-unions.js';
import type { FlowNode, FlowRunDecoration } from './flow-types.js';

function nodeTypePart(type: string | undefined): string | null {
  if (!type) return null;
  const normalized = type
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!normalized) return null;
  return `node-type-${/^\d/.test(normalized) ? `type-${normalized}` : normalized}`;
}

export interface FlowNodeCardInput {
  readonly node: FlowNode;
  readonly heading: string;
  readonly orientation: LyraOrientation;
  readonly selected: boolean;
  readonly decoration: Readonly<FlowRunDecoration> | undefined;
  readonly strings: LyraLocaleStrings;
  /** Whether `lr-flow-node` is defined in the owner document; otherwise native markup stands in. */
  readonly canRenderFlowNode: boolean;
  /** Whether the card draws its connection handles; the list presentation has no edges to join. */
  readonly handles: boolean;
}

export function renderFlowNodeCard(
  { node, heading, orientation, selected, decoration, strings, canRenderFlowNode, handles }: FlowNodeCardInput,
): TemplateResult {
  const description =
    typeof node.data?.['description'] === 'string' ? node.data['description'] : '';
  const typePart = nodeTypePart(node.type);
  const inputs = handles ? node.inputs ?? DEFAULT_FLOW_INPUTS : [];
  const outputs = handles ? node.outputs ?? DEFAULT_FLOW_OUTPUTS : [];
  return canRenderFlowNode
  ? html`<lr-flow-node
      part=${typePart ? `node-card ${typePart}` : 'node-card'}
      exportparts="base:node-card-base,card:node-card-surface,header:node-card-header,heading:node-card-heading,status:node-card-status,progress:node-card-progress,body:node-card-body,toolbar:node-card-toolbar,handle:node-card-handle,handle-input:node-card-handle-input,handle-output:node-card-handle-output"
      data-flow-canvas-default-card
      .strings=${strings}
      .nodeId=${node.id}
      .flowType=${node.type ?? ''}
      .heading=${heading}
      .orientation=${orientation}
      .status=${decoration?.status ?? null}
      .progress=${decoration?.progress ?? null}
      .statusDetail=${decoration?.detail ?? ''}
      .durationMs=${decoration?.durationMs ?? null}
      .statusVariant=${decoration?.statusVariant ?? ''}
      .statusLabel=${decoration?.statusLabel ?? ''}
      .selected=${selected}
      .inputs=${inputs}
      .outputs=${outputs}
    >${description ? html`<span>${description}</span>` : nothing}</lr-flow-node>`
  : html`<div
      part=${typePart
        ? `node-card node-card-surface ${typePart}`
        : 'node-card node-card-surface'}
      class="portable-node-card"
      data-flow-canvas-default-card
      data-node-type=${node.type ?? nothing}
    >
      <div class="portable-handles" data-kind="input">
        ${inputs.map(
          (handle) => html`<span
            part="node-card-handle node-card-handle-input"
            data-handle-kind="input"
            data-handle-id=${handle.id}
          ></span>`,
        )}
      </div>
      <div class="portable-node-content">
        <strong part="node-card-heading">${heading}</strong>
        ${description ? html`<span>${description}</span>` : nothing}
      </div>
      <div class="portable-handles" data-kind="output">
        ${outputs.map(
          (handle) => html`<span
            part="node-card-handle node-card-handle-output"
            data-handle-kind="output"
            data-handle-id=${handle.id}
          ></span>`,
        )}
      </div>
    </div>`;
}
