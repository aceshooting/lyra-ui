import { nextFrame, twoFrames } from '../../../../test/frames.js';
import * as graphSupport from '../../../../test/graph-test-support.js';
const { fixture, expect, html, waitUntil, aTimeout, oneEvent, select, LyraGraphElement, layeredLayout, invalidateLyraTheme, ANNOUNCEMENT_SINK_ATTRIBUTE, resetMouse, sendMouse, asTestGraph, mediaQueryOverride, nodes, links, announcementSink, announcementTexts, stubPointerCapture, stubNoOwnerWindow, NODE_COUNT_TIMEOUT, ALPHA_SETTLE_TIMEOUT, waitForCanvasBackingStore, stubIntersectionObserver } = graphSupport;
void [fixture, expect, html, waitUntil, aTimeout, oneEvent, select, LyraGraphElement, layeredLayout, invalidateLyraTheme, ANNOUNCEMENT_SINK_ATTRIBUTE, resetMouse, sendMouse, asTestGraph, mediaQueryOverride, nodes, links, announcementSink, announcementTexts, stubPointerCapture, stubNoOwnerWindow, NODE_COUNT_TIMEOUT, ALPHA_SETTLE_TIMEOUT, waitForCanvasBackingStore, stubIntersectionObserver];
type GraphSimulationNode = graphSupport.GraphSimulationNode;
type GraphSimulationLink = graphSupport.GraphSimulationLink;
type LyraGraph = graphSupport.LyraGraph;
type LyraGraphEdge = graphSupport.LyraGraphEdge;
type LyraGraphNode = graphSupport.LyraGraphNode;
type LyraGraphNodeLabelsMode = graphSupport.LyraGraphNodeLabelsMode;
type D3SimulationLinkDatum<Node extends D3SimulationNodeDatum> =
  graphSupport.D3SimulationLinkDatum<Node>;
type D3SimulationNodeDatum = graphSupport.D3SimulationNodeDatum;
const typeWitness: [GraphSimulationNode, GraphSimulationLink, LyraGraph, LyraGraphEdge, LyraGraphNode, LyraGraphNodeLabelsMode, D3SimulationLinkDatum<GraphSimulationNode>, D3SimulationNodeDatum] | null = null;
void typeWitness;

describe('data-list aria-label localization', () => {
  it('defaults the data-list aria-label to the built-in English "Graph data"', async () => {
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
    const list = el.shadowRoot!.querySelector(
      '[part="data-list"]'
    ) as HTMLElement;
    expect(list.getAttribute('aria-label')).to.equal('Graph data');
  });

  it('localizes the data-list aria-label via .strings (graphDataList)', async () => {
    const el = (await fixture(
      html`<lr-graph
        .strings=${{ graphDataList: 'Données du graphe' }}
      ></lr-graph>`
    )) as LyraGraph;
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
    const list = el.shadowRoot!.querySelector(
      '[part="data-list"]'
    ) as HTMLElement;
    expect(list.getAttribute('aria-label')).to.equal('Données du graphe');
  });
});

describe('RTL keyboard navigation', () => {
  // In RTL, ArrowLeft advances and ArrowRight goes back.
  it('swaps ArrowLeft/ArrowRight roving-tabindex navigation under dir="rtl"', async () => {
    const wrapper = (await fixture(
      html`<div dir="rtl"><lr-graph></lr-graph></div>`
    )) as HTMLDivElement;
    const el = asTestGraph(wrapper.querySelector('lr-graph')!);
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

    const items = () =>
      [
        ...el.shadowRoot!.querySelectorAll('[part="node"]'),
        ...el.shadowRoot!.querySelectorAll('[part="link"]'),
      ] as SVGElement[];

    // In RTL, ArrowRight stays clamped at the first item.
    items()[0]!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })
    );
    await el.updateComplete;
    expect(items()[0]!.getAttribute('tabindex')).to.equal('0');

    // ArrowLeft is the "forward" physical key under RTL -- advances to the next item.
    items()[0]!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })
    );
    await el.updateComplete;
    expect(items()[1]!.getAttribute('tabindex')).to.equal('0');

    // ArrowRight then moves back to the previous item.
    items()[1]!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })
    );
    await el.updateComplete;
    expect(items()[0]!.getAttribute('tabindex')).to.equal('0');
  });
});

describe('dimming (adjacency highlight)', () => {
  async function mountDimmable(): Promise<LyraGraph> {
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
    return el;
  }

  it('defaults dimmedNodeIds/dimmedEdgeIds to empty arrays: no data-dimmed anywhere', async () => {
    const el = await mountDimmable();
    expect(el.dimmedNodeIds).to.deep.equal([]);
    expect(el.dimmedEdgeIds).to.deep.equal([]);
    expect(el.shadowRoot!.querySelector('[data-dimmed]') === null).to.be.true;
  });

  it('applies data-dimmed to a matching node, not to an unmatched one', async () => {
    const el = await mountDimmable();
    el.dimmedNodeIds = ['b'];
    await el.updateComplete;
    const [nodeA, nodeB] = [
      ...el.shadowRoot!.querySelectorAll('[part="node"]'),
    ] as SVGElement[];
    expect(nodeA!.hasAttribute('data-dimmed')).to.be.false;
    expect(nodeB!.hasAttribute('data-dimmed')).to.be.true;
  });

  it('is visibly dimmed by default -- no host styling required to see the effect', async () => {
    const el = await mountDimmable();
    el.dimmedNodeIds = ['b'];
    await el.updateComplete;
    const nodeB = el.shadowRoot!.querySelectorAll(
      '[part="node"]'
    )[1] as SVGElement;
    const opacity = Number(getComputedStyle(nodeB).opacity);
    expect(opacity).to.be.greaterThan(0);
    expect(opacity).to.be.lessThan(1);
  });

  it('applies data-dimmed to a matching link via its linkKey (id, else source->target)', async () => {
    const el = await mountDimmable();
    el.dimmedEdgeIds = ['a->b'];
    await el.updateComplete;
    const linkEl = el.shadowRoot!.querySelector(
      '[part="link"]:not([data-dangling])'
    ) as SVGElement;
    expect(linkEl.hasAttribute('data-dimmed')).to.be.true;
  });

  it('never self-mutates dimmedNodeIds/dimmedEdgeIds -- purely controlled, like selectedNodeIds', async () => {
    const el = await mountDimmable();
    el.dimmedNodeIds = ['a'];
    el.dimmedEdgeIds = ['a->b'];
    await el.updateComplete;
    const nodeEl = el.shadowRoot!.querySelector('[part="node"]') as SVGElement;
    nodeEl.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(el.dimmedNodeIds).to.deep.equal(['a']);
    expect(el.dimmedEdgeIds).to.deep.equal(['a->b']);
  });

  it('data-dimmed and data-selected can coexist on the same element independently', async () => {
    const el = await mountDimmable();
    el.selectionMode = 'multiple';
    el.selectedNodeIds = ['a'];
    el.dimmedNodeIds = ['a'];
    await el.updateComplete;
    const nodeEl = el.shadowRoot!.querySelector('[part="node"]') as SVGElement;
    expect(nodeEl.hasAttribute('data-selected')).to.be.true;
    expect(nodeEl.hasAttribute('data-dimmed')).to.be.true;
  });

  it('existing rendering is byte-identical when dimmedNodeIds/dimmedEdgeIds are left unset', async () => {
    const el = await mountDimmable();
    const nodeEl = el.shadowRoot!.querySelector('[part="node"]') as SVGElement;
    expect(nodeEl.hasAttribute('data-dimmed')).to.be.false;
    expect(nodeEl.getAttribute('style') || '').to.not.include('dimmed');
  });

  it('is accessible with dimming applied', async () => {
    const el = await mountDimmable();
    el.dimmedNodeIds = ['a'];
    el.dimmedEdgeIds = ['a->b'];
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });
});

// Lifecycle and gesture boundaries in graph.class.ts and graph-canvas.ts.

describe('coverage: canvas lifecycle (reconnect/disconnect edge cases)', () => {
  it('reconnecting a canvas-mode instance (e.g. a drag-and-drop reparent) re-arms the resize watcher and marks the canvas dirty', async () => {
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
    await graphSupport.waitForCanvasBackingStore(el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement);
    await nextFrame();

    const observerBefore = graphSupport.graphWork(el).viewport.hostResizeObserver;
    expect(observerBefore).to.exist;

    const otherContainer = document.createElement('div');
    document.body.appendChild(otherContainer);
    otherContainer.appendChild(el); // fires disconnectedCallback then connectedCallback synchronously

    expect(graphSupport.graphWork(el).viewport.hostResizeObserver).to.exist;
    // Re-armed, not merely reused -- watchHostResize() always builds a fresh observer.
    expect(graphSupport.graphWork(el).viewport.hostResizeObserver).to.not.equal(
      observerBefore
    );
    expect(graphSupport.graphWork(el).canvasSurface.canvasScene).to.be.undefined; // markCanvasDirty() cleared the cache

    otherContainer.remove();
  });

  it('removing a canvas-mode instance while a hover is still coalesced (pending rAF) cancels the frame instead of leaking it', async () => {
    const el = (await fixture(
      html`<lr-graph
        renderer="canvas"
        seed="7"
        width="400"
        height="300"
        style="width:400px;height:300px"
      ></lr-graph>`
    )) as LyraGraph;
    await graphSupport.readyGraphPair(el, 'canvas');
    await graphSupport.waitForCanvasBackingStore(el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement);
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    const target = el.simNodes[0]!;
    const rect = canvas.getBoundingClientRect();
    canvas.dispatchEvent(
      new PointerEvent('pointermove', {
        bubbles: true,
        clientX: rect.left + target.x!,
        clientY: rect.top + target.y!,
        pointerId: 30,
      })
    );
    expect(graphSupport.graphWork(el).canvasSurface.hoverFrame.pending).to.equal(true);
    el.remove();
    expect(graphSupport.graphWork(el).canvasSurface.hoverFrame.pending).to.equal(false);
    // The canceled frame must never fire and resurrect state on a now-detached instance.
    // wait-reason: negative assertion, the canceled hover frame must never fire on the detached instance
    await aTimeout(50);
  });
});

describe('canvas visibility gating (perf)', () => {
  it('gates canvas redraw behind IntersectionObserver visibility -- no draws while off-screen, catches up once visible again', async () => {
    const io = stubIntersectionObserver();
    try {
      // A seed settles synchronously so background ticks cannot race the offscreen draw count.
      const el = (await fixture(
        html`<lr-graph
          renderer="canvas"
          seed="7"
          width="200"
          height="200"
          style="width:200px;height:200px"
        ></lr-graph>`
      )) as LyraGraph;
      el.nodes = nodes;
      el.edges = links;
      await el.updateComplete;
      await waitUntil(
        () => !!el.shadowRoot!.querySelector('canvas'),
        undefined,
        { timeout: NODE_COUNT_TIMEOUT }
      );

      expect(io.observedTargets).to.include(el);
      const latest = io.instances[io.instances.length - 1]!;
      const internals = graphSupport.graphWork(el);
      const originalDraw = internals.canvasSurface.drawCanvas.bind(internals.canvasSurface);
      let drawCalls = 0;
      internals.canvasSurface.drawCanvas = () => {
        drawCalls++;
        originalDraw();
      };
      await twoFrames();
      // Drain any deferred settle draw and viewport change.
      await waitUntil(
        () => internals.canvasSurface.canvasDrawFrame.pending === false && internals.viewport.viewportChangeFrame.pending === false,
        'in-flight canvas frames drained'
      );
      await twoFrames();
      drawCalls = 0;

      // Report off-screen, then request a redraw the way a drag/resize would.
      latest.callback(
        [{ isIntersecting: true }, { isIntersecting: false }] as IntersectionObserverEntry[],
        latest as unknown as IntersectionObserver
      );
      internals.canvasSurface.markCanvasDirty();
      // wait-reason: negative assertion, no redraw may happen while off-screen across several animation frames
      await aTimeout(100); // several animation frames' worth of headroom
      expect(drawCalls, 'no redraw should happen while off-screen').to.equal(0);

      // Returning onscreen must flush the deferred draw.
      latest.callback(
        [{ isIntersecting: false }, { isIntersecting: true }] as IntersectionObserverEntry[],
        latest as unknown as IntersectionObserver
      );
      await waitUntil(() => drawCalls > 0, 'deferred draw issued once visible again');
      expect(
        drawCalls,
        'becoming visible again must issue the deferred draw'
      ).to.be.greaterThan(0);
    } finally {
      io.restore();
    }
  });

  it('disconnects the IntersectionObserver on disconnectedCallback', async () => {
    const io = stubIntersectionObserver();
    try {
      const el = (await fixture(
        html`<lr-graph renderer="canvas"></lr-graph>`
      )) as LyraGraph;
      await el.updateComplete;
      const latest = io.instances[io.instances.length - 1]!;
      expect(latest.disconnected).to.be.false;
      el.remove();
      expect(latest.disconnected).to.be.true;
    } finally {
      io.restore();
    }
  });

  it('uses the latest intersection and treats an empty batch as visible after returning to 2D', async () => {
    const io = stubIntersectionObserver();
    try {
      const el = (await fixture(
        html`<lr-graph view="list" renderer="canvas"></lr-graph>`
      )) as LyraGraph;
      el.view = '2d';
      await el.updateComplete;
      const latest = io.instances[io.instances.length - 1]!;
      const internal = graphSupport.graphWork(el);

      // Start false to distinguish fallback true from the initial default.
      latest.callback(
        [{ isIntersecting: true }, { isIntersecting: false }] as IntersectionObserverEntry[],
        latest as unknown as IntersectionObserver
      );
      expect(internal.viewport.visible).to.be.false;

      // Only the fake observer can deliver an empty entry list for an observed target.
      latest.callback([], latest as unknown as IntersectionObserver);
      expect(internal.viewport.visible).to.be.true;
    } finally {
      io.restore();
    }
  });
});

describe('lifecycle: super calls', () => {
  it('calls super.willUpdate()/super.updated() so a future shared mixin layered under LyraElement keeps running', async () => {
    // The inherited lifecycle methods are no-ops, so spy on them to verify both super calls.
    const proto = Object.getPrototypeOf(LyraGraphElement.prototype) as {
      willUpdate?: (changed: unknown) => void;
      updated?: (changed: unknown) => void;
    };
    const hadOwnWillUpdate = Object.prototype.hasOwnProperty.call(
      proto,
      'willUpdate'
    );
    const hadOwnUpdated = Object.prototype.hasOwnProperty.call(
      proto,
      'updated'
    );
    const originalWillUpdate = proto.willUpdate;
    const originalUpdated = proto.updated;
    let willUpdateCalls = 0;
    let updatedCalls = 0;
    proto.willUpdate = function (this: unknown, changed: unknown) {
      willUpdateCalls++;
      originalWillUpdate?.call(this, changed);
    };
    proto.updated = function (this: unknown, changed: unknown) {
      updatedCalls++;
      originalUpdated?.call(this, changed);
    };
    try {
      const el = (await fixture(html`<lr-graph></lr-graph>`)) as LyraGraph;
      await el.updateComplete;
      expect(willUpdateCalls).to.be.greaterThan(0);
      expect(updatedCalls).to.be.greaterThan(0);
    } finally {
      if (hadOwnWillUpdate) proto.willUpdate = originalWillUpdate;
      else delete proto.willUpdate;
      if (hadOwnUpdated) proto.updated = originalUpdated;
      else delete proto.updated;
    }
  });
});

describe('coverage: private-helper direct branches', () => {
  it('falls back nodeRadius to the clamped default average when radius is non-finite (NaN)', async () => {
    const el = (await fixture(html`<lr-graph></lr-graph>`)) as LyraGraph;
    el.nodes = [{ id: 'a', label: 'A', radius: Number.NaN }];
    el.edges = [];
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 1,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    const r = Number(
      (
        el.shadowRoot!.querySelector('[part="node"]') as SVGCircleElement
      ).getAttribute('r')
    );
    expect(r).to.be.at.least(6);
    expect(r).to.be.at.most(24);
  });

  it('tweenCamera resolves false without animating when d3/zoomedEl/zoomBehavior are unavailable', async () => {
    // Public callers precheck d3. Exercise the tween's own guard on a loaded graph without it.
    const el = asTestGraph(await fixture(html`<lr-graph .nodes=${[{ id: 'a' }]}></lr-graph>`));
    await waitUntil(() => el.shadowRoot!.querySelector('[part="node"]') !== null, undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    const { viewport } = el as unknown as {
      viewport: { d3?: unknown; tweenCamera: (fn: () => unknown) => Promise<boolean> };
    };
    viewport.d3 = undefined;
    expect(await viewport.tweenCamera(() => ({ k: 1, x: 0, y: 0 }))).to.be.false;
  });

  it('linkKey/linkAccessibleText/onLinkClick fall back to String(source/target) for a raw (unresolved) id pair', async () => {
    // Public links resolve to objects. Exercise the string IDs also allowed by
    // SimulationLinkDatum directly.
    const el = (await fixture(html`<lr-graph></lr-graph>`)) as LyraGraph;
    const raw = { source: 'raw-a', target: 'raw-b' };
    const key = graphSupport.graphWork(el).scene.linkKey(
      raw
    );
    expect(key).to.equal('raw-a->raw-b');
    const text = graphSupport.graphWork(el).scene.linkAccessibleText(raw);
    expect(text).to.equal('Link from raw-a to raw-b');

    let detail: { sourceNodeId: string; targetNodeId: string } | undefined;
    el.addEventListener(
      'lr-edge-activate',
      (e) => (detail = (e as CustomEvent).detail)
    );
    graphSupport.graphWork(el).actions.onLinkClick(raw);
    expect(detail).to.deep.equal({
      sourceNodeId: 'raw-a',
      targetNodeId: 'raw-b',
    });
  });

  it('onLinkEnter/onLinkLeave resolve raw string source/target ids the same way', async () => {
    const el = (await fixture(html`<lr-graph></lr-graph>`)) as LyraGraph;
    const raw = { source: 'raw-a', target: 'raw-b' };
    const fakeEl = document.createElement('div');

    let enterDetail: { sourceNodeId: string; targetNodeId: string } | undefined;
    el.addEventListener(
      'lr-edge-enter',
      (e) => (enterDetail = (e as CustomEvent).detail)
    );
    (
      el as unknown as { actions: { onLinkEnter: (l: unknown, e: unknown) => void }; }
    ).actions.onLinkEnter(raw, { currentTarget: fakeEl });
    expect(enterDetail).to.deep.equal({
      sourceNodeId: 'raw-a',
      targetNodeId: 'raw-b',
    });
    expect(fakeEl.hasAttribute('data-hovered')).to.be.true;

    let leaveDetail: { sourceNodeId: string; targetNodeId: string } | undefined;
    el.addEventListener(
      'lr-edge-leave',
      (e) => (leaveDetail = (e as CustomEvent).detail)
    );
    (
      el as unknown as { actions: { onLinkLeave: (l: unknown, e: unknown) => void }; }
    ).actions.onLinkLeave(raw, { currentTarget: fakeEl });
    expect(leaveDetail).to.deep.equal({
      sourceNodeId: 'raw-a',
      targetNodeId: 'raw-b',
    });
    expect(fakeEl.hasAttribute('data-hovered')).to.be.false;
  });

  it('linkCoordinates/edgeLabelPosition handle a zero-length link (coincident source/target) without dividing by zero', async () => {
    const el = (await fixture(html`<lr-graph></lr-graph>`)) as LyraGraph;
    const coincident = {
      source: { x: 5, y: 5 },
      target: { x: 5, y: 5 },
      directed: true,
    };
    const coords = (
      el as unknown as {
        scene: {
          linkCoordinates: (l: unknown) => {
            x1: number;
            y1: number;
            x2: number;
            y2: number;
          };
        };
      }
    ).scene.linkCoordinates(coincident);
    expect(coords).to.deep.equal({ x1: 5, y1: 5, x2: 5, y2: 5 });

    const pos = (
      el as unknown as {
        scene: { edgeLabelPosition: (l: unknown) => { x: number; y: number }; };
      }
    ).scene.edgeLabelPosition(coincident);
    expect(pos).to.deep.equal({ x: 5, y: 5 });
  });

  it('evicts the oldest edgeLabelWidth cache entry once EDGE_LABEL_WIDTH_CACHE_MAX distinct labels have been measured', async () => {
    const el = (await fixture(html`<lr-graph></lr-graph>`)) as LyraGraph;
    const scene = graphSupport.graphWork(el).scene;
    const cache = graphSupport.graphWork(el).scene.edgeLabelWidthCache;
    for (let i = 0; i < 513; i++) scene.edgeLabelWidth(`label-${i}`);
    expect(cache.size).to.equal(512);
    expect(cache.has('label-0')).to.be.false; // oldest evicted
    expect(cache.has('label-512')).to.be.true;
  });

  it('edgeLabelFontPx resolves px, rem, and em tokens against their live font sizes', async () => {
    const el = (await fixture(html`<lr-graph></lr-graph>`)) as LyraGraph;
    const scene = graphSupport.graphWork(el).scene;
    el.style.setProperty('--lr-font-size-2xs', '12px');
    expect(scene.edgeLabelFontPx()).to.equal(12);
    const previousRootFontSize = document.documentElement.style.fontSize;
    const previousOwnFontSize = el.style.fontSize;
    try {
      document.documentElement.style.fontSize = '20px';
      el.style.setProperty('--lr-font-size-2xs', '0.5rem');
      expect(scene.edgeLabelFontPx()).to.equal(10);
      el.style.fontSize = '24px';
      el.style.setProperty('--lr-font-size-2xs', '0.5em');
      expect(scene.edgeLabelFontPx()).to.equal(12);
    } finally {
      document.documentElement.style.fontSize = previousRootFontSize;
      el.style.fontSize = previousOwnFontSize;
    }
    el.style.setProperty('--lr-font-size-2xs', 'not-a-number');
    expect(scene.edgeLabelFontPx()).to.equal(10);
  });

  it('falls back to the default edge-label size for a unit with no resolvable pixel length, instead of measuring it as pixels', async () => {
    const el = (await fixture(html`<lr-graph></lr-graph>`)) as LyraGraph;
    const scene = graphSupport.graphWork(el).scene;
    // An unknown unit must fall back to the documented size rather than becoming 8px.
    el.style.setProperty('--lr-font-size-2xs', '8pt');
    expect(scene.edgeLabelFontPx()).to.equal(10);
    el.style.setProperty('--lr-font-size-2xs', '3ch');
    expect(scene.edgeLabelFontPx()).to.equal(10);
  });

  it('resolves an em-unit token against the root font size when the own font-size cannot be parsed', async () => {
    const el = (await fixture(html`<lr-graph></lr-graph>`)) as LyraGraph;
    const scene = graphSupport.graphWork(el).scene;
    const originalGetComputedStyle = window.getComputedStyle;
    const previousRootFontSize = document.documentElement.style.fontSize;
    document.documentElement.style.fontSize = '32px';
    window.getComputedStyle = ((element: Element) => {
      if (element === el) {
        return {
          fontSize: '',
          getPropertyValue: (name: string) =>
            name === '--lr-font-size-2xs' ? '2em' : '',
        } as CSSStyleDeclaration;
      }
      return originalGetComputedStyle(element);
    }) as typeof window.getComputedStyle;
    try {
      // With inherited font size, em follows the live 32px root.
      expect(scene.edgeLabelFontPx()).to.equal(64);
    } finally {
      window.getComputedStyle = originalGetComputedStyle;
      document.documentElement.style.fontSize = previousRootFontSize;
    }
  });

  it('graphItemText returns an empty string for an out-of-range index (past every node/link/hull)', async () => {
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
    const text = graphSupport.graphWork(el).scene.graphItemText(999);
    expect(text).to.equal('');
  });

  it('onGraphItemFocus/focusGraphItem no-op when graphItemCount() is 0 (every node hidden)', async () => {
    const el = (await fixture(html`<lr-graph></lr-graph>`)) as LyraGraph;
    el.nodeTypes = [{ id: 'x', label: 'X' }];
    el.hiddenTypes = ['x'];
    el.nodes = [{ id: 'a', label: 'A', type: 'x' }];
    el.edges = [];
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 0,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );

    graphSupport.graphWork(el).activeGraphItem = 5; // sentinel to detect "left unchanged"
    graphSupport.graphWork(el).actions.onGraphItemFocus(0);
    expect(graphSupport.graphWork(el).activeGraphItem).to.equal(5);
    graphSupport.graphWork(el).actions.focusGraphItem(0);
    expect(graphSupport.graphWork(el).activeGraphItem).to.equal(5);

    let fired = false;
    graphSupport.graphWork(el).actions.onGraphKeyDown(
      new KeyboardEvent('keydown', { key: 'ArrowRight' }),
      0,
      () => (fired = true)
    );
    expect(fired).to.be.false;
  });

  it('an unhandled key on a node/link falls through onGraphKeyDown without moving the roving tab stop', async () => {
    const el = await graphSupport.mountGraphPair();
    const nodeEl = el.shadowRoot!.querySelector('[part="node"]') as SVGElement;
    const reserved = new KeyboardEvent('keydown', {
      key: 'ArrowRight', altKey: true, bubbles: true, cancelable: true,
    });
    nodeEl.dispatchEvent(reserved);
    await el.updateComplete;
    expect(reserved.defaultPrevented).to.equal(false);
    expect(nodeEl.getAttribute('tabindex')).to.equal('0');
    nodeEl.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'PageDown', bubbles: true })
    );
    await el.updateComplete;
    expect(nodeEl.getAttribute('tabindex')).to.equal('0'); // unchanged -- no branch matched, so onGraphKeyDown just returns
  });

  it('updateEdgeLabelZoomGate no-ops when gEl is unset (canvas mode has no bound <g>)', async () => {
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
    expect(() =>
      graphSupport.graphWork(el).svgSurface.updateEdgeLabelZoomGate(5)
    ).to.not.throw();
  });

  it('graphItemText returns an empty string for a negative index (simNodes[-1] is undefined despite -1 < simNodes.length)', async () => {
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
    const text = graphSupport.graphWork(el).scene.graphItemText(-1);
    expect(text).to.equal('');
  });

  it('graphItemText returns an empty string for a fractional index landing past simNodes but short of simLinks.length', async () => {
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
    // With two nodes and one link, index 2.5 reaches the link branch but array index 0.5 is
    // absent.
    const text = graphSupport.graphWork(el).scene.graphItemText(2.5);
    expect(text).to.equal('');
  });

  it('onNodeClick emits a fallback (0,0) position for a node with no settled x/y yet', async () => {
    const el = (await fixture(html`<lr-graph></lr-graph>`)) as LyraGraph;
    let detail: { nodeId: string; x: number; y: number } | undefined;
    el.addEventListener(
      'lr-node-activate',
      (e) => (detail = (e as CustomEvent).detail)
    );
    graphSupport.graphWork(el).actions.onNodeClick(
      { id: 'unsettled' }
    );
    expect(detail).to.deep.equal({ nodeId: 'unsettled', x: 0, y: 0 });
  });

  it('applyInteractions skips (re)binding a stale node element with no matching simNodes entry (data shrinking ahead of a re-render)', async () => {
    const el = (await fixture(html`<lr-graph></lr-graph>`)) as LyraGraph;
    el.nodes = [
      { id: 'a', label: 'A' },
      { id: 'b', label: 'B' },
      { id: 'c', label: 'C' },
    ];
    el.edges = [];
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 3,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    const internal = graphSupport.graphWork(el);
    const fullSimNodes = internal.simNodes;
    // Reset as on rebuild. Count bindings for both shapes and expanded hit areas.
    internal.scene.boundNodeEls = new WeakSet();
    const originalAdd = internal.scene.boundNodeEls.add.bind(internal.scene.boundNodeEls);
    let addCalls = 0;
    internal.scene.boundNodeEls.add = (value: Element) => {
      addCalls++;
      return originalAdd(value);
    };
    try {
      // Bypass Lit so three circles remain while the data shrinks to one node.
      internal.simNodes = fullSimNodes.slice(0, 1);
      internal.svgSurface.applyInteractions(new Map([['simNodes', fullSimNodes]]));
      expect(addCalls).to.equal(2);
    } finally {
      internal.simNodes = fullSimNodes;
      delete (internal.scene.boundNodeEls as unknown as { add?: unknown }).add;
    }
  });

  it("rebuildSimulation defaults a neighbor-jitter spawn anchor's missing y to 0 (x is guarded by the search predicate, y is not)", async () => {
    const el = (await fixture(
      html`<lr-graph edge-distance="100"></lr-graph>`
    )) as LyraGraph;
    el.nodes = [{ id: 'existing', label: 'Existing' }];
    el.edges = [];
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 1,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );

    // Neighbor lookup requires x but permits missing y. Keep x so the jitter path reaches its y
    // fallback.
    const existing = el.simNodes.find((n) => n.id === 'existing')!;
    existing.y = undefined;

    el.nodes = [
      { id: 'existing', label: 'Existing' },
      { id: 'newbie', label: 'Newbie' },
    ];
    el.edges = [{ source: 'existing', target: 'newbie' }];
    await el.updateComplete;

    const newbie = el.simNodes.find((n) => n.id === 'newbie')!;
    expect(Number.isFinite(newbie.y)).to.be.true;
  });

  it("onTick/linkCoordinates/updateFocusHalo default a node's still-undefined x/y to 0 (seeded settle, then corrupted mid-flight state)", async () => {
    const el = (await fixture(
      html`<lr-graph seed="7" focus-node-id="a"></lr-graph>`
    )) as LyraGraph;
    el.nodeTypes = [{ id: 'sq', label: 'Square', shape: 'square' }];
    el.nodes = [
      { id: 'a', label: 'A' },
      { id: 'b', label: 'B', type: 'sq' },
    ];
    el.edges = [
      { source: 'a', target: 'b' },
      { source: 'a', target: 'ghost' }, // dangling -- "ghost" has no matching node
    ];
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 2,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );

    // The seed stops background ticks before the manual position changes.
    const nodeA = el.simNodes.find((n) => n.id === 'a')!;
    const nodeB = el.simNodes.find((n) => n.id === 'b')!;
    nodeA.x = undefined;
    nodeA.y = undefined;
    nodeB.x = undefined;
    nodeB.y = undefined;
    (el as unknown as { onTick: () => void }).onTick();

    const circleA = el.shadowRoot!.querySelector(
      '[part="node"]'
    ) as SVGCircleElement;
    expect(circleA.getAttribute('cx')).to.equal('0');
    expect(circleA.getAttribute('cy')).to.equal('0');

    const nodeEls = Array.from(
      el.shadowRoot!.querySelectorAll('[part="node"]')
    );
    const pathB = nodeEls[1] as SVGPathElement; // shape="square" renders <path>, positioned via transform
    expect(pathB.getAttribute('transform')).to.equal('translate(0,0)');

    const labelA = el.shadowRoot!.querySelector(
      '[part="label"]'
    ) as SVGTextElement;
    const radiusA = graphSupport.graphWork(el).scene.nodeRadius(nodeA);
    expect(labelA.getAttribute('x')).to.equal(String(radiusA + 2));
    expect(labelA.getAttribute('y')).to.equal('0');

    const realLink = el.shadowRoot!.querySelector(
      '[part="link"]:not([data-dangling])'
    ) as SVGLineElement;
    expect(realLink.getAttribute('x1')).to.equal('0');
    expect(realLink.getAttribute('y1')).to.equal('0');
    expect(realLink.getAttribute('x2')).to.equal('0');
    expect(realLink.getAttribute('y2')).to.equal('0');

    const danglingLine = el.shadowRoot!.querySelector(
      '[part="link"][data-dangling]'
    ) as SVGLineElement;
    expect(danglingLine.getAttribute('x1')).to.equal('0');
    expect(danglingLine.getAttribute('y1')).to.equal('0');
    expect(danglingLine.getAttribute('x2')).to.equal('14'); // source.x??0 (0) + STUB_OFFSET_PX (14)
    expect(danglingLine.getAttribute('y2')).to.equal('14');

    const halo = el.shadowRoot!.querySelector(
      '[part="focus-halo"]'
    ) as SVGCircleElement;
    expect(halo.getAttribute('cx')).to.equal('0');
    expect(halo.getAttribute('cy')).to.equal('0');
  });
});

it('limits the SVG data list while keeping every diagram node reachable', async () => {
  const nodes = Array.from({ length: 205 }, (_, index) => ({ id: String(index) }));
  const el = await fixture<LyraGraph>(html`
    <lr-graph layout="layered" .nodes=${nodes}
      .strings=${{ graphDataListLimit: 'Showing {shown} of {total}' }}></lr-graph>
  `);
  const items = () => el.shadowRoot!.querySelectorAll<SVGElement>('[part="node"]');
  await waitUntil(() => items().length === nodes.length, 'the SVG renders every node', {
    timeout: NODE_COUNT_TIMEOUT,
  });
  items()[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
  await waitUntil(() => el.shadowRoot!.activeElement === items()[204], 'End focuses the final node');
  expect(items()[204]!.getAttribute('tabindex')).to.equal('0');
  expect(el.shadowRoot!.querySelectorAll('[part="data-list"] li').length).to.equal(200);
  expect(el.shadowRoot!.textContent).to.include('Showing 200 of 205');
});
