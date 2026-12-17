import { expectLabelInName, reviewComponentLabels } from '../../../../test/reviewed-labels.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil, aTimeout } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-knowledge-graph-explorer.js';
import type { LyraKnowledgeGraphExplorer, LyraKnowledgeGraphExplorerEventMap } from '../../lr-knowledge-graph-explorer.js';
import type { LyraGraphCommunity, LyraGraphEdge, LyraGraphNode } from '../graph/graph.class.js';
import type { LyraGraphLegend } from '../graph-legend/graph-legend.class.js';
import type { LyraPopover } from '../../overlays/overlay/popover.class.js';
import type { LyraEntityCard } from '../entity-card/entity-card.class.js';
import type { LyraNeighborList } from '../neighbor-list/neighbor-list.class.js';
import type { LyraInput } from '../../forms/input/input.class.js';
import { NODE_COUNT_TIMEOUT, nodes, links, graphEl } from '../../../../test/knowledge-graph-explorer-fixtures.js';
import { nodeTypes, graphNodeEls, settledFixture } from '../../../../test/knowledge-graph-explorer-fixtures.js';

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

describe('lr-knowledge-graph-explorer: entity, falls', () => {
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
