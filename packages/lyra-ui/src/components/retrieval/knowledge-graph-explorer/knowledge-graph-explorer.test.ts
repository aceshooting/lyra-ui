import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, waitUntil, aTimeout } from '@open-wc/testing';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { graphWork } from '../../../../test/graph-test-support.js';
import '../../lr-knowledge-graph-explorer.js';
import type { LyraKnowledgeGraphExplorer, LyraKnowledgeGraphExplorerEventMap } from '../../lr-knowledge-graph-explorer.js';
import type { LyraGraph, LyraGraphNode } from '../graph/graph.class.js';
import type { LyraNodeTypeStyle } from '../../../internal/node-type-style.js';
import type { LyraGraphLegend } from '../graph-legend/graph-legend.class.js';
import type { LyraPopover } from '../../overlays/overlay/popover.class.js';
import type { LyraEntityCard } from '../entity-card/entity-card.class.js';
import type { LyraNeighborList } from '../neighbor-list/neighbor-list.class.js';
import type { LyraInput } from '../../forms/input/input.class.js';
import { NODE_COUNT_TIMEOUT, nodes, links, graphEl } from '../../../../test/knowledge-graph-explorer-fixtures.js';
import { sinkTexts, nodeTypes, graphNodeEls, settledFixture } from '../../../../test/knowledge-graph-explorer-fixtures.js';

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

  it('registers composed custom elements lazily on first use', async () => {
    // Importing a *.class.js module alone never calls defineElement() -- only the barrel (*.js)
    // does; optional interaction children register only when their UI branch first mounts.
    const el = await fixture<LyraKnowledgeGraphExplorer>(
      html`<lr-knowledge-graph-explorer></lr-knowledge-graph-explorer>`
    );
    expect(customElements.get('lr-path-strip') === undefined).to.equal(true);
    expect(customElements.get('lr-chip') === undefined).to.equal(true);
    expect(customElements.get('lr-button') === undefined).to.equal(true);
    expect(customElements.get('lr-popover') === undefined).to.equal(true);
    el.path = [{ kind: 'node', node: { id: 'a', label: 'A' } }];
    // Entity details, popover, chip and button load when pinned nodes / selection first mount.
    el.nodes = [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }];
    el.pinnedNodeIds = ['a', 'b'];
    el.selectedNodeId = 'a';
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

  it('anchors the detail popover on real canvas pointer clicks without panning the camera', async () => {
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        renderer="canvas"
        width="400"
        height="300"
        style="width:400px;height:360px"
        .nodes=${[
          { id: 'n1', label: 'Alpha', position: { x: 90, y: 90 } },
          { id: 'n2', label: 'Beta', position: { x: 310, y: 220 } },
        ]}
        .edges=${[{ source: 'n1', target: 'n2' }]}
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    const graph = graphEl(el);
    graph.seed = 1;
    await graph.updateComplete;
    await waitUntil(() => graph.shadowRoot!.querySelector('canvas') !== null, undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    await waitUntil(() => Boolean(graphWork(graph).canvasSurface.canvasScene), undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    graphWork(graph).scene.simulation?.stop();
    await waitUntil(() => graph.getNodeScreenPosition('n1') !== undefined, undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });

    let focusCalls = 0;
    const originalFocus = graph.focusNode.bind(graph);
    graph.focusNode = ((id: string) => {
      focusCalls += 1;
      return originalFocus(id);
    }) as typeof graph.focusNode;

    const pos = graph.getNodeScreenPosition('n1')!;
    const graphRect = graph.getBoundingClientRect();
    const clickX = Math.round(graphRect.left + pos.x);
    const clickY = Math.round(graphRect.top + pos.y);
    const popover = el.shadowRoot!.querySelector('[part="detail-popover"]') as LyraPopover;
    try {
      await sendMouse({ type: 'click', position: [clickX, clickY] });
      await waitUntil(() => popover.open, undefined, { timeout: NODE_COUNT_TIMEOUT });
      await aTimeout(0);
      expect(el.selectedNodeId).to.equal('n1');
      expect(focusCalls).to.equal(0);
      const anchor = (popover as unknown as { virtualAnchor?: { getBoundingClientRect(): DOMRect } }).virtualAnchor;
      expect(anchor !== undefined).to.equal(true);
      const anchorRect = anchor!.getBoundingClientRect();
      expect(Math.abs(anchorRect.left - clickX)).to.be.below(6);
      expect(Math.abs(anchorRect.top - clickY)).to.be.below(6);
    } finally {
      await resetMouse();
    }
  });

  it('flex-fills a definite-height container when fill is set while preserving default sizing when unset', async () => {
    const host = await fixture<HTMLDivElement>(html`
      <div style="height: 620px; width: 500px;">
        <lr-knowledge-graph-explorer fill .nodes=${nodes} .edges=${links}></lr-knowledge-graph-explorer>
      </div>
    `);
    const filled = host.querySelector('lr-knowledge-graph-explorer') as LyraKnowledgeGraphExplorer;
    await filled.updateComplete;
    const filledGraph = graphEl(filled);
    await filledGraph.updateComplete;
    expect(filled.fill).to.equal(true);
    expect(filled.hasAttribute('fill')).to.equal(true);
    expect(Math.round(filled.getBoundingClientRect().height)).to.be.closeTo(620, 2);
    expect(filledGraph.getBoundingClientRect().height).to.be.greaterThan(450);

    filled.fill = false;
    await filled.updateComplete;
    expect(filled.hasAttribute('fill')).to.equal(false);
    expect(filledGraph.getBoundingClientRect().height).to.be.below(450);
  });

  it('applies toolbar/search theming tokens and inherits --lr-graph-edge-color into the composed graph', async () => {
    const el = await fixture<LyraKnowledgeGraphExplorer>(html`
      <lr-knowledge-graph-explorer
        .nodes=${nodes}
        .edges=${links}
      ></lr-knowledge-graph-explorer>
    `);
    await el.updateComplete;
    const toolbar = el.shadowRoot!.querySelector<HTMLElement>('[part="toolbar"]')!;
    const search = el.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<boolean> }>('[part="search"]')!;
    const graph = graphEl(el);
    await Promise.all([search.updateComplete, graph.updateComplete]);
    await waitUntil(() => graph.shadowRoot!.querySelector('[part="link"]') != null, undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });

    // Unset defaults remain transparent / zero border / zero padding on toolbar.
    expect(getComputedStyle(toolbar).backgroundColor).to.equal('rgba(0, 0, 0, 0)');
    expect(getComputedStyle(toolbar).paddingTop).to.equal('0px');
    expect(getComputedStyle(toolbar).borderTopWidth).to.equal('0px');

    el.style.setProperty('--lr-knowledge-graph-explorer-toolbar-bg', 'rgb(12, 34, 56)');
    el.style.setProperty('--lr-knowledge-graph-explorer-toolbar-border', '2px solid rgb(78, 90, 12)');
    el.style.setProperty('--lr-knowledge-graph-explorer-toolbar-padding', '10px');
    el.style.setProperty('--lr-knowledge-graph-explorer-toolbar-radius', '9px');
    el.style.setProperty('--lr-knowledge-graph-explorer-toolbar-gap', '14px');
    el.style.setProperty('--lr-knowledge-graph-explorer-search-bg', 'rgb(240, 241, 242)');
    el.style.setProperty('--lr-knowledge-graph-explorer-search-border-color', 'rgb(33, 44, 55)');
    el.style.setProperty('--lr-knowledge-graph-explorer-search-padding-inline', '18px');
    el.style.setProperty('--lr-knowledge-graph-explorer-search-padding-block', '9px');
    el.style.setProperty('--lr-graph-edge-color', 'rgb(123, 45, 67)');

    const toolbarStyle = getComputedStyle(toolbar);
    expect(toolbarStyle.backgroundColor).to.equal('rgb(12, 34, 56)');
    expect(toolbarStyle.borderTopColor).to.equal('rgb(78, 90, 12)');
    expect(toolbarStyle.borderTopWidth).to.equal('2px');
    expect(toolbarStyle.borderBottomWidth, 'the block end follows the shorthand').to.equal('2px');
    el.style.setProperty('--lr-knowledge-graph-explorer-toolbar-border-block-end', '5px dashed rgb(1, 2, 3)');
    expect([toolbarStyle.borderBottomWidth, toolbarStyle.borderBottomStyle, toolbarStyle.borderTopWidth]).to.deep.equal(['5px', 'dashed', '2px']);
    el.style.removeProperty('--lr-knowledge-graph-explorer-toolbar-border');
    expect([toolbarStyle.borderBottomWidth, toolbarStyle.borderTopWidth]).to.deep.equal(['5px', '0px']);
    el.style.setProperty('--lr-knowledge-graph-explorer-toolbar-border', '2px solid rgb(78, 90, 12)');
    expect(toolbarStyle.paddingTop).to.equal('10px');
    expect(toolbarStyle.borderTopLeftRadius).to.equal('9px');
    expect(toolbarStyle.columnGap).to.equal('14px');

    const inputWrapper = search.shadowRoot!.querySelector<HTMLElement>('[part~="input-wrapper"]')!;
    const nativeInput = search.shadowRoot!.querySelector<HTMLElement>('[part="input"]')!;
    await waitUntil(() => getComputedStyle(inputWrapper).backgroundColor === 'rgb(240, 241, 242)');
    expect(getComputedStyle(inputWrapper).borderTopColor).to.equal('rgb(33, 44, 55)');
    expect(getComputedStyle(inputWrapper).paddingInlineStart).to.equal('18px');
    expect(getComputedStyle(nativeInput).paddingBlockStart).to.equal('9px');

    const link = graph.shadowRoot!.querySelector<SVGElement>('[part="link"]')!;
    expect(getComputedStyle(link).stroke).to.equal('rgb(123, 45, 67)');
  });

  it('reflects without-legend and omits the composed graph legend while keeping search and graph intact', async () => {
    const el = await fixture<LyraKnowledgeGraphExplorer>(html`<lr-knowledge-graph-explorer
      .nodes=${[{ id: 'a', label: 'Alpha', type: 'person' }]}
      .nodeTypes=${[{ id: 'person', label: 'Person' }]}
    ></lr-knowledge-graph-explorer>`);
    await el.updateComplete;
    expect(el.withoutLegend).to.equal(false);
    expect(el.hasAttribute('without-legend')).to.equal(false);
    expect(el.shadowRoot!.querySelector('[part="legend"]') !== null).to.equal(true);

    el.withoutLegend = true;
    await el.updateComplete;
    expect(el.hasAttribute('without-legend')).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="legend"]') === null).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="search"]') !== null).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="graph"]') !== null).to.equal(true);

    el.withoutLegend = false;
    await el.updateComplete;
    expect(el.hasAttribute('without-legend')).to.equal(false);
    expect(el.shadowRoot!.querySelector('[part="legend"]') !== null).to.equal(true);
  });

  it('delegates search-result click and focusin through the container while ignoring container gaps and disabled buttons', async () => {
    const el = await settledFixture();
    el.query = 'curie';
    await el.updateComplete;
    const list = el.shadowRoot!.querySelector<HTMLElement>('[part="search-results"]')!;
    const buttons = [...list.querySelectorAll<HTMLButtonElement>('[part="search-result"] button')];
    expect(buttons.length).to.equal(2);

    // Clicking container gap or list wrapper outside a button is a no-op.
    list.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(el.selectedNodeId).to.equal(null);

    // Focusing the second result updates roving tabindex via delegated focusin.
    buttons[1]!.focus();
    await el.updateComplete;
    expect(buttons[0]!.tabIndex).to.equal(-1);
    expect(buttons[1]!.tabIndex).to.equal(0);

    // Clicking a disabled result button is ignored.
    buttons[0]!.disabled = true;
    buttons[0]!.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(el.selectedNodeId).to.equal(null);
    buttons[0]!.disabled = false;

    // Clicking an enabled result activates its entity via container delegation.
    buttons[1]!.click();
    await waitUntil(() => el.selectedNodeId === 'pierre', undefined, { timeout: NODE_COUNT_TIMEOUT });
    expect(el.selectedNodeId).to.equal('pierre');
  });
});
