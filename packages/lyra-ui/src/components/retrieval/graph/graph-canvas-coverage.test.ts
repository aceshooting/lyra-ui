import { twoFrames } from '../../../../test/frames.js';
import * as graphSupport from '../../../../test/graph-test-support.js';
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
  type LyraGraph,
  typeWitness,
} from '../../../../test/graph-canvas-coverage-fixtures.js';

void [fixture, expect, html, waitUntil, aTimeout, oneEvent, select, LyraGraphElement, layeredLayout, invalidateLyraTheme, ANNOUNCEMENT_SINK_ATTRIBUTE, resetMouse, sendMouse, asTestGraph, mediaQueryOverride, nodes, links, announcementSink, announcementTexts, stubPointerCapture, stubNoOwnerWindow, NODE_COUNT_TIMEOUT, ALPHA_SETTLE_TIMEOUT, waitForCanvasBackingStore, stubIntersectionObserver];

void typeWitness;

describe('coverage: render()/buildCanvasScene position fallbacks and shape-branch parity', () => {
  it("render() defaults a node's / dangling stub's still-undefined x/y to 0 across every svg template branch (regression, forced re-render)", async () => {
    const el = (await fixture(
      html`<lr-graph seed="1"></lr-graph>`
    )) as LyraGraph;
    el.nodeTypes = [{ id: 'sq', label: 'Square', shape: 'square' }];
    el.nodes = [
      { id: 'a', label: 'A', expandable: true },
      { id: 'b', label: 'B', type: 'sq' },
    ];
    el.edges = [{ source: 'a', target: 'ghost' }]; // dangling -- ghost has no matching node, stub hangs off 'a'
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 2,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );

    const a = el.simNodes.find((n) => n.id === 'a')!;
    const b = el.simNodes.find((n) => n.id === 'b')!;
    a.x = undefined;
    a.y = undefined;
    b.x = undefined;
    b.y = undefined;
    el.requestUpdate();
    await el.updateComplete;

    const circleA = el.shadowRoot!.querySelector(
      '[part="node"]'
    ) as SVGCircleElement;
    expect(circleA.getAttribute('cx')).to.equal('0');
    expect(circleA.getAttribute('cy')).to.equal('0');

    const hitA = el.shadowRoot!.querySelector(
      '[data-hit-area="node"]'
    ) as SVGLineElement;
    expect(hitA.getAttribute('x1')).to.equal('-0.5'); // (n.x??0) - NODE_HIT_SEGMENT_HALF(0.5)
    expect(hitA.getAttribute('x2')).to.equal('0.5');
    expect(hitA.getAttribute('y1')).to.equal('0');

    const nodeEls = el.shadowRoot!.querySelectorAll('[part="node"]');
    const pathB = nodeEls[1] as SVGPathElement; // shape="square" renders <path>, positioned via transform
    expect(pathB.getAttribute('transform')).to.equal('translate(0,0)');

    const labelA = el.shadowRoot!.querySelector(
      '[part="label"]'
    ) as SVGTextElement;
    expect(labelA.getAttribute('y')).to.equal('0');

    const expandIndicator = el.shadowRoot!.querySelector(
      '[part="expand-indicator"]'
    ) as SVGGElement;
    expect(expandIndicator.getAttribute('transform')).to.equal(
      'translate(0,0)'
    );

    const danglingLine = el.shadowRoot!.querySelector(
      '[part="link"][data-dangling]'
    ) as SVGLineElement;
    expect(danglingLine.getAttribute('x1')).to.equal('0');
    expect(danglingLine.getAttribute('y1')).to.equal('0');
  });

  it('a path-shaped (square) node supports click/dblclick and reflects aria-pressed identically to a circle node', async () => {
    const el = (await fixture(
      html`<lr-graph selection-mode="single"></lr-graph>`
    )) as LyraGraph;
    el.nodeTypes = [{ id: 'sq', label: 'Square', shape: 'square' }];
    el.nodes = [{ id: 'a', label: 'A', type: 'sq' }];
    el.edges = [];
    el.selectedNodeIds = ['a'];
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 1,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    const pathEl = el.shadowRoot!.querySelector(
      '[part="node"]'
    ) as SVGPathElement;
    expect(pathEl.tagName).to.equal('path');
    expect(pathEl.getAttribute('aria-pressed')).to.equal('true');

    let clickDetail: { nodeId: string } | undefined;
    let expandDetail: { nodeId: string } | undefined;
    el.addEventListener(
      'lr-node-activate',
      (e) => (clickDetail = (e as CustomEvent).detail)
    );
    el.addEventListener(
      'lr-node-expand',
      (e) => (expandDetail = (e as CustomEvent).detail)
    );
    pathEl.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(clickDetail?.nodeId).to.equal('a');
    pathEl.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(expandDetail?.nodeId).to.equal('a');

    pathEl.dispatchEvent(new MouseEvent('mouseenter'));
    expect(pathEl.hasAttribute('data-hovered')).to.be.true;
    pathEl.dispatchEvent(new MouseEvent('mouseleave'));
    expect(pathEl.hasAttribute('data-hovered')).to.be.false;
  });

  it('a path-shaped (square) node also activates via keyboard (Enter), same as a circle node', async () => {
    const el = (await fixture(html`<lr-graph></lr-graph>`)) as LyraGraph;
    el.nodeTypes = [{ id: 'sq', label: 'Square', shape: 'square' }];
    el.nodes = [{ id: 'a', label: 'A', type: 'sq' }];
    el.edges = [];
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 1,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    const pathEl = el.shadowRoot!.querySelector(
      '[part="node"]'
    ) as SVGPathElement;
    expect(pathEl.tagName).to.equal('path');

    let detail: { nodeId: string } | undefined;
    el.addEventListener(
      'lr-node-activate',
      (e) => (detail = (e as CustomEvent).detail)
    );
    pathEl.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
    );
    expect(detail?.nodeId).to.equal('a');
  });

  it('an SVG-rendered community hull applies its own sanitized color as a style override (fill true branch)', async () => {
    const el = (await fixture(html`<lr-graph></lr-graph>`)) as LyraGraph;
    el.communities = [{ id: 'team', memberIds: [], color: '#3355ff' }];
    el.nodes = [
      { id: 'a', label: 'A', communityId: 'team' },
      { id: 'b', label: 'B', communityId: 'team' },
    ];
    el.edges = [];
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 2,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    const hullEl = el.shadowRoot!.querySelector(
      '[part="hull"]'
    ) as SVGPathElement;
    expect(hullEl.style.getPropertyValue('--lr-graph-hull-fill')).to.include(
      '#3355ff'
    );
  });

  it('buildCanvasScene falls back dimmedOpacity/hullOpacity to their defaults when the token is set to a non-numeric value', async () => {
    const el = (await fixture(
      html`<lr-graph renderer="canvas" width="200" height="200"></lr-graph>`
    )) as LyraGraph;
    el.nodes = nodes;
    el.edges = links;
    el.style.setProperty('--lr-graph-dimmed-opacity', 'not-a-number');
    el.style.setProperty('--lr-graph-hull-opacity', 'not-a-number');
    await el.updateComplete;
    await waitUntil(() => !!el.shadowRoot!.querySelector('canvas'), undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    const scene = (
      el as unknown as {
        buildCanvasScene: (cs: CSSStyleDeclaration) => {
          dimmedOpacity: number;
          hullOpacity: number;
        };
      }
    ).buildCanvasScene(getComputedStyle(el));
    expect(scene.dimmedOpacity).to.equal(0.35);
    expect(scene.hullOpacity).to.equal(0.12);
  });

  it('buildCanvasScene defaults undefined node/focusHalo/keyboardFocusRing positions to 0 (regression, canvas mode)', async () => {
    const el = (await fixture(
      html`<lr-graph
        renderer="canvas"
        seed="1"
        focus-node-id="a"
        width="200"
        height="200"
      ></lr-graph>`
    )) as LyraGraph;
    el.nodes = [
      { id: 'a', label: 'A' },
      { id: 'b', label: 'B' },
    ];
    el.edges = [{ source: 'a', target: 'b' }];
    await el.updateComplete;
    await waitUntil(() => !!el.shadowRoot!.querySelector('canvas'), undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    type Internals = {
      simulation?: { stop: () => void };
      activeGraphItem: number;
    };
    (el as unknown as Internals).simulation?.stop();
    (el as unknown as Internals).activeGraphItem = 0; // node 'a' is also the keyboard-focus-ring item
    el.shadowRoot!.querySelector<HTMLButtonElement>(
      '[part="cursor-item"]'
    )!.focus();
    const a = el.simNodes.find((n) => n.id === 'a')!;
    a.x = undefined;
    a.y = undefined;

    const scene = (
      el as unknown as {
        buildCanvasScene: (cs: CSSStyleDeclaration) => {
          nodes: { x: number; y: number }[];
          focusHalo?: { x: number; y: number };
          keyboardFocusRing?: { x: number; y: number };
        };
      }
    ).buildCanvasScene(getComputedStyle(el));
    expect(scene.nodes[0]!.x).to.equal(0);
    expect(scene.nodes[0]!.y).to.equal(0);
    expect(scene.focusHalo!.x).to.equal(0);
    expect(scene.focusHalo!.y).to.equal(0);
    expect(scene.keyboardFocusRing!.x).to.equal(0);
    expect(scene.keyboardFocusRing!.y).to.equal(0);
  });
});

describe('coverage: selection and keyboard edge cases', () => {
  it('clicking a link in single selection mode emits a link-only selection intent (kind==="link" branch)', async () => {
    const el = (await fixture(
      html`<lr-graph selection-mode="single"></lr-graph>`
    )) as LyraGraph;
    el.nodes = nodes;
    el.edges = links; // a -> b, no explicit id
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 2,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    const linkEl = el.shadowRoot!.querySelector('[part="link"]') as SVGElement;
    let detail: { selectedNodeIds: string[]; selectedEdgeIds: string[] } | undefined;
    el.addEventListener(
      'lr-selection-change',
      (e) => (detail = (e as CustomEvent).detail)
    );
    linkEl.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(detail).to.deep.equal({ selectedNodeIds: [], selectedEdgeIds: ['a->b'] });
  });

  it('background click is a no-op when selectionMode is none, and again in single mode once nothing is selected (clearSelection early returns)', async () => {
    const el = (await fixture(html`<lr-graph></lr-graph>`)) as LyraGraph; // selectionMode defaults to 'none'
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
    let fired = false;
    el.addEventListener('lr-selection-change', () => (fired = true));
    const svgEl = el.shadowRoot!.querySelector('svg') as SVGSVGElement;
    svgEl.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(fired).to.equal(false); // selectionMode 'none' -- clearSelection's own early return

    el.selectionMode = 'single';
    await el.updateComplete;
    svgEl.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(fired).to.equal(false); // nothing was ever selected -- clearSelection's "already empty" early return
  });

  it('Escape on the canvas cursor-items container clears the selection (canvas mode)', async () => {
    const el = (await fixture(
      html`<lr-graph
        renderer="canvas"
        selection-mode="single"
        width="200"
        height="200"
      ></lr-graph>`
    )) as LyraGraph;
    el.nodes = nodes;
    el.edges = links;
    await el.updateComplete;
    await waitUntil(() => !!el.shadowRoot!.querySelector('canvas'), undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    el.selectedNodeIds = ['a'];
    await el.updateComplete;
    let detail: { selectedNodeIds: string[]; selectedEdgeIds: string[] } | undefined;
    el.addEventListener(
      'lr-selection-change',
      (e) => (detail = (e as CustomEvent).detail)
    );
    const cursorItems = el.shadowRoot!.querySelector(
      '[part="cursor-items"]'
    ) as HTMLElement;
    cursorItems.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    );
    expect(detail).to.deep.equal({ selectedNodeIds: [], selectedEdgeIds: [] });
  });

  it('clearing every node while one is DOM-focused resolves the pending base-focus fallback without throwing (all items removed)', async () => {
    const el = await graphSupport.mountGraphPair();
    const nodeEl = el.shadowRoot!.querySelector(
      '[part="node"]'
    ) as unknown as HTMLElement;
    nodeEl.focus();
    expect(
      el.shadowRoot!.activeElement === (nodeEl as unknown as Element)
    ).to.equal(true);

    el.nodes = [];
    el.edges = [];
    await el.updateComplete; // must not throw resolving the 'base' pendingGraphItemFocus branch
    expect(el.shadowRoot!.querySelector('[part="empty"]')).to.exist;
  });
});

describe('coverage: remaining branch gaps', () => {
  it('tweenCamera jumps in a single frame (t=1) when --lr-transition-base resolves to a non-positive duration', async () => {
    const el = (await fixture(
      html`<lr-graph width="200" height="200"></lr-graph>`
    )) as LyraGraph;
    el.nodes = nodes;
    el.edges = links;
    el.style.setProperty('--lr-transition-base', '0');
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 2,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    expect(await el.focusNode('a', { zoom: 2 })).to.equal(true);
  });

  it('redrawPickCanvas tolerates a node with still-undefined x/y in its pick-scene mapping (regression)', async () => {
    const el = (await fixture(
      html`<lr-graph
        renderer="canvas"
        seed="1"
        width="200"
        height="200"
      ></lr-graph>`
    )) as LyraGraph;
    el.nodes = nodes;
    el.edges = links;
    await el.updateComplete;
    await waitUntil(() => !!el.shadowRoot!.querySelector('canvas'), undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    (el as unknown as { simulation?: { stop: () => void } }).simulation?.stop();
    const a = el.simNodes.find((n) => n.id === 'a')!;
    a.x = undefined;
    a.y = undefined;
    expect(() =>
      (el as unknown as { redrawPickCanvas: () => void }).redrawPickCanvas()
    ).to.not.throw();
  });

  it('onCanvasPointerMove ignores a hover whose frame finds the connection/realm has changed mid-flight (no disconnect)', async () => {
    const el = (await fixture(
      html`<lr-graph
        renderer="canvas"
        seed="7"
        width="200"
        height="200"
      ></lr-graph>`
    )) as LyraGraph;
    await graphSupport.readyGraphPair(el, 'canvas');
    await waitForCanvasBackingStore(el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement);
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    const target = el.simNodes[0]!;
    const rect = canvas.getBoundingClientRect();
    canvas.dispatchEvent(
      new PointerEvent('pointermove', {
        bubbles: true,
        clientX: rect.left + target.x!,
        clientY: rect.top + target.y!,
        pointerId: 81,
      })
    );
    expect((el as unknown as { hoverFrame: { pending: boolean } }).hoverFrame.pending).to.equal(true); // a real frame is now pending
    const restore = stubNoOwnerWindow(el);
    try {
      await twoFrames();
      const tooltip = el.shadowRoot!.querySelector(
        '[part="tooltip"]'
      ) as HTMLElement;
      expect(tooltip.hasAttribute('hidden')).to.be.true; // the frame bailed instead of resolving the hover
    } finally {
      restore();
    }
  });

  it('onCanvasDblClick falls back to the geometric nearest-node search when the pick canvas misses, and no-ops off every node', async () => {
    const el = (await fixture(
      html`<lr-graph
        renderer="canvas"
        seed="7"
        width="400"
        height="300"
        style="width:400px;height:300px"
      ></lr-graph>`
    )) as LyraGraph;
    el.nodes = nodes;
    el.edges = links;
    await el.updateComplete;
    await waitUntil(() => !!el.shadowRoot!.querySelector('canvas'), undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    await waitForCanvasBackingStore(el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement);
    (el as unknown as { simulation?: { stop: () => void } }).simulation?.stop();
    const target = el.simNodes.find((n) => n.id === 'a')!;
    target.x = 100;
    target.y = 100;
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    const rect = canvas.getBoundingClientRect();
    // Deliberately stale/dirty pick canvas so hitTest() at the dblclick's own coordinates misses,
    // forcing onCanvasDblClick() onto its geometric nodeAtCanvasPoint() fallback -- exactly the
    // real-world race its own doc comment describes (browser delivers dblclick before the offscreen
    // pick canvas has painted the latest frame).
    const originalHitTest = (
      el as unknown as { hitTest: (x: number, y: number) => unknown }
    ).hitTest;
    (el as unknown as { hitTest: (x: number, y: number) => unknown }).hitTest =
      () => undefined;
    try {
      let expandDetail: { nodeId: string } | undefined;
      el.addEventListener(
        'lr-node-expand',
        (e) => (expandDetail = (e as CustomEvent).detail)
      );
      canvas.dispatchEvent(
        new MouseEvent('dblclick', {
          bubbles: true,
          clientX: rect.left + 100,
          clientY: rect.top + 100,
        })
      );
      expect(expandDetail?.nodeId).to.equal('a'); // found geometrically despite the pick-canvas miss

      expandDetail = undefined;
      canvas.dispatchEvent(
        new MouseEvent('dblclick', {
          bubbles: true,
          clientX: rect.left + 399,
          clientY: rect.top + 299,
        })
      );
      expect(expandDetail).to.be.undefined; // far from every node -- no-op
    } finally {
      (
        el as unknown as { hitTest: (x: number, y: number) => unknown }
      ).hitTest = originalHitTest;
    }
  });

  it("nodeAtCanvasPoint's distance search tolerates a node with still-undefined x/y (regression)", async () => {
    const el = (await fixture(
      html`<lr-graph renderer="canvas" width="200" height="200"></lr-graph>`
    )) as LyraGraph;
    el.nodes = nodes;
    el.edges = links;
    await el.updateComplete;
    await waitUntil(() => !!el.shadowRoot!.querySelector('canvas'), undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    const a = el.simNodes.find((n) => n.id === 'a')!;
    a.x = undefined;
    a.y = undefined;
    const nodeAtCanvasPoint = (
      el as unknown as { nodeAtCanvasPoint: (x: number, y: number) => unknown }
    ).nodeAtCanvasPoint.bind(el);
    expect(() => nodeAtCanvasPoint(0, 0)).to.not.throw();
  });

  it('updateCanvasTooltip clamps against the right/bottom canvas edges when the tooltip would overflow them (direct call)', async () => {
    const el = (await fixture(
      html`<lr-graph
        renderer="canvas"
        width="400"
        height="300"
        style="width:400px;height:300px"
      ></lr-graph>`
    )) as LyraGraph;
    el.nodes = nodes;
    el.edges = links;
    await el.updateComplete;
    await waitUntil(() => !!el.shadowRoot!.querySelector('canvas'), undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    const a = el.simNodes.find((n) => n.id === 'a')!;
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    const rect = canvas.getBoundingClientRect();
    const updateCanvasTooltip = (
      el as unknown as {
        updateCanvasTooltip: (hit: unknown, x: number, y: number) => void;
      }
    ).updateCanvasTooltip.bind(el);
    // Coordinates beyond the canvas's own bottom-right corner -- the tooltip is anchored there and
    // would overflow past the canvas's right/bottom edge without the clamp.
    updateCanvasTooltip(
      { kind: 'node', node: a },
      rect.right + 50,
      rect.bottom + 50
    );
    const tooltip = el.shadowRoot!.querySelector(
      '[part="tooltip"]'
    ) as HTMLElement;
    // The naive, unclamped position would be exactly rect.width+50 / rect.height+50 -- proving the
    // clamp branches ran is enough, without depending on the tooltip's own exact rendered box.
    expect(parseFloat(tooltip.style.left)).to.be.lessThan(rect.width + 50);
    expect(parseFloat(tooltip.style.top)).to.be.lessThan(rect.height + 50);
  });

  it("resolves a real DOM focus's pending 'base' fallback onto the still-rendered svg root when every item becomes hidden", async () => {
    const el = (await fixture(html`<lr-graph></lr-graph>`)) as LyraGraph;
    el.nodeTypes = [{ id: 'x', label: 'X' }];
    el.nodes = [
      { id: 'a', label: 'A' },
      { id: 'b', label: 'B', type: 'x' },
    ];
    el.edges = [];
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 2,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    const nodeEl = el.shadowRoot!.querySelector(
      '[part="node"]'
    ) as unknown as HTMLElement;
    nodeEl.focus();
    expect(
      el.shadowRoot!.activeElement === (nodeEl as unknown as Element)
    ).to.equal(true);

    // Hides every node (nodes.length stays > 0, so the svg root itself keeps rendering) -- the
    // previously node-focused item vanishes entirely, landing pendingGraphItemFocus on 'base' while
    // an actual [part="svg"] element still exists to receive the fallback focus() call.
    el.hiddenTypes = ['x'];
    el.nodeTypes = [{ id: 'x', label: 'X' }];
    (el as unknown as { nodes: unknown }).nodes = [
      { id: 'a', label: 'A', type: 'x' },
      { id: 'b', label: 'B', type: 'x' },
    ];
    await el.updateComplete;
    expect(el.simNodes.length).to.equal(0);
    const svgEl = el.shadowRoot!.querySelector('svg');
    expect(el.shadowRoot!.activeElement === svgEl).to.equal(true);
  });

  it('removing the focused LINK/COMMUNITY entirely falls back activeGraphItem to a plain re-clamp (graphItemIndex -1 branch)', async () => {
    const el = (await fixture(html`<lr-graph></lr-graph>`)) as LyraGraph;
    el.communities = [{ id: 'team', memberIds: ['a', 'b'] }];
    el.nodes = [
      { id: 'a', label: 'A', communityId: 'team' },
      { id: 'b', label: 'B', communityId: 'team' },
    ];
    el.edges = [{ source: 'a', target: 'b', id: 'ab' }];
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 2,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    type Internals = {
      onGraphItemFocus: (i: number) => void;
      activeGraphItem: number;
    };
    const internal = el as unknown as Internals;

    internal.onGraphItemFocus(2); // simNodes.length(2) + linkIndex(0) -- the link is the active item
    expect(internal.activeGraphItem).to.equal(2);
    el.edges = []; // the focused link is now entirely gone
    await el.updateComplete;
    expect(internal.activeGraphItem).to.be.at.least(0); // re-clamped instead of throwing/going negative

    internal.onGraphItemFocus(2); // simNodes.length(2) + simLinks.length(0) -- the hull is the active item
    expect(internal.activeGraphItem).to.equal(2);
    el.communities = []; // the focused community is now entirely gone
    await el.updateComplete;
    expect(internal.activeGraphItem).to.be.at.least(0);
  });
});

describe('coverage: focus-node-identity retention across structural change', () => {
  it("retains a focused LINK's identity by id (not raw index) across a structural nodes change that shifts its index", async () => {
    const el = (await fixture(html`<lr-graph></lr-graph>`)) as LyraGraph;
    el.nodes = [
      { id: 'a', label: 'A' },
      { id: 'b', label: 'B' },
    ];
    el.edges = [{ source: 'a', target: 'b', id: 'ab' }];
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 2,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    type Internals = {
      onGraphItemFocus: (i: number) => void;
      activeGraphItem: number;
    };
    const internal = el as unknown as Internals;
    internal.onGraphItemFocus(2); // simNodes.length(2) + linkIndex(0) -- the link is the active item
    expect(internal.activeGraphItem).to.equal(2);

    el.nodes = [
      { id: 'z', label: 'Z' },
      { id: 'a', label: 'A' },
      { id: 'b', label: 'B' },
    ];
    el.edges = [{ source: 'a', target: 'b', id: 'ab' }];
    await el.updateComplete;
    // simNodes.length is now 3 -- the SAME link ('ab') must be retained at its NEW computed index
    // (3 + 0), not left pointing at the stale raw index 2 (which would now land on a node).
    expect(internal.activeGraphItem).to.equal(3);
  });

  it("retains a focused COMMUNITY hull's identity by id across a structural change that shifts its index", async () => {
    const el = (await fixture(html`<lr-graph></lr-graph>`)) as LyraGraph;
    el.communities = [{ id: 'team', memberIds: ['a', 'b'] }];
    el.nodes = [
      { id: 'a', label: 'A', communityId: 'team' },
      { id: 'b', label: 'B', communityId: 'team' },
    ];
    el.edges = [];
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 2,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    type Internals = {
      onGraphItemFocus: (i: number) => void;
      activeGraphItem: number;
    };
    const internal = el as unknown as Internals;
    internal.onGraphItemFocus(2); // simNodes.length(2) + simLinks.length(0) -- the hull is the active item
    expect(internal.activeGraphItem).to.equal(2);

    el.nodes = [
      { id: 'z', label: 'Z' },
      { id: 'a', label: 'A', communityId: 'team' },
      { id: 'b', label: 'B', communityId: 'team' },
    ];
    await el.updateComplete;
    expect(internal.activeGraphItem).to.equal(3); // simNodes.length(3) + simLinks.length(0)
  });
});

describe('coverage: dangling link DOM-cache shrink', () => {
  it('onTick skips a dangling stub whose cached DOM line is shorter than danglingLinks (data shrinking below the cache, regression)', async () => {
    const el = (await fixture(
      html`<lr-graph seed="3"></lr-graph>`
    )) as LyraGraph;
    el.nodes = nodes; // a, b
    el.edges = [{ source: 'a', target: 'ghost' }]; // dangling -- ghost has no matching node
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 2,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    type Internals = { danglingLinkEls: unknown[]; onTick: () => void };
    const internal = el as unknown as Internals;
    expect(internal.danglingLinkEls.length).to.equal(1); // precondition
    internal.danglingLinkEls = []; // simulate a DOM-cache older than the current danglingLinks array
    expect(() => internal.onTick()).to.not.throw();
  });
});

describe('coverage: connectedCallback lazy-load resolution edge case', () => {
  it('bails out of post-load resolution when initial update completion rejects', async () => {
    const el = asTestGraph(document.createElement('lr-graph'));
    const internal = el as unknown as {
      loadLibrary(): Promise<null>;
      loading: boolean;
      loadFailed: boolean;
    };
    const originalLoader = internal.loadLibrary;
    let resolveLoad!: (value: null) => void;
    internal.loadLibrary = () => new Promise<null>((resolve) => { resolveLoad = resolve; });
    const base = Object.getPrototypeOf(LyraGraphElement.prototype) as {
      getUpdateComplete(): Promise<boolean>;
    };
    const descriptor = Object.getOwnPropertyDescriptor(base, 'getUpdateComplete');
    const originalComplete = base.getUpdateComplete;
    let rejected = false;
    try {
      document.body.appendChild(el);
      await el.updateComplete;
      // The loader awaits the base method directly; scope the rejection to this host.
      Object.defineProperty(base, 'getUpdateComplete', {
        configurable: true,
        value(this: object) {
          if (this === el) {
            rejected = true;
            return Promise.reject(new Error('synthetic initial update rejection'));
          }
          return originalComplete.call(this);
        },
      });
      resolveLoad(null);
      await waitUntil(() => rejected, 'the load continuation did not await initial completion');
      expect(internal.loading).to.equal(true);
      expect(internal.loadFailed).to.equal(false);
    } finally {
      el.remove();
      if (descriptor) Object.defineProperty(base, 'getUpdateComplete', descriptor);
      else Reflect.deleteProperty(base, 'getUpdateComplete');
      internal.loadLibrary = originalLoader;
      resolveLoad?.(null);
    }
  });
});
