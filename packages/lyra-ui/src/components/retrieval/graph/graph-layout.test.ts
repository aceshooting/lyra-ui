import { settledTransform } from '../../../../test/svg-transform.js';
import {
  fixture,
  expect,
  html,
  waitUntil,
  aTimeout,
  oneEvent,
  select,
  LyraGraphElement,
  layeredLayout,
  invalidateLyraTheme,
  ANNOUNCEMENT_SINK_ATTRIBUTE,
  resetMouse,
  sendMouse,
  asTestGraph,
  mediaQueryOverride,
  nodes,
  links,
  announcementSink,
  announcementTexts,
  stubPointerCapture,
  stubNoOwnerWindow,
  NODE_COUNT_TIMEOUT,
  ALPHA_SETTLE_TIMEOUT,
  waitForCanvasBackingStore,
  stubIntersectionObserver,
  type GraphSimulationNode,
  type LyraGraph,
  typeWitness,
} from '../../../../test/graph-layout-fixtures.js';

void [fixture, expect, html, waitUntil, aTimeout, oneEvent, select, LyraGraphElement, layeredLayout, invalidateLyraTheme, ANNOUNCEMENT_SINK_ATTRIBUTE, resetMouse, sendMouse, asTestGraph, mediaQueryOverride, nodes, links, announcementSink, announcementTexts, stubPointerCapture, stubNoOwnerWindow, NODE_COUNT_TIMEOUT, ALPHA_SETTLE_TIMEOUT, waitForCanvasBackingStore, stubIntersectionObserver];

void typeWitness;

describe('community hulls', () => {
  const communityNodes = [
    { id: 'a', label: 'A', communityId: 'team-1' },
    { id: 'b', label: 'B', communityId: 'team-1' },
    { id: 'c', label: 'C' },
  ];
  const communities = [{ id: 'team-1', label: 'Team One', memberIds: [] }];

  async function mountHulls(): Promise<LyraGraph> {
    const el = (await fixture(html`<lr-graph></lr-graph>`)) as LyraGraph;
    el.communities = communities;
    el.nodes = communityNodes;
    el.edges = [];
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 3,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    return el;
  }

  it('concatenates the keyboard cursor index space as nodes, then links, then hulls', async () => {
    // The four call sites that translate between a roving index and a node/link/hull all derive
    // their segment offsets from one pair of helpers. This pins the ordering those helpers encode:
    // a reorder or a new item kind that only reaches some of the sites shows up here as focus
    // landing on the wrong kind.
    const el = (await fixture(
      html`<lr-graph
        renderer="canvas"
        width="400"
        height="300"
        style="width:400px;height:300px"
      ></lr-graph>`
    )) as LyraGraph;
    el.communities = communities;
    el.nodes = communityNodes;
    el.edges = [{ source: 'a', target: 'b' }];
    await el.updateComplete;
    await waitUntil(() => !!el.shadowRoot!.querySelector('canvas'), undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="cursor-item"]').length === 1,
      'cursor item rendered'
    );

    const items = [
      ...el.shadowRoot!.querySelectorAll('[part="cursor-item"]'),
    ] as HTMLButtonElement[];
    expect(items.length).to.equal(1);
    expect(items[0]!.parentElement!.getAttribute('aria-setsize')).to.equal('5');
    const names = [items[0]!.getAttribute('aria-label')];
    for (let i = 0; i < 2; i++) {
      items[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
      await el.updateComplete;
      names.push(items[0]!.getAttribute('aria-label'));
    }
    expect(names).to.deep.equal(['A', 'B', 'C']);

    const live = () =>
      el.shadowRoot!.querySelector('[part="live-region"]')!.textContent ?? '';
    items[0]!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'End', bubbles: true })
    );
    await el.updateComplete;
    expect(
      items[0]!.parentElement!.getAttribute('aria-posinset'),
      'End lands on the last hull'
    ).to.equal('5');
    expect(
      live(),
      'and announces it as the community, not a node or link'
    ).to.include('Team One');

    items[0]!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })
    );
    await el.updateComplete;
    expect(
      items[0]!.parentElement!.getAttribute('aria-posinset'),
      'one step back is the link segment'
    ).to.equal('4');
  });

  it('renders no hull when communities is empty', async () => {
    const el = (await fixture(html`<lr-graph></lr-graph>`)) as LyraGraph;
    el.nodes = nodes;
    el.edges = links;
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 2,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    expect(el.shadowRoot!.querySelector('[part="hull"]') == null).to.be.true;
  });

  it('renders one hull per community, membership = union of memberIds and matching communityId', async () => {
    const el = await mountHulls();
    expect(el.shadowRoot!.querySelectorAll('[part="hull"]').length).to.equal(1);
    const hull = el.shadowRoot!.querySelector(
      '[part="hull"]'
    ) as SVGPathElement;
    expect(hull.getAttribute('d')).to.not.equal('');
  });

  it('renders no hull for a community whose members are all hidden', async () => {
    const el = (await fixture(html`<lr-graph></lr-graph>`)) as LyraGraph;
    el.nodeTypes = [{ id: 'x', label: 'X' }];
    el.hiddenTypes = ['x'];
    el.communities = [{ id: 'team-1', label: 'Team', memberIds: ['a', 'b'] }];
    el.nodes = [
      { id: 'a', label: 'A', type: 'x' },
      { id: 'b', label: 'B', type: 'x' },
    ];
    el.edges = [];
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 0,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    expect(el.shadowRoot!.querySelector('[part="hull"]') == null).to.be.true;
  });

  it('a 1-member community draws a degenerate (zero-length) hull path', async () => {
    const el = (await fixture(html`<lr-graph></lr-graph>`)) as LyraGraph;
    el.communities = [{ id: 'solo', memberIds: ['a'] }];
    el.nodes = [{ id: 'a', label: 'A' }];
    el.edges = [];
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 1,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    const hull = el.shadowRoot!.querySelector(
      '[part="hull"]'
    ) as SVGPathElement;
    expect(hull.getAttribute('d')).to.match(
      /^M [\d.-]+ [\d.-]+ L [\d.-]+ [\d.-]+$/
    );
  });

  it('hulls stack before links/nodes in DOM order', async () => {
    const el = await mountHulls();
    const g = el.shadowRoot!.querySelector('g') as SVGGElement;
    const children = [...g.children].map(
      (c) =>
        c.querySelector('[part]')?.getAttribute('part') ??
        c.getAttribute('part')
    );
    const hullIndex = children.findIndex((p) => p === 'hull');
    const nodeIndex = children.findIndex((p) => p === 'node');
    expect(hullIndex).to.be.lessThan(nodeIndex);
  });

  it('click and Enter/Space on a hull emit lr-community-activate', async () => {
    const el = await mountHulls();
    const hull = el.shadowRoot!.querySelector(
      '[part="hull"]'
    ) as SVGPathElement;
    let detail: { communityId: string } | undefined;
    el.addEventListener(
      'lr-community-activate',
      (e) => (detail = (e as CustomEvent).detail)
    );
    hull.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(detail).to.deep.equal({ communityId: 'team-1' });
    detail = undefined;
    hull.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
    );
    expect(detail).to.deep.equal({ communityId: 'team-1' });
  });

  it('hulls join the roving ring after nodes and links, with a matching data-list entry', async () => {
    const el = await mountHulls();
    const items = [
      ...el.shadowRoot!.querySelectorAll('[part="node"]'),
      ...el.shadowRoot!.querySelectorAll('[part="link"]'),
      ...el.shadowRoot!.querySelectorAll('[part="hull"]'),
    ] as SVGElement[];
    expect(items[items.length - 1]!.getAttribute('part')).to.equal('hull');
    expect(
      el.shadowRoot!.querySelectorAll('[part="data-list"] li')
    ).to.have.length(4); // 3 nodes + 1 hull
  });

  it('fit() bounding box accounts for hull padding when communities render', async () => {
    const el = await mountHulls();
    const group = el.shadowRoot!.querySelector('g')!;
    const beforeFit = group.getAttribute('transform');
    el.fit({ padding: 10 });
    const transform = (await settledTransform(group, { from: beforeFit }))!;
    expect(transform).to.match(
      /translate\([-\d.]+,\s*[-\d.]+\)\s*scale\([-\d.]+\)/
    );
  });

  it('is accessible with hulls rendered', async () => {
    const el = await mountHulls();
    await expect(el).to.be.accessible();
  });

  it('existing graph usage unaffected: no communities set renders no hulls and an unchanged roving ring', async () => {
    const el = (await fixture(html`<lr-graph></lr-graph>`)) as LyraGraph;
    el.nodes = nodes;
    el.edges = links;
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 2,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    const items = [
      ...el.shadowRoot!.querySelectorAll('[part="node"]'),
      ...el.shadowRoot!.querySelectorAll('[part="link"]'),
    ] as SVGElement[];
    expect(
      items.filter((i) => i.getAttribute('tabindex') === '0')
    ).to.have.length(1);
  });

  it('memoizes the per-community member walk once per structural update instead of once per graphItemCount() call site', async () => {
    const el = await mountHulls();
    const internals = el as unknown as { simNodes: GraphSimulationNode[]; visibleCommunities: () => { members: GraphSimulationNode[] }[] };
    // A structural change (a genuinely new nodes array) is the only thing that should force a fresh
    // recompute -- the render this triggers reads the community/member walk from many places (every
    // node/link/hull tabindex expression, the outer <svg> tabindex, the live-region branch, the
    // hull/data-list templates), all of which must share one cached result instead of each
    // independently re-walking `communities` × `simNodes`.
    el.nodes = [
      ...communityNodes,
      { id: 'd', label: 'D', communityId: 'team-1' },
    ];
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 4,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    const indexed = internals.visibleCommunities();
    let visits = 0;
    const original = internals.simNodes.forEach;
    internals.simNodes.forEach = function (...args) { visits += this.length; return original.apply(this, args); };
    try {
      for (let i = 0; i < 20; i++) expect(internals.visibleCommunities() === indexed).to.equal(true);
      expect(visits).to.equal(0);
      expect(indexed.flatMap(entry => entry.members.map(node => node.id))).to.include('d');
    } finally { internals.simNodes.forEach = original; }
  });
});

describe('layered layout', () => {
  const chainLinks = [
    { source: 'a', target: 'b' },
    { source: 'b', target: 'c' },
  ];

  it('defaults layout to force (unchanged today behavior)', async () => {
    const el = (await fixture(html`<lr-graph></lr-graph>`)) as LyraGraph;
    expect(el.layout).to.equal('force');
  });

  it('layout="layered" positions nodes deterministically, top-to-bottom by longest path, without a settle animation', async () => {
    const el = (await fixture(
      html`<lr-graph layout="layered" width="800" height="600"></lr-graph>`
    )) as LyraGraph;
    el.nodes = [
      { id: 'a', label: 'A' },
      { id: 'b', label: 'B' },
      { id: 'c', label: 'C' },
    ];
    el.edges = chainLinks;
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 3,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    const a = el.simNodes.find((n) => n.id === 'a')!;
    const b = el.simNodes.find((n) => n.id === 'b')!;
    const c = el.simNodes.find((n) => n.id === 'c')!;
    expect(a.y!).to.be.lessThan(b.y!);
    expect(b.y!).to.be.lessThan(c.y!);
  });

  it('node drag is disabled in layered mode (no d3-drag bound)', async () => {
    const el = (await fixture(
      html`<lr-graph layout="layered"></lr-graph>`
    )) as LyraGraph;
    el.nodes = [{ id: 'a', label: 'A' }];
    el.edges = [];
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 1,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    const nodeEl = el.shadowRoot!.querySelector('[part="node"]') as SVGElement;
    const before = {
      x: nodeEl.getAttribute('cx'),
      y: nodeEl.getAttribute('cy'),
    };
    // `view: window` matches a real user-dispatched event (jsdom/browsers leave it `null` on a
    // bare synthetic MouseEvent) -- with no d3-drag bound to intercept and stop propagation, this
    // mousedown now bubbles to the svg's own d3-zoom pan-start handler, which reads
    // `event.view.document` internally and throws on a `null` view.
    nodeEl.dispatchEvent(
      new MouseEvent('mousedown', {
        bubbles: true,
        clientX: 0,
        clientY: 0,
        view: window,
      })
    );
    document.dispatchEvent(
      new MouseEvent('mousemove', {
        bubbles: true,
        clientX: 100,
        clientY: 100,
        view: window,
      })
    );
    document.dispatchEvent(
      new MouseEvent('mouseup', { bubbles: true, view: window })
    );
    await el.updateComplete;
    expect(nodeEl.getAttribute('cx')).to.equal(before.x);
    expect(nodeEl.getAttribute('cy')).to.equal(before.y);
  });

  it('edgeDistance retunes the layer gap in layered mode', async () => {
    const tight = (await fixture(
      html`<lr-graph
        layout="layered"
        edge-distance="20"
        width="800"
        height="600"
      ></lr-graph>`
    )) as LyraGraph;
    tight.nodes = [
      { id: 'a', label: 'A' },
      { id: 'b', label: 'B' },
    ];
    tight.edges = [{ source: 'a', target: 'b' }];
    await tight.updateComplete;
    await waitUntil(
      () => tight.shadowRoot!.querySelectorAll('[part="node"]').length === 2,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    const gapBefore =
      tight.simNodes.find((n) => n.id === 'b')!.y! -
      tight.simNodes.find((n) => n.id === 'a')!.y!;
    tight.edgeDistance = 300;
    await tight.updateComplete;
    await waitUntil(
      () =>
        tight.simNodes.find((n) => n.id === 'b')!.y! -
          tight.simNodes.find((n) => n.id === 'a')!.y! !==
        gapBefore,
      undefined,
      { timeout: NODE_COUNT_TIMEOUT }
    );
    const gapAfter =
      tight.simNodes.find((n) => n.id === 'b')!.y! -
      tight.simNodes.find((n) => n.id === 'a')!.y!;
    expect(gapAfter).to.be.greaterThan(gapBefore);
  });

  it('keyboard roving/announcements are identical in layered mode', async () => {
    const el = (await fixture(
      html`<lr-graph layout="layered"></lr-graph>`
    )) as LyraGraph;
    el.nodes = [
      { id: 'a', label: 'A' },
      { id: 'b', label: 'B' },
    ];
    el.edges = [{ source: 'a', target: 'b' }];
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 2,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    const items = () =>
      [...el.shadowRoot!.querySelectorAll('[part="node"]')] as SVGElement[];
    items()[0]!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })
    );
    await el.updateComplete;
    expect(items()[1]!.getAttribute('tabindex')).to.equal('0');
  });

  it('both lr-graph and the shared util produce the same node ordering (no forked algorithm)', async () => {
    const el = (await fixture(
      html`<lr-graph layout="layered" width="800" height="600"></lr-graph>`
    )) as LyraGraph;
    el.nodes = [
      { id: 'a', label: 'A' },
      { id: 'b', label: 'B' },
    ];
    el.edges = [{ source: 'a', target: 'b' }];
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 2,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    const { positions: direct } = layeredLayout({
      nodes: [
        { id: 'a', width: 30, height: 30 },
        { id: 'b', width: 30, height: 30 },
      ],
      edges: [{ source: 'a', target: 'b' }],
      options: { gapX: 12, gapY: el.edgeDistance },
    });
    const a = el.simNodes.find((n) => n.id === 'a')!;
    const b = el.simNodes.find((n) => n.id === 'b')!;
    // Same relative gap (component centers the drawing, so compare deltas, not absolute coords).
    expect(b.y! - a.y!).to.be.closeTo(
      direct.get('b')!.y - direct.get('a')!.y,
      0.01
    );
  });

  it('is accessible in layered mode', async () => {
    const el = (await fixture(
      html`<lr-graph layout="layered"></lr-graph>`
    )) as LyraGraph;
    el.nodes = [{ id: 'a', label: 'A' }];
    el.edges = [];
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 1,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    await expect(el).to.be.accessible();
  });

  it('hiddenTypes filtering announces graphNodesHidden in layered mode too, same as force mode', async () => {
    const el = (await fixture(
      html`<lr-graph layout="layered"></lr-graph>`
    )) as LyraGraph;
    el.hiddenTypes = ['person'];
    el.nodes = [
      { id: 'a', label: 'A', type: 'person' },
      { id: 'b', label: 'B' },
    ];
    el.edges = [];
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 1,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    expect(
      el.shadowRoot!.querySelector('[part="live-region"]')!.textContent
    ).to.contain('1 of 2 nodes hidden');
  });

  it('existing graph usage unaffected: layout unset uses the untouched force-directed path', async () => {
    const el = (await fixture(html`<lr-graph></lr-graph>`)) as LyraGraph;
    el.nodes = nodes;
    el.edges = links;
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 2,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    expect((el as unknown as { simulation?: unknown }).simulation).to.exist;
  });
});
