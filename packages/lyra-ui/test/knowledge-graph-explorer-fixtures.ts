import type { LyraKnowledgeGraphExplorer } from '../src/components/lr-knowledge-graph-explorer.js';
import type { LyraGraph, LyraGraphEdge, LyraGraphNode } from '../src/components/retrieval/graph/graph.class.js';
import { fixture, html, waitUntil } from '@open-wc/testing';
import type { LyraNodeTypeStyle } from '../src/internal/node-type-style.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../src/internal/announcer.js';

// d3-force's own timer runs on requestAnimationFrame -- Chromium throttles this heavily on a
// backgrounded tab, so tests that need the composed lr-graph to have actually rendered its
// [part="node"] circles (a direct-click test, a keyboard-activation test) give it generous
// headroom, matching graph.test.ts's own NODE_COUNT_TIMEOUT precedent.
export const NODE_COUNT_TIMEOUT = 5000;

export const nodes: LyraGraphNode[] = [
  { id: 'marie', label: 'Marie Curie', type: 'person' },
  { id: 'pierre', label: 'Pierre Curie', type: 'person' },
  { id: 'polonium', label: 'Polonium' },
];

export const links: LyraGraphEdge[] = [
  { source: 'marie', target: 'pierre', label: 'married_to' },
  { source: 'marie', target: 'polonium', label: 'discovered' },
];

// `[part="node"]` lives inside `<lr-graph>`'s own nested shadow root, not this component's --
// `querySelectorAll` never pierces a shadow boundary, so every lookup below resolves the
// `[part="graph"]` host element first, then queries *its* `shadowRoot`.
export function graphEl(el: LyraKnowledgeGraphExplorer): LyraGraph {
  return el.shadowRoot!.querySelector('[part="graph"]') as LyraGraph;
}

export function sinkElement(): HTMLElement | null {
  return document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`
  );
}

export function sinkTexts(): string[] {
  return Array.from(sinkElement()?.children ?? []).map(
    (child) => child.textContent ?? ''
  );
}

export const nodeTypes: LyraNodeTypeStyle[] = [{ id: 'person', label: 'Person' }];

export function graphNodeEls(el: LyraKnowledgeGraphExplorer): SVGElement[] {
  return Array.from(graphEl(el).shadowRoot!.querySelectorAll('[part="node"]'));
}

export async function settledFixture(): Promise<LyraKnowledgeGraphExplorer> {
  const el = (await fixture(html`
    <lr-knowledge-graph-explorer
      .nodes=${nodes}
      .edges=${links}
      .nodeTypes=${nodeTypes}
    ></lr-knowledge-graph-explorer>
  `)) as LyraKnowledgeGraphExplorer;
  await el.updateComplete;
  await waitUntil(() => graphNodeEls(el).length === nodes.length, undefined, {
    timeout: NODE_COUNT_TIMEOUT,
  });
  return el;
}
