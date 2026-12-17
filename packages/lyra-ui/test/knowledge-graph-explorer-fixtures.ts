import type { LyraKnowledgeGraphExplorer } from '../src/components/lr-knowledge-graph-explorer.js';
import type { LyraGraph, LyraGraphEdge, LyraGraphNode } from '../src/components/retrieval/graph/graph.class.js';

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
