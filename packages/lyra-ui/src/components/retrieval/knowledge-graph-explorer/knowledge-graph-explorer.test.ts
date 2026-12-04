import { expectLabelInName, reviewComponentLabels } from '../../../../test/reviewed-labels.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import {
  fixture,
  expect,
  html,
  oneEvent,
  waitUntil,
  aTimeout,
} from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-knowledge-graph-explorer.js';
import type {
  LyraKnowledgeGraphExplorer,
  LyraKnowledgeGraphExplorerEventMap,
} from '../../lr-knowledge-graph-explorer.js';
import type {
  LyraGraphCommunity,
  LyraGraph,
  LyraGraphEdge,
  LyraGraphNode,
} from '../graph/graph.class.js';
import { LyraGraph as LyraGraphElement } from '../graph/graph.class.js';
import type { LyraNodeTypeStyle } from '../../../internal/node-type-style.js';
import type { LyraGraphLegend } from '../graph-legend/graph-legend.class.js';
import type { LyraPopover } from '../../overlays/overlay/popover.class.js';
import type { LyraEntityCard } from '../entity-card/entity-card.class.js';
import type { LyraNeighborList } from '../neighbor-list/neighbor-list.class.js';
import type { LyraInput } from '../../forms/input/input.class.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';

function sinkElement(): HTMLElement | null {
  return document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`
  );
}

function sinkTexts(): string[] {
  return Array.from(sinkElement()?.children ?? []).map(
    (child) => child.textContent ?? ''
  );
}

// d3-force's own timer runs on requestAnimationFrame -- Chromium throttles this heavily on a
// backgrounded tab, so tests that need the composed lr-graph to have actually rendered its
// [part="node"] circles (a direct-click test, a keyboard-activation test) give it generous
// headroom, matching graph.test.ts's own NODE_COUNT_TIMEOUT precedent.
const NODE_COUNT_TIMEOUT = 5000;

const nodeTypes: LyraNodeTypeStyle[] = [{ id: 'person', label: 'Person' }];
const nodes: LyraGraphNode[] = [
  { id: 'marie', label: 'Marie Curie', type: 'person' },
  { id: 'pierre', label: 'Pierre Curie', type: 'person' },
  { id: 'polonium', label: 'Polonium' },
];
const links: LyraGraphEdge[] = [
  { source: 'marie', target: 'pierre', label: 'married_to' },
  { source: 'marie', target: 'polonium', label: 'discovered' },
];

// `[part="node"]` lives inside `<lr-graph>`'s own nested shadow root, not this component's --
// `querySelectorAll` never pierces a shadow boundary, so every lookup below resolves the
// `[part="graph"]` host element first, then queries *its* `shadowRoot`.
function graphEl(el: LyraKnowledgeGraphExplorer): LyraGraph {
  return el.shadowRoot!.querySelector('[part="graph"]') as LyraGraph;
}
/** The block size the explorer's own column math must hand the composed graph: its reservation
 *  minus every OTHER in-flow row and the flex gaps between them. Derived from the rendered rows,
 *  so it stays an independent check on the pane rather than a restatement of whatever the graph
 *  happened to measure. `.sr-only` live regions are absolutely positioned, so they are not flex
 *  items and consume neither height nor a gap. */
function expectedPaneHeight(el: LyraKnowledgeGraphExplorer): number {
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const pane = graphEl(el) as unknown as HTMLElement;
  const rows = (Array.from(base.children) as HTMLElement[]).filter(
    (row) => getComputedStyle(row).position !== 'absolute'
  );
  const chrome = rows
    .filter((row) => row !== pane)
    .reduce((sum, row) => sum + row.getBoundingClientRect().height, 0);
  const gap = parseFloat(getComputedStyle(base).rowGap) || 0;
  return base.clientHeight - chrome - gap * Math.max(0, rows.length - 1);
}

function graphNodeEls(el: LyraKnowledgeGraphExplorer): SVGElement[] {
  return Array.from(graphEl(el).shadowRoot!.querySelectorAll('[part="node"]'));
}

async function settledFixture(): Promise<LyraKnowledgeGraphExplorer> {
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

// Locale/numbering fixtures intentionally use English fallback text.
expectLocaleFallback('tr', [
  'graphExplorerLabel',
  'graphExplorerSearchPlaceholder',
  'fieldRequired',
  'graphLegendLabel',
  'loading',
  'popover',
  'graphDiagram',
  'graphNode',
  'graphItemAnnouncement',
  'graphDataList',
  'viewerSearchMatchCount',
  'graphExplorerSearchResultsLabel',
]);
describe('lr-knowledge-graph-explorer', () => {
  it('defaults to empty data, no selection/pins/path, renderer="svg"', async () => {
    const el = (await fixture(
      html`<lr-knowledge-graph-explorer></lr-knowledge-graph-explorer>`
    )) as LyraKnowledgeGraphExplorer;
    expect(el.nodes).to.deep.equal([]);
    expect(el.edges).to.deep.equal([]);
    expect(el.pinnedNodeIds).to.deep.equal([]);
    expect(el.path).to.deep.equal([]);
    expect(el.selectedNodeId).to.equal(null);
    expect(el.renderer).to.equal('svg');
    expect(el.label).to.be.undefined;
    expect(
      el
        .shadowRoot!.querySelector<HTMLElement>('[part="base"]')!
        .getAttribute('aria-label')
    ).to.equal('Knowledge graph explorer');
  });

  it('uses the same canvas-height token as the pre-upgrade reservation', async () => {
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        style="--lr-canvas-reserved-height: 275px"
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    expect(getComputedStyle(el).blockSize).to.equal('275px');
    expect(el.getBoundingClientRect().height).to.be.closeTo(275, 1);
  });

  it('sizes the composed graph from height, given the host has room to grow into (regression: height used to only size the composed graph viewBox)', async () => {
    // block-size (a physical CSS property, not the --lr-canvas-reserved-height custom property)
    // gives this host enough room without inheriting a reservation down into the composed
    // lr-graph, so the graph's own rendered size can only be coming from its forwarded height.
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        height="200"
        style="block-size: 500px"
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    await el.updateComplete;
    const graph = graphEl(el);
    await graph.updateComplete;
    expect(getComputedStyle(graph).blockSize).to.equal('200px');
  });

  it('updates the composed graph size when height changes after mount', async () => {
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        height="200"
        style="block-size: 500px"
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    await el.updateComplete;
    el.height = 320;
    await el.updateComplete;
    const graph = graphEl(el);
    await graph.updateComplete;
    expect(getComputedStyle(graph).blockSize).to.equal('320px');
  });

  it('lets an author-set --lr-canvas-reserved-height on the explorer host keep winning over height for the composed graph', async () => {
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        height="200"
        style="block-size: 500px; --lr-canvas-reserved-height: 275px"
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    await el.updateComplete;
    const graph = graphEl(el);
    await graph.updateComplete;
    expect(getComputedStyle(graph).blockSize).to.equal('275px');
  });

  it('keeps an explicitly empty label distinct from an omitted one', async () => {
    const el = (await fixture(
      html`<lr-knowledge-graph-explorer label=""></lr-knowledge-graph-explorer>`
    )) as LyraKnowledgeGraphExplorer;
    expect(el.label).to.equal('');
    expect(
      el
        .shadowRoot!.querySelector<HTMLElement>('[part="base"]')!
        .getAttribute('aria-label')
    ).to.equal('');
  });

  it('keeps exactly one root owner across explicit-empty and dynamic host naming', async () => {
    const el = (await fixture(
      html`<lr-knowledge-graph-explorer
        label="Research graph"
        aria-label=""
      ></lr-knowledge-graph-explorer>`
    )) as LyraKnowledgeGraphExplorer;
    const group = () =>
      el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;

    expect(el.hasAttribute('aria-label')).to.equal(true);
    expect(el.getAttribute('aria-label')).to.equal('');
    expect(group().getAttribute('aria-label')).to.equal('');
    expect(group().getAttribute('role')).to.equal('group');

    el.setAttribute('aria-label', 'Author graph explorer');
    await el.updateComplete;
    expect(el.getAttribute('aria-label')).to.equal('Author graph explorer');
    expect(group().getAttribute('aria-label')).to.equal(null);
    expect(group().getAttribute('role')).to.equal(null);

    el.removeAttribute('aria-label');
    await el.updateComplete;
    expect(el.getAttribute('aria-label')).to.equal(null);
    expect(group().getAttribute('aria-label')).to.equal('Research graph');
    expect(group().getAttribute('role')).to.equal('group');
  });

  it('registers composed custom elements before use', async () => {
    // Importing a *.class.js module alone never calls defineElement() -- only the barrel (*.js)
    // does; the path child is registered when path data first needs it.
    const el = await fixture<LyraKnowledgeGraphExplorer>(
      html`<lr-knowledge-graph-explorer></lr-knowledge-graph-explorer>`
    );
    expect(customElements.get('lr-path-strip') === undefined).to.equal(true);
    el.path = [{ kind: 'node', node: { id: 'a', label: 'A' } }];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('lr-path-strip') !== null).to.equal(true);
    for (const tag of [
      'lr-graph',
      'lr-graph-legend',
      'lr-entity-card',
      'lr-neighbor-list',
      'lr-path-strip',
      'lr-popover',
      'lr-input',
      'lr-chip',
      'lr-button',
    ]) {
      expect(customElements.get(tag), `${tag} should be registered`).to.exist;
    }
  });

  it('passes graph data straight through to the composed lr-graph', async () => {
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        .nodes=${nodes}
        .edges=${links}
        .nodeTypes=${nodeTypes}
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    await el.updateComplete;
    const graph = el.shadowRoot!.querySelector('[part="graph"]') as LyraGraph;
    expect(graph.nodes).to.deep.equal(nodes);
    expect(graph.edges).to.deep.equal(links);
    expect(graph.nodeTypes).to.deep.equal(nodeTypes);
  });

  it('wires the composed lr-graph-legend into hiddenTypes on both this component and lr-graph', async () => {
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        .nodes=${nodes}
        .edges=${links}
        .nodeTypes=${nodeTypes}
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    await el.updateComplete;
    const legend = el.shadowRoot!.querySelector(
      'lr-graph-legend'
    ) as LyraGraphLegend;
    const item = legend.shadowRoot!.querySelectorAll(
      '[part~="item"]'
    )[0] as HTMLButtonElement;
    item.click();
    await el.updateComplete;
    expect(el.hiddenTypes).to.deep.equal(['person']);
    const graph = el.shadowRoot!.querySelector('[part="graph"]') as LyraGraph;
    expect(graph.hiddenTypes).to.deep.equal(['person']);
  });

  it('accepts a preset query attribute, filtering from the very first render', async () => {
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        query="curie"
        .nodes=${nodes}
        .edges=${links}
        .nodeTypes=${nodeTypes}
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    await el.updateComplete;

    expect(el.query).to.equal('curie');
    expect(
      el.shadowRoot!.querySelectorAll('[part="search-result"]').length
    ).to.equal(2);
    const searchInput = el.shadowRoot!.querySelector(
      '[part="search"]'
    ) as LyraInput;
    expect(
      searchInput.value,
      'the preset query is reflected into the visible search box'
    ).to.equal('curie');
  });

  it('does not announce a preset query on the very first render, but still announces a later user-driven change', async () => {
    const before = sinkTexts().length;
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        query="polonium"
        .nodes=${nodes}
        .edges=${links}
        .nodeTypes=${nodeTypes}
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    await el.updateComplete;

    expect(
      sinkTexts().length,
      'mounting with a preset query must not announce -- there is no user action behind it'
    ).to.equal(before);

    const searchInput = el.shadowRoot!.querySelector(
      '[part="search"]'
    ) as LyraInput;
    const native = searchInput.shadowRoot!.querySelector(
      'input'
    ) as HTMLInputElement;
    native.value = 'curie';
    native.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;

    expect(
      sinkTexts().length,
      'a genuinely user-driven query change afterwards still announces'
    ).to.equal(before + 1);
    expect(sinkTexts().at(-1)).to.equal('2 matches');
  });

  it('emits lr-search-change with the new query and match count when the user types, and stays silent for a host assignment', async () => {
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        .nodes=${nodes}
        .edges=${links}
        .nodeTypes=${nodeTypes}
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    await el.updateComplete;

    const details: unknown[] = [];
    el.addEventListener('lr-search-change', (event) => {
      details.push(
        (event as LyraKnowledgeGraphExplorerEventMap['lr-search-change']).detail
      );
    });

    const searchInput = el.shadowRoot!.querySelector(
      '[part="search"]'
    ) as LyraInput;
    const native = searchInput.shadowRoot!.querySelector(
      'input'
    ) as HTMLInputElement;
    native.value = 'curie';
    native.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;

    expect(details).to.deep.equal([
      {
        // `query` is the canonical `LyraSearchChangeDetail` field name.
        query: 'curie',
        // Two nodes (marie, pierre) match "curie" -- the same live filter total the search-result
        // list and the search announcement already compute.
        matchCount: 2,
        // This component's matchingNodes() filters the full node set with no ceiling, so it can
        // never truncate.
        matchCountExact: true,
        activeIndex: -1,
      },
    ]);
    expect(
      el.query,
      'the component applies the query itself before announcing it'
    ).to.equal('curie');

    native.value = '';
    native.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    expect(
      details.at(-1),
      'clearing the query reports a zero match count, still exactly'
    ).to.deep.equal({
      query: '',
      matchCount: 0,
      matchCountExact: true,
      activeIndex: -1,
    });

    el.query = 'polonium';
    await el.updateComplete;
    expect(details.length, 'a direct host assignment stays silent').to.equal(2);
  });

  it('bounds the composed graph by an explicit host height instead of its own intrinsic aspect ratio', async () => {
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        style="block-size: 20rem"
        .nodes=${nodes}
        .edges=${links}
        .nodeTypes=${nodeTypes}
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    await el.updateComplete;

    const hostBox = el.getBoundingClientRect();
    const baseBox = el
      .shadowRoot!.querySelector('[part="base"]')!
      .getBoundingClientRect();
    const graphBox = graphEl(el).getBoundingClientRect();

    expect(hostBox.height, 'the fixture height applied').to.be.closeTo(320, 1);
    expect(
      baseBox.height,
      'the column fills its host rather than its content'
    ).to.be.closeTo(hostBox.height, 1);
    expect(
      graphBox.bottom - hostBox.bottom,
      'the graph does not bleed past the host box it was given'
    ).to.be.at.most(1);
    expect(
      graphBox.height,
      'and it takes the space the toolbar leaves over'
    ).to.be.greaterThan(100);
  });

  it('caps a tall legend instead of letting it starve the graph pane', async () => {
    // 100 entries, not fewer: the fixture body defaults to ~784px wide, wide enough that the
    // legend's own internal flex-wrap keeps a shorter list within a few rows -- it takes this
    // many entries for the wrapped legend to grow past the cap and visibly starve the graph pane
    // below at the default viewport width this suite runs under.
    const manyNodeTypes: LyraNodeTypeStyle[] = Array.from(
      { length: 100 },
      (_, i) => ({
        id: `type-${i}`,
        label: `Type ${i}`,
      })
    );
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        style="block-size: 30rem"
        .nodes=${nodes}
        .edges=${links}
        .nodeTypes=${manyNodeTypes}
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    await el.updateComplete;

    const legendBox = el
      .shadowRoot!.querySelector('[part="legend"]')!
      .getBoundingClientRect();
    const graphBox = graphEl(el).getBoundingClientRect();

    expect(
      legendBox.height,
      'the legend is capped, not floored at its full 100-entry content height'
    ).to.be.lessThan(250);
    expect(
      graphBox.height,
      'the graph pane keeps a usable amount of the host height'
    ).to.be.greaterThan(100);
  });

  it('uses its stable reserved block size when the host is left unsized', async () => {
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        .nodes=${nodes}
        .edges=${links}
        .nodeTypes=${nodeTypes}
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    await el.updateComplete;

    const expectedDefaultHeight =
      Number.parseFloat(getComputedStyle(document.documentElement).fontSize) *
      24;
    expect(
      el.getBoundingClientRect().height,
      'default host reservation'
    ).to.be.closeTo(expectedDefaultHeight, 2);
    expect(graphEl(el).getBoundingClientRect().height).to.be.greaterThan(100);
  });

  it('filters search matches, shows a no-matches state, and dims non-matching nodes/links on lr-graph', async () => {
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        .nodes=${nodes}
        .edges=${links}
        .nodeTypes=${nodeTypes}
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    await el.updateComplete;
    const searchInput = el.shadowRoot!.querySelector(
      '[part="search"]'
    ) as LyraInput;
    const native = searchInput.shadowRoot!.querySelector(
      'input'
    ) as HTMLInputElement;
    native.value = 'curie';
    native.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;

    const results = el.shadowRoot!.querySelectorAll('[part="search-result"]');
    expect(results.length).to.equal(2);
    const graph = el.shadowRoot!.querySelector('[part="graph"]') as LyraGraph;
    expect(graph.dimmedNodeIds).to.deep.equal(['polonium']);
    // polonium is dimmed, so both links touching it (married_to doesn't, discovered does) --
    // only "discovered" (marie->polonium) should dim; "married_to" (marie<->pierre) shouldn't.
    expect(graph.dimmedEdgeIds).to.deep.equal(['marie->polonium']);
    const searchMirror = el.shadowRoot!.querySelector(
      '[part="search-results"] + .sr-only'
    )!;
    expect(searchMirror.getAttribute('role')).to.equal(null);
    expect(searchMirror.getAttribute('aria-live')).to.equal(null);
    expect(searchMirror.getAttribute('aria-hidden')).to.equal('true');
    expect(sinkTexts().at(-1)).to.include('2');

    native.value = 'nonexistent';
    native.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    const emptyEl = el.shadowRoot!.querySelector('[part="search-empty"]');
    expect(emptyEl != null).to.equal(true);
    // `[part="search-empty"]` is a direct child of the `role="list"` `[part="search-results"]`
    // container, same as the real `[part="search-result"]` match rows -- every child of a list
    // role must itself carry role="listitem" (or a small allowed set) or the ARIA is invalid.
    expect(emptyEl!.getAttribute('role')).to.equal('listitem');
    expect(graph.dimmedNodeIds).to.deep.equal(['marie', 'pierre', 'polonium']);
    expect(graph.dimmedEdgeIds).to.deep.equal([
      'marie->pierre',
      'marie->polonium',
    ]);
  });

  it("excludes an unlabeled nonmatch while searching by another node's label", async () => {
    // The matching node has an id that does not contain the query, so the label path is used;
    // the unrelated unlabeled node must take the same path and safely contribute no match.
    const testNodes: LyraGraphNode[] = [
      { id: 'alpha', label: 'Needle' },
      { id: 'beta' },
    ];
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        .nodes=${testNodes}
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    const searchInput = el.shadowRoot!.querySelector(
      '[part="search"]'
    ) as LyraInput;
    const native = searchInput.shadowRoot!.querySelector(
      'input'
    ) as HTMLInputElement;
    native.value = 'needle';
    native.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;

    const resultLabels = Array.from(
      el.shadowRoot!.querySelectorAll('[part="search-result"] button')
    ).map((button) => button.textContent?.trim());
    expect(resultLabels).to.deep.equal(['Needle']);
  });

  it('ignores a non-string node label while retaining valid search matches', async () => {
    const el = await fixture<LyraKnowledgeGraphExplorer>(html`
      <lr-knowledge-graph-explorer></lr-knowledge-graph-explorer>
    `);
    (el as unknown as { nodes: unknown }).nodes = [
      { id: 'numeric', label: 42 },
      { id: 'valid', label: 'Needle' },
    ];
    await el.updateComplete;

    const input = el
      .shadowRoot!.querySelector<LyraInput>('[part="search"]')!
      .shadowRoot!.querySelector<HTMLInputElement>('input')!;
    input.value = 'needle';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;

    const resultLabels = Array.from(
      el.shadowRoot!.querySelectorAll('[part="search-result"] button')
    ).map((button) => button.textContent?.trim());
    expect(resultLabels).to.deep.equal(['Needle']);

    await waitUntil(() => graphNodeEls(el).length === 2, undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    const numericNode = graphNodeEls(el)[0]!;
    expect(numericNode.getAttribute('aria-label')).to.equal('numeric');
    expect(numericNode.querySelector('title')?.textContent).to.equal('numeric');
  });

  it('announces the very first search (empty query -> first non-empty query) to the live-region sink', async () => {
    // Regression guard for a suspected mounting-order/throttle gap: `syncAnnouncementSink()` runs
    // in `connectedCallback()` (before first render) and `willUpdate()`'s announce-on-query-
    // change branch is guarded by `changed.has('query')` -- neither should suppress the very
    // first transition from the default empty `query` to a real one. Asserts on the actual
    // DOM text content the sink appends, not merely that a method was invoked.
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        .nodes=${nodes}
        .edges=${links}
        .nodeTypes=${nodeTypes}
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    await el.updateComplete;
    const before = sinkTexts().length;

    const searchInput = el.shadowRoot!.querySelector(
      '[part="search"]'
    ) as LyraInput;
    const native = searchInput.shadowRoot!.querySelector(
      'input'
    ) as HTMLInputElement;
    native.value = 'curie';
    native.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;

    const after = sinkTexts();
    expect(
      after.length,
      'exactly one new message should have been appended to the sink'
    ).to.equal(before + 1);
    expect(after.at(-1)).to.equal('2 matches');
  });

  it('excludes hidden nodes from search and neighbor activation surfaces', async () => {
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        .nodes=${nodes}
        .edges=${links}
        .nodeTypes=${nodeTypes}
        .hiddenTypes=${['person']}
        .selectedNodeId=${'polonium'}
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    await el.updateComplete;

    const searchInput = el.shadowRoot!.querySelector(
      '[part="search"]'
    ) as LyraInput;
    searchInput.dispatchEvent(
      new CustomEvent('lr-input', {
        detail: { value: 'curie' },
        bubbles: true,
        composed: true,
      })
    );
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelectorAll('[part="search-result"]').length
    ).to.equal(0);

    const neighborList = el.shadowRoot!.querySelector(
      '[part="detail-card"] lr-neighbor-list'
    ) as LyraNeighborList;
    expect(neighborList.rows.length).to.equal(0);

    const selections: Array<string | null> = [];
    el.addEventListener('lr-selection-change', (event) => {
      selections.push(event.detail.selectedNodeId);
    });
    el.shadowRoot!.querySelector('[part="base"]')!.dispatchEvent(
      new CustomEvent('lr-entity-select', {
        detail: { entityId: 'marie' },
        bubbles: true,
        composed: true,
      })
    );
    await el.updateComplete;
    expect(el.selectedNodeId).to.equal('polonium');
    expect(selections).to.deep.equal([]);
  });

  it('types every documented bubbled child event in the explorer EventMap', () => {
    const events: [
      LyraKnowledgeGraphExplorerEventMap['lr-node-activate'],
      LyraKnowledgeGraphExplorerEventMap['lr-edge-activate'],
      LyraKnowledgeGraphExplorerEventMap['lr-node-expand'],
      LyraKnowledgeGraphExplorerEventMap['lr-community-activate'],
      LyraKnowledgeGraphExplorerEventMap['lr-relation-activate']
    ] = [
      new CustomEvent('lr-node-activate', {
        detail: { nodeId: 'a', x: 1, y: 2 },
      }),
      new CustomEvent('lr-edge-activate', {
        detail: { sourceNodeId: 'a', targetNodeId: 'b' },
      }),
      new CustomEvent('lr-node-expand', { detail: { nodeId: 'a' } }),
      new CustomEvent('lr-community-activate', {
        detail: { communityId: 'community' },
      }),
      new CustomEvent('lr-relation-activate', {
        detail: { relation: 'related_to', occurrenceIndex: 0 },
      }),
    ];
    expect(events.map((event) => event.type)).to.deep.equal([
      'lr-node-activate',
      'lr-edge-activate',
      'lr-node-expand',
      'lr-community-activate',
      'lr-relation-activate',
    ]);
  });

  it('case-folds graph search with the effective locale and localizes the match count', async () => {
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        lang="tr"
        .nodes=${[{ id: 'izmir', label: 'İzmir' }]}
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    const searchInput = el.shadowRoot!.querySelector(
      '[part="search"]'
    ) as LyraInput;
    searchInput.dispatchEvent(
      new CustomEvent('lr-input', {
        detail: { value: 'iz' },
        bubbles: true,
        composed: true,
      })
    );
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelectorAll('[part="search-result"]').length
    ).to.equal(1);
  });

  it("dims the selected node's neighborhood (nodes and links) once a node is selected", async () => {
    const el = await settledFixture();
    el.selectedNodeId = 'polonium';
    await el.updateComplete;
    const graph = el.shadowRoot!.querySelector('[part="graph"]') as LyraGraph;
    // polonium's only neighbor is marie -- pierre is outside the kept neighborhood.
    expect(graph.dimmedNodeIds).to.deep.equal(['pierre']);
    expect(graph.dimmedEdgeIds).to.deep.equal(['marie->pierre']);
  });

  it('highlight="none" forwards no dimming regardless of search/selection state', async () => {
    const el = await settledFixture();
    el.highlight = 'none';
    el.selectedNodeId = 'polonium';
    await el.updateComplete;
    const graph = el.shadowRoot!.querySelector('[part="graph"]') as LyraGraph;
    expect(graph.dimmedNodeIds).to.deep.equal([]);
    expect(graph.dimmedEdgeIds).to.deep.equal([]);
  });

  it('highlight="hover" dims by the hovered node\'s neighborhood when nothing is selected', async () => {
    const el = await settledFixture();
    el.highlight = 'hover';
    await el.updateComplete;
    const graph = el.shadowRoot!.querySelector('[part="graph"]') as LyraGraph;
    expect(graph.dimmedNodeIds).to.deep.equal([]);

    // polonium's (index 2) only neighbor is marie -- pierre sits outside that neighborhood, so
    // hovering polonium should dim exactly pierre.
    const poloniumNode = graphNodeEls(el)[2]!;
    poloniumNode.dispatchEvent(
      new MouseEvent('mouseenter', { bubbles: true, composed: true })
    );
    await el.updateComplete;
    expect(graph.dimmedNodeIds).to.deep.equal(['pierre']);

    poloniumNode.dispatchEvent(
      new MouseEvent('mouseleave', { bubbles: true, composed: true })
    );
    await el.updateComplete;
    expect(graph.dimmedNodeIds).to.deep.equal([]);
  });

  it('activating a search result focuses the node and opens the details popover with its entity card', async () => {
    const el = await settledFixture();
    const searchInput = el.shadowRoot!.querySelector(
      '[part="search"]'
    ) as LyraInput;
    const native = searchInput.shadowRoot!.querySelector(
      'input'
    ) as HTMLInputElement;
    native.value = 'polonium';
    native.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;

    const result = el.shadowRoot!.querySelector(
      '[part="search-result"] button'
    ) as HTMLButtonElement;
    result.click();
    await waitUntil(
      () =>
        (el.shadowRoot!.querySelector('[part="detail-popover"]') as LyraPopover)
          .open,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    expect(el.selectedNodeId).to.equal('polonium');
    const card = el.shadowRoot!.querySelector(
      '[part="detail-card"]'
    ) as LyraEntityCard;
    expect(card.entity?.id).to.equal('polonium');
  });

  it('emits one value-carrying selection change when a search result changes selection', async () => {
    const el = await settledFixture();
    const searchInput = el.shadowRoot!.querySelector(
      '[part="search"]'
    ) as LyraInput;
    searchInput.dispatchEvent(
      new CustomEvent('lr-input', {
        detail: { value: 'polonium' },
        bubbles: true,
        composed: true,
      })
    );
    await el.updateComplete;

    const events: CustomEvent[] = [];
    el.addEventListener('lr-selection-change', (event) =>
      events.push(event as CustomEvent)
    );
    (
      el.shadowRoot!.querySelector(
        '[part="search-result"] button'
      ) as HTMLButtonElement
    ).click();
    await waitUntil(() => events.length === 1, undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    await aTimeout(0);

    expect(events.length).to.equal(1);
    expect(events[0]!.detail).to.deep.equal({
      selectedNodeId: 'polonium',
      selectedNodeIds: ['polonium'],
      selectedEdgeIds: [],
    });
    expect(events[0]!.bubbles).to.be.true;
    expect(events[0]!.composed).to.be.true;
  });

  it('opens a valid initially-preset selected node after the graph mounts', async () => {
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        .nodes=${nodes}
        .edges=${links}
        .selectedNodeId=${'marie'}
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    const popover = el.shadowRoot!.querySelector(
      '[part="detail-popover"]'
    ) as LyraPopover;
    await waitUntil(() => popover.open, undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    expect(popover.accessibleLabel).to.equal('Marie Curie');
  });

  it('falls back to accessibleLabel over id for the popover name when label is absent', async () => {
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        .nodes=${[
          { id: 'marie', accessibleLabel: 'Marie Curie, chemist' },
          { id: 'pierre', label: 'Pierre Curie' },
        ]}
        .edges=${[]}
        .selectedNodeId=${'marie'}
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    const popover = el.shadowRoot!.querySelector(
      '[part="detail-popover"]'
    ) as LyraPopover;
    await waitUntil(() => popover.open, undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    expect(popover.accessibleLabel).to.equal('Marie Curie, chemist');
  });

  it('uses accessibleLabel over id in the rendered search-result text when label is absent', async () => {
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        .nodes=${[{ id: 'marie', accessibleLabel: 'Marie Curie, chemist' }]}
        .edges=${[]}
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    await el.updateComplete;
    await waitUntil(() => graphNodeEls(el).length === 1, undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    const searchInput = el.shadowRoot!.querySelector(
      '[part="search"]'
    ) as LyraInput;
    const native = searchInput.shadowRoot!.querySelector(
      'input'
    ) as HTMLInputElement;
    native.value = 'marie';
    native.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    const result = el.shadowRoot!.querySelector(
      '[part="search-result"] button'
    ) as HTMLButtonElement;
    expect(result.textContent?.trim()).to.equal('Marie Curie, chemist');
  });

  it('focuses and opens a valid selectedNodeId assigned after mount', async () => {
    const el = await settledFixture();
    el.selectedNodeId = 'polonium';
    await el.updateComplete;
    const popover = el.shadowRoot!.querySelector(
      '[part="detail-popover"]'
    ) as LyraPopover;
    await waitUntil(() => popover.open, undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    expect(popover.accessibleLabel).to.equal('Polonium');
  });

  it('fit() and resetView() drive the real lr-graph camera and focusNode() centers without selecting', async () => {
    const el = await settledFixture();
    const graph = graphEl(el);
    const originalFit = LyraGraphElement.prototype.fit;
    const fits: Array<{ host: unknown; options: { padding?: number } | undefined }> = [];
    LyraGraphElement.prototype.fit = function (this: LyraGraph, options) {
      fits.push({ host: this, options });
      return originalFit.call(this, options);
    };
    try {
      el.fit({ padding: 12 });
      el.resetView();
    } finally {
      LyraGraphElement.prototype.fit = originalFit;
    }
    expect(fits.length).to.equal(2);
    expect(fits.every((call) => call.host === graph)).to.equal(true);
    expect(fits.map((call) => call.options)).to.deep.equal([{ padding: 12 }, undefined]);

    expect(await el.focusNode('marie')).to.equal(true);
    expect(await el.focusNode('no-such-node')).to.equal(false);
    expect(el.selectedNodeId).to.equal(null);
    expect(
      el.shadowRoot!.querySelector('[part="detail-popover"]')?.hasAttribute('open') ?? false
    ).to.equal(false);
  });

  it('focusNode() resolves false for a node hidden by hiddenTypes', async () => {
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        .nodes=${nodes}
        .edges=${links}
        .nodeTypes=${nodeTypes}
        .hiddenTypes=${['person']}
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    await el.updateComplete;
    expect(await el.focusNode('marie')).to.equal(false);
    expect(await el.focusNode('polonium')).to.equal(true);
  });

  it('does not emit selection-change for host-driven selectedNodeId assignments', async () => {
    const el = await settledFixture();
    let eventCount = 0;
    el.addEventListener('lr-selection-change', () => eventCount++);

    el.selectedNodeId = 'polonium';
    await el.updateComplete;
    el.selectedNodeId = null;
    await el.updateComplete;

    expect(eventCount).to.equal(0);
  });

  it('normalizes a blank or whitespace selectedNodeId to no selection and closes the detail popover', async () => {
    const el = await settledFixture();
    el.selectedNodeId = 'polonium';
    await el.updateComplete;
    const popover = el.shadowRoot!.querySelector('[part="detail-popover"]') as LyraPopover;
    const graph = graphEl(el);
    expect(graph.dimmedNodeIds).to.deep.equal(['pierre']);
    let eventCount = 0;
    el.addEventListener('lr-selection-change', () => eventCount++);
    for (const blank of ['', '   ']) {
      el.selectedNodeId = blank;
      await el.updateComplete;
      expect(el.selectedNodeId, JSON.stringify(blank)).to.equal(null);
      expect(popover.open, JSON.stringify(blank)).to.equal(false);
      expect(graph.dimmedNodeIds, JSON.stringify(blank)).to.deep.equal([]);
    }
    expect(eventCount).to.equal(0);
  });

  it('does not revive stale property-driven selection work after an away-and-back supersession', async () => {
    const el = await settledFixture();
    const resolvers = new Map<string, (value: boolean) => void>();
    graphEl(el).focusNode = (id: string) =>
      new Promise<boolean>((resolve) => {
        resolvers.set(id, resolve);
      });
    el.selectedNodeId = 'marie';
    await el.updateComplete;
    await waitUntil(() => resolvers.has('marie'), undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    el.selectedNodeId = null;
    await el.updateComplete;
    el.selectedNodeId = 'polonium';
    await el.updateComplete;
    await waitUntil(() => resolvers.has('polonium'), undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    resolvers.get('marie')!(true);
    await aTimeout(0);
    const popover = el.shadowRoot!.querySelector(
      '[part="detail-popover"]'
    ) as LyraPopover;
    expect(popover.open).to.be.false;
    resolvers.get('polonium')!(true);
    await waitUntil(() => popover.open, undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    expect(popover.accessibleLabel).to.equal('Polonium');
  });

  it('does not let a stale async activation reopen details for an obsolete selection', async () => {
    const el = await settledFixture();
    const graph = graphEl(el);
    const resolvers = new Map<string, (value: boolean) => void>();
    graph.focusNode = (id: string) =>
      new Promise<boolean>((resolve) => {
        resolvers.set(id, resolve);
      });
    const activate = (
      el as unknown as { activateEntity(id: string): Promise<void> }
    ).activateEntity.bind(el);
    const first = activate('marie');
    const second = activate('polonium');
    resolvers.get('polonium')!(true);
    await second;
    const popover = el.shadowRoot!.querySelector(
      '[part="detail-popover"]'
    ) as LyraPopover;
    expect(popover.accessibleLabel).to.equal('Polonium');
    resolvers.get('marie')!(true);
    await first;
    expect(el.selectedNodeId).to.equal('polonium');
    expect(popover.accessibleLabel).to.equal('Polonium');
  });

  it('keeps details closed when graph focus rejects an invisible or unavailable node', async () => {
    const el = await settledFixture();
    graphEl(el).focusNode = async () => false;
    await (
      el as unknown as { activateEntity(id: string): Promise<void> }
    ).activateEntity('marie');
    expect(
      (el.shadowRoot!.querySelector('[part="detail-popover"]') as LyraPopover)
        .open
    ).to.be.false;
  });

  it('pins/unpins nodes, emits lr-pin-change, and reveals "Find path" only at exactly two pins', async () => {
    const el = await settledFixture();
    el.selectedNodeId = 'marie';
    await el.updateComplete;

    let listener = oneEvent(el, 'lr-pin-change');
    (
      el.shadowRoot!.querySelector(
        '[part="detail-card"] lr-button[slot="actions"]'
      ) as HTMLElement
    ).click();
    let event = await listener;
    expect(event.detail).to.deep.equal({ pinnedNodeIds: ['marie'] });
    expect(el.pinnedNodeIds).to.deep.equal(['marie']);
    expect(el.shadowRoot!.querySelector('[part="pinned"]')).to.exist;
    expect(sinkTexts().at(-1)).to.equal('Marie Curie pinned');
    const pinMirror = el.shadowRoot!.querySelector(
      '[part="pinned"] + .sr-only'
    )!;
    expect(pinMirror.getAttribute('role')).to.equal(null);
    expect(pinMirror.getAttribute('aria-live')).to.equal(null);
    expect(pinMirror.getAttribute('aria-hidden')).to.equal('true');
    // Only one pin so far -- no "Find path" action yet.
    const pinnedRow = () =>
      el.shadowRoot!.querySelector('[part="pinned"]') as HTMLElement;
    expect(pinnedRow().querySelectorAll('lr-button').length).to.equal(0);

    el.pinnedNodeIds = ['marie', 'pierre'];
    await el.updateComplete;
    const findPathButton = pinnedRow().querySelector(
      'lr-button'
    ) as HTMLElement;
    expect(findPathButton != null).to.equal(true);
    const pathListener = oneEvent(el, 'lr-path-request');
    findPathButton.click();
    const pathEvent = await pathListener;
    expect(pathEvent.detail).to.deep.equal({
      sourceNodeId: 'marie',
      targetNodeId: 'pierre',
    });

    listener = oneEvent(el, 'lr-pin-change');
    const chip = pinnedRow().querySelector('lr-chip') as HTMLElement;
    (
      chip.shadowRoot!.querySelector('[part="remove-button"]') as HTMLElement
    ).click();
    event = await listener;
    expect(event.detail.pinnedNodeIds).to.have.members(['pierre']);
  });

  it('routes deferred path loading and failure messages through the shared announcement sink', async () => {
    const el = await fixture<LyraKnowledgeGraphExplorer>(html`<lr-knowledge-graph-explorer
      .strings=${{ loading: 'Preparing route', statusError: 'Route unavailable' }}></lr-knowledge-graph-explorer>`);
    const probe = el as unknown as { loadOptionalPath(): Promise<void> };
    let rejectPath!: (reason: Error) => void;
    probe.loadOptionalPath = () => new Promise<void>((_resolve, reject) => { rejectPath = reject; });
    el.path = [{ kind: 'node', node: { id: 'marie', label: 'Marie Curie' } }];
    await waitUntil(() => el.shadowRoot!.querySelector('[part="path"]')?.textContent === 'Preparing route');
    expect(el.shadowRoot!.querySelector('[part="path"]')?.getAttribute('role')).to.equal(null);
    expect(sinkTexts().at(-1)).to.equal('Preparing route');
    rejectPath(new Error('unavailable'));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="path"]')?.textContent).to.equal('Route unavailable');
    expect(el.shadowRoot!.querySelector('[part="path"]')?.getAttribute('role')).to.equal(null);
    expect(sinkTexts().at(-1)).to.equal('Route unavailable');
  });

  it('releases and reacquires its shared announcement sink across disconnect and reconnect', async () => {
    const el = (await fixture(
      html`<lr-knowledge-graph-explorer></lr-knowledge-graph-explorer>`
    )) as LyraKnowledgeGraphExplorer;
    expect(sinkElement() !== null).to.be.true;
    el.remove();
    expect(sinkElement() === null).to.be.true;
    document.body.append(el);
    expect(sinkElement() !== null).to.be.true;
    el.remove();
    expect(sinkElement() === null).to.be.true;
  });

  it('settles skeleton frames on owner pagehide/adoption and resumes preset activation on reconnect', async () => {
    type ExplorerInternals = {
      activationGeneration: number;
      activatePresetWhenGraphReady(
        id: string,
        graph: LyraGraph,
        generation: number
      ): Promise<void>;
      activateEntity(id: string): Promise<void>;
    };
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        .nodes=${nodes}
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    await el.updateComplete;
    el.remove();
    const iframe = (await fixture(
      html`<iframe></iframe>`
    )) as HTMLIFrameElement;
    const frameDocument = iframe.contentDocument!;
    const frameWindow = iframe.contentWindow!;
    const originalMainRequest = window.requestAnimationFrame;
    const originalMainCancel = window.cancelAnimationFrame;
    const originalFrameRequest = frameWindow.requestAnimationFrame;
    const originalFrameCancel = frameWindow.cancelAnimationFrame;
    const mainFrames = new Map<number, FrameRequestCallback>();
    const frameFrames = new Map<number, FrameRequestCallback>();
    const frameCancellations: number[] = [];
    let mainHandle = 6600;
    let frameHandle = 7600;

    window.requestAnimationFrame = ((callback: FrameRequestCallback) => {
      const handle = ++mainHandle;
      mainFrames.set(handle, callback);
      return handle;
    }) as typeof window.requestAnimationFrame;
    window.cancelAnimationFrame = ((handle: number) => {
      mainFrames.delete(handle);
    }) as typeof window.cancelAnimationFrame;
    frameWindow.requestAnimationFrame = ((callback: FrameRequestCallback) => {
      const handle = ++frameHandle;
      frameFrames.set(handle, callback);
      return handle;
    }) as typeof frameWindow.requestAnimationFrame;
    frameWindow.cancelAnimationFrame = ((handle: number) => {
      frameCancellations.push(handle);
      frameFrames.delete(handle);
    }) as typeof frameWindow.cancelAnimationFrame;

    try {
      frameDocument.adoptNode(el);
      expect(
        frameFrames.size,
        'detached adoption must not start skeleton polling'
      ).to.equal(0);
      frameDocument.body.append(el);
      const internals = el as unknown as ExplorerInternals;
      Object.defineProperty(el, 'selectedNodeId', {
        configurable: true,
        writable: true,
        value: 'marie',
      });
      let activations = 0;
      internals.activateEntity = async () => {
        activations += 1;
      };
      const fakeGraph = {
        updateComplete: Promise.resolve(true),
        isConnected: true,
        shadowRoot: {
          querySelector: (selector: string) =>
            selector === 'lr-skeleton' ? ({} as Element) : null,
        },
      } as unknown as LyraGraph;
      const originalPresetActivation =
        internals.activatePresetWhenGraphReady.bind(el);

      const firstGeneration = ++internals.activationGeneration;
      const pagehidePending = originalPresetActivation(
        'marie',
        fakeGraph,
        firstGeneration
      );
      await Promise.resolve();
      await Promise.resolve();
      expect(
        mainFrames.size,
        'the parent window must not own an iframe skeleton frame'
      ).to.equal(0);
      expect(frameFrames.size).to.equal(1);
      const [pagehideHandle, pagehideStaleFrame] = Array.from(
        frameFrames.entries()
      )[0]!;

      frameWindow.dispatchEvent(new Event('pagehide'));
      expect(frameCancellations).to.include(pagehideHandle);
      const settledOnPagehide = await Promise.race([
        pagehidePending.then(() => true),
        // wait-reason: timeout guard inside a race; the race settles as soon as the pending wait resolves
        aTimeout(100).then(() => false),
      ]);
      expect(
        settledOnPagehide,
        'owner pagehide resolves the pending skeleton wait'
      ).to.be.true;
      pagehideStaleFrame(0);
      expect(activations, 'a page-hidden realm callback stays inert').to.equal(
        0
      );

      const secondGeneration = ++internals.activationGeneration;
      const adoptionPending = originalPresetActivation(
        'marie',
        fakeGraph,
        secondGeneration
      );
      await Promise.resolve();
      await Promise.resolve();
      expect(frameFrames.size).to.equal(1);
      const [adoptionHandle, adoptionStaleFrame] = Array.from(
        frameFrames.entries()
      )[0]!;

      document.adoptNode(el);
      expect(
        frameCancellations,
        'adoption cancels through the retained iframe owner'
      ).to.include(adoptionHandle);
      expect(
        mainFrames.size,
        'detached adoption must not re-arm preset activation'
      ).to.equal(0);
      const settledOnAdoption = await Promise.race([
        adoptionPending.then(() => true),
        // wait-reason: timeout guard inside a race; the race settles as soon as the pending wait resolves
        aTimeout(100).then(() => false),
      ]);
      expect(settledOnAdoption, 'adoption resolves the pending skeleton wait')
        .to.be.true;
      adoptionStaleFrame(0);
      expect(
        activations,
        'a canceled source-realm frame cannot activate the adopted explorer'
      ).to.equal(0);

      let reconnectActivations = 0;
      internals.activatePresetWhenGraphReady = async () => {
        reconnectActivations += 1;
      };
      document.body.append(el);
      expect(
        reconnectActivations,
        'reconnect resumes the selected preset in the destination'
      ).to.equal(1);
    } finally {
      el.remove();
      window.requestAnimationFrame = originalMainRequest;
      window.cancelAnimationFrame = originalMainCancel;
      frameWindow.requestAnimationFrame = originalFrameRequest;
      frameWindow.cancelAnimationFrame = originalFrameCancel;
      iframe.remove();
    }
  });

  it('uses the owner microtask and recognizes an iframe-realm graph node during direct activation', async () => {
    type ExplorerInteractionInternals = {
      activateEntity(id: string): Promise<void>;
      resolveDirectClickAnchor(event: MouseEvent): {
        x: number;
        y: number;
        width: number;
        height: number;
      };
    };
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        .nodes=${nodes}
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    await el.updateComplete;
    el.remove();
    const iframe = (await fixture(
      html`<iframe></iframe>`
    )) as HTMLIFrameElement;
    const frameDocument = iframe.contentDocument!;
    const frameWindow = iframe.contentWindow!;
    const originalQueueMicrotask = frameWindow.queueMicrotask;
    const ownerMicrotasks: VoidFunction[] = [];
    frameWindow.queueMicrotask = ((callback: VoidFunction) => {
      ownerMicrotasks.push(callback);
    }) as typeof frameWindow.queueMicrotask;

    try {
      frameDocument.body.append(frameDocument.adoptNode(el));
      const internals = el as unknown as ExplorerInteractionInternals;
      const foreignNode = frameDocument.createElementNS(
        'http://www.w3.org/2000/svg',
        'circle'
      );
      foreignNode.setAttribute('part', 'node');
      foreignNode.getBoundingClientRect = () =>
        ({ left: 10, top: 20, width: 30, height: 40 } as DOMRect);
      const anchor = internals.resolveDirectClickAnchor({
        clientX: 1,
        clientY: 2,
        composedPath: () => [foreignNode],
      } as unknown as MouseEvent);
      expect(anchor).to.deep.equal({ x: 25, y: 20, width: 30, height: 40 });

      let activations = 0;
      internals.activateEntity = async () => {
        activations += 1;
      };
      graphEl(el).dispatchEvent(
        new CustomEvent('lr-node-activate', {
          detail: { nodeId: 'marie', x: 0, y: 0 },
          bubbles: true,
          composed: true,
        })
      );
      expect(
        ownerMicrotasks.length,
        'the iframe window owns the keyboard fallback microtask'
      ).to.equal(1);

      document.adoptNode(el);
      ownerMicrotasks[0]!();
      expect(
        activations,
        'a queued source-realm fallback cannot activate after adoption'
      ).to.equal(0);
    } finally {
      el.remove();
      frameWindow.queueMicrotask = originalQueueMicrotask;
      iframe.remove();
    }
  });

  it('renders lr-path-strip only when path is non-empty', async () => {
    const el = (await fixture(
      html`<lr-knowledge-graph-explorer></lr-knowledge-graph-explorer>`
    )) as LyraKnowledgeGraphExplorer;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="path"]') == null).to.be.true;
    el.path = [{ kind: 'node', node: { id: 'marie', label: 'Marie Curie' } }];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="path"]')).to.exist;
  });

  it('a direct click on a rendered graph node opens the details popover anchored to that node', async () => {
    const el = await settledFixture();
    const circle = graphNodeEls(el)[0]!;
    circle.dispatchEvent(
      new MouseEvent('click', { bubbles: true, composed: true })
    );
    await waitUntil(
      () =>
        (el.shadowRoot!.querySelector('[part="detail-popover"]') as LyraPopover)
          .open,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    expect(el.selectedNodeId).to.equal('marie');
    const popup = (
      el.shadowRoot!.querySelector('[part="detail-popover"]') as LyraPopover
    ).shadowRoot!.querySelector('[part~="popup"]') as HTMLElement;
    // showAt() positions the popup as position:fixed with explicit left/top -- proves showAt() was
    // actually invoked with a resolved rect rather than the popover just toggling open with no
    // anchor. `place()`'s own positioning runs through an async computePosition() promise, one or
    // more ticks after `open` itself flips true, so wait for that specifically rather than assuming
    // it settled by the time `open` did.
    await waitUntil(() => popup.style.left !== '', undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    expect(popup.style.position).to.equal('fixed');
  });

  it('emits selection-change only once for a direct graph click and its fallback activation', async () => {
    const el = await settledFixture();
    const details: unknown[] = [];
    el.addEventListener('lr-selection-change', (event) => {
      details.push((event as CustomEvent).detail);
    });

    graphNodeEls(el)[0]!.dispatchEvent(
      new MouseEvent('click', { bubbles: true, composed: true })
    );
    await waitUntil(() => details.length === 1, undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    await aTimeout(0);

    expect(details).to.deep.equal([
      { selectedNodeId: 'marie', selectedNodeIds: ['marie'], selectedEdgeIds: [] },
    ]);
  });

  it("re-anchors the open popover from lr-graph's own lr-viewport-change, and stops once it closes", async () => {
    const el = await settledFixture();
    const circle = graphNodeEls(el)[0]!;
    circle.dispatchEvent(
      new MouseEvent('click', { bubbles: true, composed: true })
    );
    await waitUntil(
      () =>
        (el.shadowRoot!.querySelector('[part="detail-popover"]') as LyraPopover)
          .open,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    const popover = el.shadowRoot!.querySelector(
      '[part="detail-popover"]'
    ) as LyraPopover;
    const showAtCalls: unknown[] = [];
    const originalShowAt = popover.showAt.bind(popover);
    popover.showAt = ((rect: Parameters<LyraPopover['showAt']>[0]) => {
      showAtCalls.push(rect);
      return originalShowAt(rect);
    }) as typeof popover.showAt;

    // Re-anchors purely in response to lr-graph's own event -- this component schedules no
    // requestAnimationFrame loop of its own (see onGraphViewportChange's doc comment).
    const before = showAtCalls.length;
    graphEl(el).dispatchEvent(
      new CustomEvent('lr-viewport-change', { detail: { zoom: 1, x: 0, y: 0 } })
    );
    expect(showAtCalls.length).to.equal(before + 1);

    popover.open = false;
    const afterClose = showAtCalls.length;
    graphEl(el).dispatchEvent(
      new CustomEvent('lr-viewport-change', { detail: { zoom: 1, x: 0, y: 0 } })
    );
    expect(showAtCalls.length).to.equal(afterClose); // no re-anchor once the popover is closed
  });

  it('keyboard Enter activation on a graph node (no native click) still opens the details popover', async () => {
    const el = await settledFixture();
    const circle = graphNodeEls(el)[0]!;
    circle.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
    );
    await waitUntil(
      () =>
        (el.shadowRoot!.querySelector('[part="detail-popover"]') as LyraPopover)
          .open,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    expect(el.selectedNodeId).to.equal('marie');
  });

  it('lr-node-expand bubbles straight through from the composed lr-neighbor-list, unmodified', async () => {
    const el = await settledFixture();
    el.selectedNodeId = 'marie';
    await el.updateComplete;
    const neighborList = el.shadowRoot!.querySelector(
      '[part="detail-card"] lr-neighbor-list'
    ) as LyraNeighborList;
    const listener = oneEvent(el, 'lr-node-expand');
    neighborList.dispatchEvent(
      new CustomEvent('lr-node-expand', {
        detail: { nodeId: 'pierre' },
        bubbles: true,
        composed: true,
      })
    );
    const event = await listener;
    expect(event.detail).to.deep.equal({ nodeId: 'pierre' });
  });

  it('closing the details popover clears the current selection', async () => {
    const el = await settledFixture();
    el.selectedNodeId = 'marie';
    await el.updateComplete;
    const popover = el.shadowRoot!.querySelector(
      '[part="detail-popover"]'
    ) as LyraPopover;
    popover.showAt({ x: 10, y: 10 });
    await el.updateComplete;
    const selectionChange = oneEvent(el, 'lr-selection-change');
    popover.open = false;
    await el.updateComplete;
    expect(el.selectedNodeId).to.equal(null);
    expect((await selectionChange).detail).to.deep.equal({
      selectedNodeId: null,
      selectedNodeIds: [],
      selectedEdgeIds: [],
    });
  });

  it('localizes the pinned-heading text via this.localize() when .strings overrides graphExplorerPinnedHeading', async () => {
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        .strings=${{ graphExplorerPinnedHeading: 'Épinglé' }}
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    el.pinnedNodeIds = ['marie'];
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[part="pinned-heading"]')!.textContent
    ).to.equal('Épinglé');
  });

  it('renders correctly under dir="rtl" and stays accessible', async () => {
    const wrapper = (await fixture(html`
      <div dir="rtl">
        <lr-knowledge-graph-explorer
          .nodes=${nodes}
          .edges=${links}
          .nodeTypes=${nodeTypes}
        ></lr-knowledge-graph-explorer>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector(
      'lr-knowledge-graph-explorer'
    ) as LyraKnowledgeGraphExplorer;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="base"]')).to.exist;
    await expect(el).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
    await expectLabelInName(el, reviewComponentLabels(
      el, 'lr-neighbor-list', '[part="node-label"]', 'span:not([part])',
      'The entity name labels its action; relation, direction, type and degree describe the neighbor.',
    ));
  });

  it('shrinks to a 320px allocation without horizontal overflow', async () => {
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        style="inline-size: 320px; max-inline-size: 100%;"
        .nodes=${nodes}
        .edges=${links}
        .nodeTypes=${nodeTypes}
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.scrollWidth).to.be.at.most(el.clientWidth + 1);
  });

  it('is accessible with search results, a pinned node, a path, and an open details popover', async () => {
    const el = await settledFixture();
    el.pinnedNodeIds = ['marie'];
    el.path = [
      { kind: 'node', node: { id: 'marie', label: 'Marie Curie' } },
      { kind: 'edge', relation: 'discovered' },
      { kind: 'node', node: { id: 'polonium', label: 'Polonium' } },
    ];
    await el.updateComplete;
    const searchInput = el.shadowRoot!.querySelector(
      '[part="search"]'
    ) as LyraInput;
    const native = searchInput.shadowRoot!.querySelector(
      'input'
    ) as HTMLInputElement;
    native.value = 'curie';
    native.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    const circle = graphNodeEls(el)[0]!;
    circle.dispatchEvent(
      new MouseEvent('click', { bubbles: true, composed: true })
    );
    const popover = el.shadowRoot!.querySelector(
      '[part="detail-popover"]'
    ) as LyraPopover;
    await waitUntil(() => popover.open, undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    await aTimeout(0);
    // `open` becoming true only starts the popover's own WAAPI fade (animateRegistered() on its
    // internal `[part~="popup"]`); neither `waitUntil` nor the settling `aTimeout(0)` waits for it
    // to finish. Left running, axe's color-contrast check factors in the popup's current
    // (transitional) opacity, so sampling mid-fade blends its text and background toward each
    // other and reports a false "serious" violation. Finishing it outright matches the idiom
    // overlay.test.ts already uses for this same kind of reveal animation.
    popover.shadowRoot
      ?.querySelector('[part~="popup"]')
      ?.getAnimations()
      .forEach((animation) => animation.finish());
    await expect(el).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
    await expectLabelInName(el, reviewComponentLabels(
      el, 'lr-neighbor-list', '[part="node-label"]', 'span:not([part])',
      'The entity name labels its action; relation, direction, type and degree describe the neighbor.',
    ));
  });

  it('renders detail-body and detail-actions slot content additively alongside the default card body/actions', async () => {
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        .nodes=${nodes}
        .edges=${links}
        .selectedNodeId=${'marie'}
      >
        <span slot="detail-body" id="extra-body">Extra body</span>
        <button slot="detail-actions" id="extra-action" type="button">
          Extra action
        </button>
      </lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    const popover = el.shadowRoot!.querySelector(
      '[part="detail-popover"]'
    ) as LyraPopover;
    await waitUntil(() => popover.open, undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });

    // The default content is still present -- these two slots are additive, not a replacement.
    expect(el.shadowRoot!.querySelector('[part="detail-card"]')).to.exist;
    expect(el.shadowRoot!.querySelector('lr-neighbor-list')).to.exist;
    expect(
      el.shadowRoot!.querySelector('lr-button[slot="actions"]')
    ).to.exist;

    const extraBody = el.querySelector('#extra-body') as HTMLElement;
    const extraAction = el.querySelector('#extra-action') as HTMLElement;
    expect(extraBody.assignedSlot?.getAttribute('name')).to.equal(
      'detail-body'
    );
    expect(extraAction.assignedSlot?.getAttribute('name')).to.equal(
      'detail-actions'
    );
  });

  it('is accessible with detail-body and detail-actions slot content in the open details popover', async () => {
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        .nodes=${nodes}
        .edges=${links}
        .nodeTypes=${nodeTypes}
        .selectedNodeId=${'marie'}
      >
        <p slot="detail-body">Extra detail body copy.</p>
        <button slot="detail-actions" type="button">Extra action</button>
      </lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    const popover = el.shadowRoot!.querySelector(
      '[part="detail-popover"]'
    ) as LyraPopover;
    await waitUntil(() => popover.open, undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    await aTimeout(0);
    // Finish the popover's own reveal fade before sampling colors -- see the identical comment on
    // the "is accessible with search results..." test above.
    popover.shadowRoot
      ?.querySelector('[part~="popup"]')
      ?.getAnimations()
      .forEach((animation) => animation.finish());
    await expect(el).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
    await expectLabelInName(el, reviewComponentLabels(
      el, 'lr-neighbor-list', '[part="node-label"]', 'span:not([part])',
      'The entity name labels its action; relation, direction, type and degree describe the neighbor.',
    ));
  });

  it('clears a dangling selection and force-closes the popover when the selected node disappears from nodes', async () => {
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        .nodes=${nodes}
        .edges=${links}
        .nodeTypes=${nodeTypes}
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    await el.updateComplete;
    el.selectedNodeId = 'marie';
    await el.updateComplete;
    const popover = el.shadowRoot!.querySelector(
      '[part="detail-popover"]'
    ) as LyraPopover;
    popover.showAt({ x: 10, y: 10 });
    await el.updateComplete;
    expect(popover.open).to.be.true;

    // marie disappears from `nodes` -- the selection would otherwise dangle, pointing the open
    // popover at an entity that no longer exists.
    const selectionChange = oneEvent(el, 'lr-selection-change');
    el.nodes = nodes.filter((n) => n.id !== 'marie');
    await el.updateComplete;
    expect(el.selectedNodeId).to.equal(null);
    expect(popover.open).to.be.false;
    expect((await selectionChange).detail).to.deep.equal({
      selectedNodeId: null,
      selectedNodeIds: [],
      selectedEdgeIds: [],
    });
  });

  it('clears a selected node and closes its details when hiddenTypes hides that node type', async () => {
    const el = await settledFixture();
    el.selectedNodeId = 'marie';
    await el.updateComplete;
    const popover = el.shadowRoot!.querySelector(
      '[part="detail-popover"]'
    ) as LyraPopover;
    popover.showAt({ x: 10, y: 10 });
    expect(popover.open).to.be.true;

    el.hiddenTypes = ['person'];
    await el.updateComplete;

    expect(el.selectedNodeId).to.equal(null);
    expect(popover.open).to.be.false;
  });

  it("the composed entity-card's own focus button re-activates the entity (lr-entity-select), opening the popover", async () => {
    const el = await settledFixture();
    el.selectedNodeId = 'polonium';
    await el.updateComplete;
    const popover = el.shadowRoot!.querySelector(
      '[part="detail-popover"]'
    ) as LyraPopover;
    expect(popover.open).to.be.false;
    // The built-in focus button is rendered inside lr-entity-card's own shadow root (unlike the
    // slotted pin lr-button used elsewhere in this file), so it must be resolved through the
    // entity-card's shadowRoot rather than a single cross-boundary selector -- and, since this is
    // a freshly-created grandchild (entity-card only starts existing once selectedNodeId is set),
    // both entity-card's own update and lr-button's nested update (its internal `buttonEl` --
    // `click()` is overridden to forward to it) need to have actually run before `.click()` does
    // anything.
    const card = el.shadowRoot!.querySelector(
      '[part="detail-card"]'
    ) as LyraEntityCard;
    await card.updateComplete;
    const focusButton = card.shadowRoot!.querySelector(
      '[part="focus-button"]'
    ) as HTMLElement & { updateComplete: Promise<unknown> };
    expect(focusButton != null).to.equal(true);
    await focusButton.updateComplete;
    focusButton.click();
    await waitUntil(() => popover.open, undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    expect(el.selectedNodeId).to.equal('polonium');
  });

  it('a direct click with renderer="canvas" anchors the popover using the click\'s own clientX/clientY (no per-node DOM element to find)', async () => {
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        renderer="canvas"
        .nodes=${nodes}
        .edges=${links}
        .nodeTypes=${nodeTypes}
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    await el.updateComplete;
    const graph = graphEl(el);
    // Simulates the real gesture order: lr-graph's own lr-node-activate fires first (setting the
    // pending node id), then the native click that bubbles out of it -- both dispatched
    // synchronously so the native click consumes pendingNodeId before the queued microtask does.
    graph.dispatchEvent(
      new CustomEvent('lr-node-activate', {
        detail: { nodeId: 'marie', x: 0, y: 0 },
      })
    );
    graph.dispatchEvent(
      new MouseEvent('click', {
        bubbles: true,
        composed: true,
        clientX: 123,
        clientY: 45,
      })
    );
    await waitUntil(
      () =>
        (el.shadowRoot!.querySelector('[part="detail-popover"]') as LyraPopover)
          .open,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    expect(el.selectedNodeId).to.equal('marie');
  });

  it('a direct click whose composedPath has no [part="node"] element falls back to clientX/clientY (renderer="svg")', async () => {
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        .nodes=${nodes}
        .edges=${links}
        .nodeTypes=${nodeTypes}
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    await el.updateComplete;
    const graph = graphEl(el);
    // Dispatched straight on the <lr-graph> host itself (not on a rendered node circle inside its
    // shadow root), so `event.composedPath()` never contains a `[part="node"]` element.
    graph.dispatchEvent(
      new CustomEvent('lr-node-activate', {
        detail: { nodeId: 'marie', x: 0, y: 0 },
      })
    );
    graph.dispatchEvent(
      new MouseEvent('click', {
        bubbles: true,
        composed: true,
        clientX: 77,
        clientY: 88,
      })
    );
    await waitUntil(
      () =>
        (el.shadowRoot!.querySelector('[part="detail-popover"]') as LyraPopover)
          .open,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    expect(el.selectedNodeId).to.equal('marie');
  });

  it('a native click on the graph with no prior lr-node-activate leaves the popover untouched (no pending node id)', async () => {
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        .nodes=${nodes}
        .edges=${links}
        .nodeTypes=${nodeTypes}
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    await el.updateComplete;
    const popover = el.shadowRoot!.querySelector(
      '[part="detail-popover"]'
    ) as LyraPopover;
    expect(popover.open).to.be.false;
    graphEl(el).dispatchEvent(
      new MouseEvent('click', { bubbles: true, composed: true })
    );
    await el.updateComplete;
    expect(popover.open).to.be.false;
    expect(el.selectedNodeId).to.equal(null);
  });

  it('neighborRowsFor skips dangling link endpoints (no matching node) in both directions', async () => {
    const testNodes: LyraGraphNode[] = [
      { id: 'marie', label: 'Marie Curie' },
      { id: 'pierre', label: 'Pierre Curie' },
    ];
    const testLinks: LyraGraphEdge[] = [
      { source: 'marie', target: 'pierre', label: 'married_to' },
      { source: 'pierre', target: 'marie', label: 'friend_of' },
      { source: 'marie', target: 'ghost-out', label: 'ghost_out' }, // dangling target
      { source: 'ghost-in', target: 'marie', label: 'ghost_in' }, // dangling source
    ];
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        .nodes=${testNodes}
        .edges=${testLinks}
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    el.selectedNodeId = 'marie';
    await el.updateComplete;
    const neighborList = el.shadowRoot!.querySelector(
      '[part="detail-card"] lr-neighbor-list'
    ) as LyraNeighborList;
    expect(neighborList.rows.length).to.equal(2);
    expect(neighborList.rows.map((r) => r.relation).sort()).to.deep.equal([
      'friend_of',
      'married_to',
    ]);
  });

  it('passes empty relations through for unlabeled incoming and outgoing neighbors', async () => {
    const testNodes: LyraGraphNode[] = [
      { id: 'origin', label: 'Origin' },
      { id: 'outgoing', label: 'Outgoing' },
      { id: 'incoming', label: 'Incoming' },
    ];
    const testLinks: LyraGraphEdge[] = [
      { source: 'origin', target: 'outgoing' },
      { source: 'incoming', target: 'origin' },
    ];
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        .nodes=${testNodes}
        .edges=${testLinks}
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    el.selectedNodeId = 'origin';
    await el.updateComplete;

    const neighborList = el.shadowRoot!.querySelector(
      '[part="detail-card"] lr-neighbor-list'
    ) as LyraNeighborList;
    expect(
      neighborList.rows.map((row) => ({
        id: row.node.id,
        relation: row.relation,
        direction: row.direction,
      }))
    ).to.deep.equal([
      { id: 'outgoing', relation: '', direction: 'out' },
      { id: 'incoming', relation: '', direction: 'in' },
    ]);
  });

  it('ignores an lr-node-activate from the composed graph when its id is no longer in the data', async () => {
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        .nodes=${nodes}
        .edges=${links}
        .nodeTypes=${nodeTypes}
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    await el.updateComplete;
    const selections: Array<string | null> = [];
    el.addEventListener('lr-selection-change', (event) => {
      selections.push(event.detail.selectedNodeId);
    });

    graphEl(el).dispatchEvent(
      new CustomEvent('lr-node-activate', {
        detail: { nodeId: 'removed-node', x: 12, y: 34 },
      })
    );
    await el.updateComplete;

    const popover = el.shadowRoot!.querySelector(
      '[part="detail-popover"]'
    ) as LyraPopover;
    expect(el.selectedNodeId).to.equal(null);
    expect(popover.open).to.be.false;
    expect(selections).to.deep.equal([]);
  });

  it('entityFor falls back to the node id as the label when the node has no label', async () => {
    const testNodes: LyraGraphNode[] = [{ id: 'unlabeled-entity' }];
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        .nodes=${testNodes}
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    el.selectedNodeId = 'unlabeled-entity';
    await el.updateComplete;
    const card = el.shadowRoot!.querySelector(
      '[part="detail-card"]'
    ) as LyraEntityCard;
    expect(card.entity?.label).to.equal('unlabeled-entity');
  });

  it('entityFor merges entityDetails (description, properties, explicit degree) for a matching node id', async () => {
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        .nodes=${nodes}
        .edges=${links}
        .entityDetails=${{
          marie: {
            description: 'A physicist',
            properties: { field: 'Physics' },
            degree: 42,
          },
        }}
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    el.selectedNodeId = 'marie';
    await el.updateComplete;
    const card = el.shadowRoot!.querySelector(
      '[part="detail-card"]'
    ) as LyraEntityCard;
    expect(card.entity?.description).to.equal('A physicist');
    expect(card.entity?.properties).to.deep.equal({ field: 'Physics' });
    expect(card.entity?.degree).to.equal(42);
  });

  it('communityLabelFor resolves a known label, falls back for unknown or unlabeled communities, and to empty when absent', async () => {
    const testCommunities: LyraGraphCommunity[] = [
      { id: 'sci', label: 'Scientists', memberIds: ['marie'] },
      { id: 'unlabeled-community', memberIds: ['radium'] },
    ];
    const testNodes: LyraGraphNode[] = [
      { id: 'marie', label: 'Marie Curie', communityId: 'sci' },
      { id: 'pierre', label: 'Pierre Curie', communityId: 'ghost-community' },
      { id: 'radium', label: 'Radium', communityId: 'unlabeled-community' },
      { id: 'polonium', label: 'Polonium' },
    ];
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        .nodes=${testNodes}
        .communities=${testCommunities}
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;

    el.selectedNodeId = 'marie';
    await el.updateComplete;
    expect(
      (el.shadowRoot!.querySelector('[part="detail-card"]') as LyraEntityCard)
        .communityLabel
    ).to.equal('Scientists');

    el.selectedNodeId = 'pierre';
    await el.updateComplete;
    expect(
      (el.shadowRoot!.querySelector('[part="detail-card"]') as LyraEntityCard)
        .communityLabel
    ).to.equal('ghost-community');

    el.selectedNodeId = 'radium';
    await el.updateComplete;
    expect(
      (el.shadowRoot!.querySelector('[part="detail-card"]') as LyraEntityCard)
        .communityLabel
    ).to.equal('unlabeled-community');

    el.selectedNodeId = 'polonium';
    await el.updateComplete;
    expect(
      (el.shadowRoot!.querySelector('[part="detail-card"]') as LyraEntityCard)
        .communityLabel
    ).to.equal('');
  });

  it('requestPath is a no-op unless exactly two nodes are pinned', async () => {
    const el = (await fixture(
      html`<lr-knowledge-graph-explorer></lr-knowledge-graph-explorer>`
    )) as LyraKnowledgeGraphExplorer;
    await el.updateComplete;
    let fired = false;
    el.addEventListener('lr-path-request', () => {
      fired = true;
    });
    const priv = el as unknown as { requestPath(): void };

    el.pinnedNodeIds = [];
    priv.requestPath();
    expect(fired).to.be.false;

    el.pinnedNodeIds = ['marie'];
    priv.requestPath();
    expect(fired).to.be.false;

    el.pinnedNodeIds = ['marie', 'pierre', 'polonium'];
    priv.requestPath();
    expect(fired).to.be.false;
  });

  it('activateEntity/openDetailAt no-op before the component has ever rendered (graphEl/popoverEl unresolved)', async () => {
    // Not yet connected: Lit creates `renderRoot` lazily on first connect/update (see
    // av-player.test.ts's identical "seeking before the media element mounts" precedent), so both
    // `@query`-backed `graphEl`/`popoverEl` genuinely resolve to nothing here.
    const el = document.createElement(
      'lr-knowledge-graph-explorer'
    ) as LyraKnowledgeGraphExplorer;
    const priv = el as unknown as {
      activateEntity(id: string): Promise<void>;
      openDetailAt(id: string, rect: { x: number; y: number }): void;
    };
    await priv.activateEntity('marie');
    expect(el.selectedNodeId).to.equal('marie');
    expect(() => priv.openDetailAt('marie', { x: 10, y: 10 })).to.not.throw();

    const hidden = document.createElement(
      'lr-knowledge-graph-explorer'
    ) as LyraKnowledgeGraphExplorer;
    hidden.nodes = [{ id: 'hidden', type: 'person' }];
    hidden.hiddenTypes = ['person'];
    await (
      hidden as unknown as { activateEntity(id: string): Promise<void> }
    ).activateEntity('hidden');
    expect(hidden.selectedNodeId).to.equal(null);
  });

  it('openDetailAt falls back to an empty accessible label when the given id has no matching entity', async () => {
    const el = await settledFixture();
    const popover = el.shadowRoot!.querySelector(
      '[part="detail-popover"]'
    ) as LyraPopover;
    const priv = el as unknown as {
      openDetailAt(id: string, rect: { x: number; y: number }): void;
    };
    priv.openDetailAt('does-not-exist', { x: 10, y: 10 });
    await el.updateComplete;
    expect(popover.accessibleLabel).to.equal('');
    expect(popover.open).to.be.true;
  });

  it('does not leak the composed entity-card lr-entity-select event through the host', async () => {
    const el = await settledFixture();
    el.selectedNodeId = 'polonium';
    await el.updateComplete;
    const card = el.shadowRoot!.querySelector(
      '[part="detail-card"]'
    ) as LyraEntityCard;
    await card.updateComplete;
    const focusButton = card.shadowRoot!.querySelector(
      '[part="focus-button"]'
    ) as HTMLElement & { updateComplete: Promise<unknown> };
    await focusButton.updateComplete;
    let leaked = false;
    el.addEventListener('lr-entity-select', () => (leaked = true));
    focusButton.click();
    await waitUntil(
      () =>
        (el.shadowRoot!.querySelector('[part="detail-popover"]') as LyraPopover)
          .open,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    expect(leaked).to.be.false;
  });

  it('activates exactly once per click', async () => {
    // Guards against a regression that double-invalidates the in-flight activation generation
    // (which could reopen/refocus the popover redundantly) -- e.g. a stray duplicate binding on
    // `lr-entity-select`.
    const el = await settledFixture();
    el.selectedNodeId = 'polonium';
    await el.updateComplete;
    const card = el.shadowRoot!.querySelector(
      '[part="detail-card"]'
    ) as LyraEntityCard;
    await card.updateComplete;
    const focusButton = card.shadowRoot!.querySelector(
      '[part="focus-button"]'
    ) as HTMLElement & { updateComplete: Promise<unknown> };
    await focusButton.updateComplete;
    const priv = el as unknown as { activationGeneration: number };
    const generationBefore = priv.activationGeneration;
    focusButton.click();
    await waitUntil(
      () =>
        (el.shadowRoot!.querySelector('[part="detail-popover"]') as LyraPopover)
          .open,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    expect(priv.activationGeneration).to.equal(generationBefore + 1);
  });

  it('does not leak the composed lr-graph-legend lr-visibility-change event through the host', async () => {
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        .nodes=${nodes}
        .edges=${links}
        .nodeTypes=${nodeTypes}
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    await el.updateComplete;
    let leaked = false;
    el.addEventListener('lr-visibility-change', () => (leaked = true));
    const legend = el.shadowRoot!.querySelector(
      'lr-graph-legend'
    ) as LyraGraphLegend;
    const item = legend.shadowRoot!.querySelectorAll(
      '[part~="item"]'
    )[0] as HTMLButtonElement;
    item.click();
    await el.updateComplete;
    expect(leaked).to.be.false;
  });

  it('contains the composed visibility proposal without preventing the child and wrapper commits', async () => {
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        .nodes=${nodes}
        .edges=${links}
        .nodeTypes=${nodeTypes}
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    await el.updateComplete;
    const legend = el.shadowRoot!.querySelector(
      'lr-graph-legend'
    ) as LyraGraphLegend;
    const item =
      legend.shadowRoot!.querySelector<HTMLButtonElement>('[part~="item"]')!;
    let leakedProposals = 0;
    let childProposals = 0;
    let childCommits = 0;
    let wrapperCommits = 0;
    el.addEventListener(
      'lr-visibility-change-request',
      () => (leakedProposals += 1)
    );
    legend.addEventListener(
      'lr-visibility-change-request',
      () => (childProposals += 1)
    );
    legend.addEventListener('lr-visibility-change', () => (childCommits += 1));
    el.addEventListener('lr-hidden-types-change', () => (wrapperCommits += 1));

    item.click();
    await el.updateComplete;

    expect(leakedProposals).to.equal(0);
    expect(childProposals).to.equal(1);
    expect(childCommits).to.equal(1);
    expect(wrapperCommits).to.equal(1);
    expect(el.hiddenTypes).to.deep.equal(['person']);
  });

  it('contains the canonical lr-visibility-change-request proposal from native pointer and keyboard activation', async () => {
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        .nodes=${nodes}
        .edges=${links}
        .nodeTypes=${nodeTypes}
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    await el.updateComplete;
    const legend = el.shadowRoot!.querySelector(
      'lr-graph-legend'
    ) as LyraGraphLegend;
    const item =
      legend.shadowRoot!.querySelector<HTMLButtonElement>('[part~="item"]')!;
    const proposalNames = ['lr-visibility-change-request'];
    const leaked: string[] = [];
    const onHost = (event: Event): void => {
      leaked.push(`host:${event.type}`);
    };
    const onDocument = (event: Event): void => {
      leaked.push(`document:${event.type}`);
    };
    const proposals: CustomEvent<{ hiddenTypes: string[] }>[] = [];
    const notifications: string[][] = [];
    legend.addEventListener('lr-visibility-change-request', (event) => {
      proposals.push(event as CustomEvent<{ hiddenTypes: string[] }>);
    });
    el.addEventListener('lr-hidden-types-change', (event) => {
      notifications.push([
        ...(event as LyraKnowledgeGraphExplorerEventMap['lr-hidden-types-change'])
          .detail.hiddenTypes,
      ]);
    });
    for (const name of proposalNames) {
      el.addEventListener(name, onHost);
      document.addEventListener(name, onDocument);
    }
    try {
      await resetMouse();
      item.scrollIntoView({ block: 'center', inline: 'center' });
      const rect = item.getBoundingClientRect();
      await sendMouse({
        type: 'click',
        position: [
          Math.round(rect.left + rect.width / 2),
          Math.round(rect.top + rect.height / 2),
        ],
      });
      await waitUntil(
        () => el.hiddenTypes.join(',') === 'person',
        'native pointer activation did not commit'
      );

      item.focus();
      await sendKeys({ press: 'Enter' });
      await waitUntil(
        () => el.hiddenTypes.length === 0,
        'keyboard activation did not commit'
      );
    } finally {
      await resetMouse();
      for (const name of proposalNames) {
        el.removeEventListener(name, onHost);
        document.removeEventListener(name, onDocument);
      }
    }

    expect(leaked).to.deep.equal([]);
    expect(
      proposals.map((event) => [...event.detail.hiddenTypes])
    ).to.deep.equal([['person'], []]);
    expect(
      proposals.map((event) => event.defaultPrevented),
      'containment never cancels the child proposal'
    ).to.deep.equal([false, false]);
    expect(notifications).to.deep.equal([['person'], []]);
  });

  it('keeps a legend-level veto of the canonical proposal authoritative while containing it', async () => {
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        .nodes=${nodes}
        .edges=${links}
        .nodeTypes=${nodeTypes}
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    await el.updateComplete;
    const legend = el.shadowRoot!.querySelector(
      'lr-graph-legend'
    ) as LyraGraphLegend;
    const item =
      legend.shadowRoot!.querySelector<HTMLButtonElement>('[part~="item"]')!;
    const leaked: string[] = [];
    const onHost = (event: Event): void => {
      leaked.push(`host:${event.type}`);
    };
    const onDocument = (event: Event): void => {
      leaked.push(`document:${event.type}`);
    };
    const vetoes: boolean[] = [];
    let childCommits = 0;
    let wrapperNotifications = 0;
    legend.addEventListener('lr-visibility-change-request', (event) => {
      event.preventDefault();
      vetoes.push(event.defaultPrevented);
    });
    legend.addEventListener('lr-visibility-change', () => (childCommits += 1));
    el.addEventListener(
      'lr-hidden-types-change',
      () => (wrapperNotifications += 1)
    );
    el.addEventListener('lr-visibility-change-request', onHost);
    document.addEventListener('lr-visibility-change-request', onDocument);
    try {
      item.focus();
      await sendKeys({ press: 'Space' });
      await waitUntil(
        () => vetoes.length === 1,
        'keyboard activation did not propose a change'
      );
      await el.updateComplete;
      await legend.updateComplete;
    } finally {
      el.removeEventListener('lr-visibility-change-request', onHost);
      document.removeEventListener('lr-visibility-change-request', onDocument);
    }

    expect(vetoes).to.deep.equal([true]);
    expect(leaked).to.deep.equal([]);
    expect(childCommits).to.equal(0);
    expect(wrapperNotifications).to.equal(0);
    expect(el.hiddenTypes).to.deep.equal([]);
    expect(legend.hiddenTypes).to.deep.equal([]);
    expect(item.getAttribute('aria-pressed')).to.equal('true');
  });

  it('emits lr-hidden-types-change with the updated array when a node type is toggled via the composed legend, and stays silent for a host assignment (bug regression)', async () => {
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        .nodes=${nodes}
        .edges=${links}
        .nodeTypes=${nodeTypes}
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    await el.updateComplete;

    const details: unknown[] = [];
    el.addEventListener('lr-hidden-types-change', (event) => {
      details.push(
        (event as LyraKnowledgeGraphExplorerEventMap['lr-hidden-types-change'])
          .detail
      );
    });

    const legend = el.shadowRoot!.querySelector(
      'lr-graph-legend'
    ) as LyraGraphLegend;
    const item = legend.shadowRoot!.querySelectorAll(
      '[part~="item"]'
    )[0] as HTMLButtonElement;
    item.click();
    await el.updateComplete;

    expect(details).to.deep.equal([{ hiddenTypes: ['person'] }]);
    expect(
      el.hiddenTypes,
      'the component applies the toggle to its own hiddenTypes before announcing it'
    ).to.deep.equal(['person']);

    el.hiddenTypes = [];
    await el.updateComplete;
    expect(details.length, 'a direct host assignment stays silent').to.equal(1);
  });

  it("does not leak a pinned chip's internal lr-remove event through the host", async () => {
    const el = await settledFixture();
    el.selectedNodeId = 'marie';
    await el.updateComplete;
    el.pinnedNodeIds = ['marie'];
    await el.updateComplete;
    let leaked = false;
    el.addEventListener('lr-remove', () => (leaked = true));
    const chip = el.shadowRoot!.querySelector(
      '[part="pinned"] lr-chip'
    ) as HTMLElement;
    (
      chip.shadowRoot!.querySelector('[part="remove-button"]') as HTMLElement
    ).click();
    await el.updateComplete;
    expect(leaked).to.be.false;
  });

  it('a search result with no label falls back to displaying the node id', async () => {
    const testNodes: LyraGraphNode[] = [{ id: 'unlabeled-node' }];
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        .nodes=${testNodes}
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    await el.updateComplete;
    const searchInput = el.shadowRoot!.querySelector(
      '[part="search"]'
    ) as LyraInput;
    const native = searchInput.shadowRoot!.querySelector(
      'input'
    ) as HTMLInputElement;
    native.value = 'unlabeled';
    native.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    const button = el.shadowRoot!.querySelector(
      '[part="search-result"] button'
    ) as HTMLButtonElement;
    expect(button.textContent?.trim()).to.equal('unlabeled-node');
  });
});

describe('lifecycle super calls', () => {
  it('calls super.willUpdate() (regression guard: a future mixin layered under LyraKnowledgeGraphExplorer must still run)', async () => {
    const el = (await fixture(
      html`<lr-knowledge-graph-explorer></lr-knowledge-graph-explorer>`
    )) as LyraKnowledgeGraphExplorer;
    // The immediate prototype of an instance is LyraElement.prototype -- the exact (shared, across
    // every LyraElement subclass) object `super.willUpdate()` resolves against from inside this
    // component's own override. This component composes several other LyraElement-based children
    // (lr-graph, lr-input, lr-graph-legend, ...), so the patched hook is guarded by `this === el`
    // to count only calls on the instance under test, not every composed child's own willUpdate.
    const proto = Object.getPrototypeOf(Object.getPrototypeOf(el)) as unknown as {
      willUpdate(this: unknown, changed: unknown): void;
    };
    const originalWillUpdate = proto.willUpdate;
    let willUpdateCalls = 0;
    proto.willUpdate = function (this: unknown, changed: unknown) {
      if (this === el) willUpdateCalls++;
      return originalWillUpdate.call(this, changed);
    };
    try {
      el.nodes = nodes;
      await el.updateComplete;
      expect(willUpdateCalls).to.be.greaterThan(0);
    } finally {
      proto.willUpdate = originalWillUpdate;
    }
  });
});

it('clamps its floating surface width through the shared popover-viewport-clamp token', async () => {
  const el = await settledFixture();
  el.style.setProperty('--lr-popover-viewport-clamp', '10px');
  graphNodeEls(el)[0]!.dispatchEvent(
    new MouseEvent('click', { bubbles: true, composed: true })
  );
  const popover = el.shadowRoot!.querySelector(
    '[part="detail-popover"]'
  ) as LyraPopover;
  await waitUntil(() => popover.open, undefined, {
    timeout: NODE_COUNT_TIMEOUT,
  });
  const detailCard = el.shadowRoot!.querySelector(
    '[part="detail-card"]'
  ) as HTMLElement;
  expect(getComputedStyle(detailCard).maxInlineSize).to.equal('10px');
});

it('contains long search results horizontally and suppresses the consumed child input event', async () => {
  const longLabel = 'a'.repeat(500);
  const el = (await fixture(
    html`<lr-knowledge-graph-explorer
      .nodes=${[{ id: 'long', label: longLabel }]}
    ></lr-knowledge-graph-explorer>`
  )) as LyraKnowledgeGraphExplorer;
  let leaked = 0;
  el.addEventListener('lr-input', () => leaked++);
  el.shadowRoot!.querySelector('[part="search"]')!.dispatchEvent(
    new CustomEvent('lr-input', {
      detail: { value: 'aaa' },
      bubbles: true,
      composed: true,
    })
  );
  await el.updateComplete;
  const results = el.shadowRoot!.querySelector(
    '[part="search-results"]'
  ) as HTMLElement;
  const button = results.querySelector('button') as HTMLButtonElement;
  expect(getComputedStyle(results).overflowX).to.be.oneOf(['clip', 'hidden']);
  expect(getComputedStyle(button).overflowWrap).to.equal('anywhere');
  expect(leaked).to.equal(0);
});

it('reports how many matching nodes are omitted from the bounded search list', async () => {
  const matches = Array.from({ length: 60 }, (_unused, index) => ({ id: `node-${index}`, label: `Node ${index}` }));
  const el = (await fixture(html`<lr-knowledge-graph-explorer .nodes=${matches}></lr-knowledge-graph-explorer>`)) as LyraKnowledgeGraphExplorer;
  el.shadowRoot!.querySelector('[part="search"]')!.dispatchEvent(new CustomEvent('lr-input', {
    detail: { value: 'Node' }, bubbles: true, composed: true,
  }));
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="search-result"]').length).to.equal(50);
  expect(el.shadowRoot!.querySelector('[part="search-limit"]')!.textContent).to.include('50 of 60');
});

describe('search matching against accessibleLabel', () => {
  const namedOnlyByAccessibleLabel: LyraGraphNode[] = [
    { id: 'repo/pkg/1f2e', accessibleLabel: 'Marie Curie' },
    { id: 'repo/pkg/9a8b', label: 'Pierre Curie' },
  ];

  function typeQuery(el: LyraKnowledgeGraphExplorer, value: string): void {
    el.shadowRoot!.querySelector('[part="search"]')!.dispatchEvent(
      new CustomEvent('lr-input', {
        detail: { value },
        bubbles: true,
        composed: true,
      })
    );
  }

  function resultTexts(el: LyraKnowledgeGraphExplorer): string[] {
    return Array.from(
      el.shadowRoot!.querySelectorAll('[part="search-result"] button')
    ).map((button) => button.textContent?.trim() ?? '');
  }

  it('finds a node named only through accessibleLabel by typing that name', async () => {
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        .nodes=${namedOnlyByAccessibleLabel}
        .edges=${[]}
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    await el.updateComplete;
    typeQuery(el, 'marie');
    await el.updateComplete;
    expect(resultTexts(el)).to.deep.equal(['Marie Curie']);
  });

  it('matches accessibleLabel even when a visible label is also set, since both name the node', async () => {
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        .nodes=${[
          { id: 'n1', label: 'Radium', accessibleLabel: 'Radium, element 88' },
        ]}
        .edges=${[]}
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    await el.updateComplete;
    typeQuery(el, 'element 88');
    await el.updateComplete;
    expect(resultTexts(el)).to.deep.equal(['Radium']);
  });

  it('dims every node an accessibleLabel-only match excludes, and none of the matched one', async () => {
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        .nodes=${namedOnlyByAccessibleLabel}
        .edges=${[]}
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    await el.updateComplete;
    typeQuery(el, 'marie');
    await el.updateComplete;
    const graph = graphEl(el);
    await graph.updateComplete;
    expect([...graph.dimmedNodeIds]).to.deep.equal(['repo/pkg/9a8b']);
  });

  it('reports the accessibleLabel match in the lr-search-change count', async () => {
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        .nodes=${namedOnlyByAccessibleLabel}
        .edges=${[]}
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    await el.updateComplete;
    const counts: number[] = [];
    el.addEventListener('lr-search-change', (event) => {
      counts.push(
        (event as LyraKnowledgeGraphExplorerEventMap['lr-search-change']).detail
          .matchCount
      );
    });
    typeQuery(el, 'marie');
    await el.updateComplete;
    expect(counts).to.deep.equal([1]);
  });

  it('still matches the raw id and the visible label (unset regression)', async () => {
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        .nodes=${namedOnlyByAccessibleLabel}
        .edges=${[]}
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    await el.updateComplete;
    typeQuery(el, '9a8b');
    await el.updateComplete;
    expect(resultTexts(el)).to.deep.equal(['Pierre Curie']);
    typeQuery(el, 'pierre');
    await el.updateComplete;
    expect(resultTexts(el)).to.deep.equal(['Pierre Curie']);
  });

  it('matches an accessibleLabel case-insensitively in the active locale', async () => {
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        locale="tr"
        .nodes=${[{ id: 'n1', accessibleLabel: 'IĞDIR' }]}
        .edges=${[]}
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    await el.updateComplete;
    typeQuery(el, 'ığdır');
    await el.updateComplete;
    expect(resultTexts(el)).to.deep.equal(['IĞDIR']);
  });
});

describe('fit-to="container"', () => {
  it('defaults to fit-to="none" and forwards it to the composed graph (unset regression)', async () => {
    const el = (await fixture(
      html`<lr-knowledge-graph-explorer
        .nodes=${nodes}
        .edges=${links}
      ></lr-knowledge-graph-explorer>`
    )) as LyraKnowledgeGraphExplorer;
    await el.updateComplete;
    expect(el.fitTo).to.equal('none');
    const graph = graphEl(el);
    await graph.updateComplete;
    expect(graph.fitTo).to.equal('none');
    await waitUntil(
      () =>
        graph.shadowRoot!.querySelector('svg')?.getAttribute('viewBox') ===
        '0 0 800 600',
      'composed graph never drew at the forwarded numeric width/height',
      { timeout: NODE_COUNT_TIMEOUT }
    );
  });

  it('forwards fit-to="container" so the composed graph draws at the pane it was actually given', async () => {
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        fit-to="container"
        .nodes=${nodes}
        .edges=${links}
        style="inline-size: 420px; --lr-canvas-reserved-height: 220px"
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    await el.updateComplete;
    const graph = graphEl(el);
    expect(graph.fitTo).to.equal('container');
    await waitUntil(
      () => graph.shadowRoot!.querySelector('svg') != null,
      'composed graph never mounted its svg renderer',
      { timeout: NODE_COUNT_TIMEOUT }
    );
    // The pane's real height is the explorer's reservation minus whatever the toolbar, search
    // results, pinned row and path strip take -- no literal from the public API can state it,
    // which is the whole point of the mode. So pin it independently of the viewBox first: the
    // graph row is the last in-flow row, so it must run from below the chrome above it to the very
    // bottom of the reservation, leaving no dead space. Only then is the captured number worth
    // asserting a viewBox against.
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const paneHeight = graph.clientHeight;
    expect(
      base.clientHeight,
      'the explorer did not honour its own --lr-canvas-reserved-height'
    ).to.equal(220);
    expect(
      graph.getBoundingClientRect().top - base.getBoundingClientRect().top,
      'nothing was rendered above the pane, so the reservation was not shared'
    ).to.be.greaterThan(0);
    expect(
      paneHeight,
      'pane height is not the reservation minus the other measured rows'
    ).to.be.closeTo(expectedPaneHeight(el), 1);
    // Asserted against the captured constants, never against a box re-read at assertion time: a
    // height that drifts by any amount after this point now fails instead of being matched.
    await waitUntil(
      () =>
        graph.shadowRoot!.querySelector('svg')?.getAttribute('viewBox') ===
        `0 0 420 ${paneHeight}`,
      `composed graph never drew at its own rendered pane (420x${paneHeight})`,
      { timeout: NODE_COUNT_TIMEOUT }
    );
    expect(graph.clientWidth, 'pane collapsed, so the match proves nothing').to.equal(420);
  });

  it('follows the composed pane when the explorer host is resized', async () => {
    const holder = (await fixture(html`
      <div style="inline-size: 420px">
        <lr-knowledge-graph-explorer
          fit-to="container"
          .nodes=${nodes}
          .edges=${links}
          style="--lr-canvas-reserved-height: 220px"
        ></lr-knowledge-graph-explorer>
      </div>
    `)) as HTMLDivElement;
    const el = holder.querySelector(
      'lr-knowledge-graph-explorer'
    ) as LyraKnowledgeGraphExplorer;
    await el.updateComplete;
    const graph = graphEl(el);
    await waitUntil(
      () => graph.shadowRoot!.querySelector('svg') != null,
      'composed graph never mounted its svg renderer',
      { timeout: NODE_COUNT_TIMEOUT }
    );
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const paneHeight = graph.clientHeight;
    expect(
      base.clientHeight,
      'the explorer did not honour its own --lr-canvas-reserved-height'
    ).to.equal(220);
    expect(
      paneHeight,
      'pane height is not the reservation minus the other measured rows'
    ).to.be.closeTo(expectedPaneHeight(el), 1);
    await waitUntil(
      () =>
        graph.shadowRoot!.querySelector('svg')?.getAttribute('viewBox') ===
        `0 0 420 ${paneHeight}`,
      `composed graph never drew at its initial pane (420x${paneHeight})`,
      { timeout: NODE_COUNT_TIMEOUT }
    );
    holder.style.inlineSize = '600px';
    // The SAME captured height, deliberately: a wider host must move the drawing space's width and
    // nothing else, so a viewBox matched against a freshly re-read clientHeight would hide a
    // block-size drift here.
    await waitUntil(
      () =>
        graph.shadowRoot!.querySelector('svg')?.getAttribute('viewBox') ===
        `0 0 600 ${paneHeight}`,
      `composed graph never followed the resized pane (600x${paneHeight})`,
      { timeout: NODE_COUNT_TIMEOUT }
    );
  });
});

it('reports when an oversized entityDetails map was dropped', async () => {
  // Past the shared boundary's 50,000-value budget the whole map is dropped, so the notice reads 0 of N.
  const details = Object.fromEntries(Array.from({ length: 10_001 }, (_unused, index) => [`n${index}`, { description: 'd', a: 1, b: 2, c: 3, d: 4 }]));
  const previousWarn = console.warn;
  console.warn = () => undefined;
  let el: LyraKnowledgeGraphExplorer;
  try {
    el = (await fixture(html`<lr-knowledge-graph-explorer .nodes=${[{ id: 'n0', label: 'N0' }]} .entityDetails=${details}></lr-knowledge-graph-explorer>`)) as LyraKnowledgeGraphExplorer;
  } finally {
    console.warn = previousWarn;
  }
  expect(el.shadowRoot!.querySelector('[part="details-limit"]')!.textContent).to.include('0 of 10,001');
  el.entityDetails = {};
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="details-limit"]') === null).to.equal(true);
});
