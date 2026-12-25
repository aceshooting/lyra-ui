// The layered list a small workflow shows instead of the pan/zoom surface.
import { html, nothing, type TemplateResult } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import { literalSetConverter } from '../../../internal/converters.js';
import { resolveCssTokenLength } from '../../../internal/css-token-length.js';
import { layeredLayout } from '../../../internal/layered-layout.js';
import { OwnedResizeObserver } from '../../../internal/owned-observer.js';
import type { FlowEdge, FlowNode } from './flow-types.js';

/** `canvas` always shows the pan/zoom surface, `list` always shows the layered list, and `auto`
 *  shows the list while the canvas is narrower than `--lr-flow-canvas-list-breakpoint`. */
export type FlowPresentation = 'canvas' | 'auto' | 'list';
export const FLOW_PRESENTATION = literalSetConverter<FlowPresentation>(['canvas', 'auto', 'list'], 'canvas');

const DEFAULT_LIST_BREAKPOINT = 480;

export interface FlowListEntry {
  readonly node: FlowNode;
  /** Whether this node opens a new layer: it runs after the nodes listed before it. */
  readonly startsLayer: boolean;
}

/** Every node in downstream order, layer by layer, with the canvas's own layering and cycle handling. */
export function flowListEntries(nodes: readonly FlowNode[], edges: readonly FlowEdge[]): readonly FlowListEntry[] {
  const { positions } = layeredLayout({
    nodes: nodes.map(({ id }) => ({ id, width: 1, height: 1 })),
    edges,
    options: { gapX: 1, gapY: 1, maxVirtualWaypoints: 0 },
  });
  const placed = nodes.map((node) => ({ node, at: positions.get(node.id)! }));
  placed.sort((a, b) => a.at.y - b.at.y || a.at.x - b.at.x);
  return placed.map(({ node, at }, index) => ({
    node,
    startsLayer: index === 0 || placed[index - 1]!.at.y !== at.y,
  }));
}

export interface FlowListRenderOptions {
  readonly entries: readonly FlowListEntry[];
  readonly label: string;
  readonly idPrefix: string;
  /** Visible text naming the nodes that lead to `node`, if any. */
  readonly relationText: (node: FlowNode) => string | undefined;
  readonly renderNode: (node: FlowNode, relationId: string | undefined) => unknown;
}

export function renderFlowList({ entries, label, idPrefix, relationText, renderNode }: FlowListRenderOptions): TemplateResult {
  const layers: { readonly entry: FlowListEntry; readonly index: number }[][] = [];
  entries.forEach((entry, index) => {
    if (entry.startsLayer) layers.push([]);
    layers.at(-1)!.push({ entry, index });
  });
  // Divisions with list roles: a layer wrapper inside an `ol` would be invalid content.
  return html`<div part="list" role="list" aria-label=${label}>
    ${layers.map((layer) => html`<div part="list-layer" role="none">
      ${repeat(layer, ({ entry }) => entry.node.id, ({ entry: { node, startsLayer }, index }) => {
        const relation = relationText(node);
        const relationId = relation === undefined ? undefined : `${idPrefix}-${index}`;
        return html`<div part="list-item" role="listitem" ?data-layer-start=${startsLayer}>
          ${relationId ? html`<span part="list-relation" id=${relationId}>${relation}</span>` : nothing}
          ${renderNode(node, relationId)}
        </div>`;
      })}
    </div>`)}
  </div>`;
}

/** Follows whether the canvas's own allocation is below its list breakpoint. */
export class FlowAllocation {
  readonly #observer: OwnedResizeObserver;

  constructor(private readonly host: HTMLElement, onResize: () => void) {
    this.#observer = new OwnedResizeObserver(host, onResize);
  }

  observe(active: boolean): void {
    if (active) this.#observer.observe(this.host);
    else this.#observer.clear();
  }

  /** `previous` is kept while the canvas has no measurable width, such as in a hidden tab. */
  isNarrow(previous: boolean): boolean {
    const view = this.host.ownerDocument?.defaultView;
    const width = view && this.host.isConnected ? this.host.clientWidth : 0;
    if (!view || !width) return previous;
    const style = view.getComputedStyle(this.host);
    const token = style.getPropertyValue('--lr-flow-canvas-list-breakpoint').trim() ||
      style.getPropertyValue('--lr-size-30rem').trim();
    return width < (resolveCssTokenLength(token, { host: this.host }) ?? DEFAULT_LIST_BREAKPOINT);
  }
}
