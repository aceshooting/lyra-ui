import type { LyraFlowCanvas, FlowNode, FlowEdge } from '../src/components/lr-flow-canvas.js';
import { FLOW_PALETTE_MIME_TYPE } from '../src/components/lr-flow-canvas.js';

export function transformCoordinates(value: string): [number, number] {
  const match = value.match(/^translate\(([-\d.]+)px(?:,\s*([-\d.]+)px)?\)$/);
  return match ? [Number(match[1]), Number(match[2] ?? 0)] : [Number.NaN, Number.NaN];
}

// Compile-time only: proves the shared exported shapes used by later feature tests. Never executed.
export function _typeCheck(edge: FlowEdge): void {
  void edge.sourceHandle;
  void edge.targetHandle;
  void edge.tone;
}

export const nodes: FlowNode[] = [
  { id: 'a', position: { x: 0, y: 0 }, data: { label: 'Fetch' } },
  { id: 'b', position: { x: 200, y: 0 }, data: { label: 'Summarize' } },
];

export const edges: FlowEdge[] = [{ id: 'a-b', source: 'a', target: 'b', label: 'then' }];

export function nodeControl(el: LyraFlowCanvas, id?: string): HTMLButtonElement {
  if (id !== undefined) {
    const wrapper = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="node"][data-node-id]')]
      .find((candidate) => candidate.dataset['nodeId'] === id);
    return wrapper?.querySelector('[part="node-control"]') as HTMLButtonElement;
  }
  return el.shadowRoot!.querySelector('[part="node-control"]') as HTMLButtonElement;
}

export function defaultCard(el: LyraFlowCanvas, id: string): HTMLElement & {
  heading: string;
  status: string | null;
  progress: number | null;
  statusDetail: string;
  durationMs: number | null;
} {
  return el.shadowRoot!.querySelector(
    `[part="node"][data-node-id="${id}"] [data-flow-canvas-default-card]`,
  ) as HTMLElement & {
    heading: string;
    status: string | null;
    progress: number | null;
    statusDetail: string;
    durationMs: number | null;
  };
}

export function makeDropEvent(type: string, clientX: number, clientY: number): DragEvent {
  const dataTransfer = new DataTransfer();
  dataTransfer.setData(FLOW_PALETTE_MIME_TYPE, JSON.stringify({ type }));
  return new DragEvent('drop', { bubbles: true, cancelable: true, clientX, clientY, dataTransfer });
}
