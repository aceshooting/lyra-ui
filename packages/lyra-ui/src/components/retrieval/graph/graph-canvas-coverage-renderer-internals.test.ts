import { twoFrames } from '../../../../test/frames.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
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

describe('coverage: canvas renderer internals', () => {
  it('re-arms the DPR watcher and marks the canvas dirty when the devicePixelRatio media query changes', async () => {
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
    // Stop the simulation before inspecting canvasScene. Every tick invalidates it, but only one
    // redraw runs per frame, so polling can lose the race under load.
    graphSupport.graphWork(el).scene.simulation?.stop();
    const internal = graphSupport.graphWork(el);
    await waitUntil(() => !!internal.canvasSurface.canvasScene, undefined, { timeout: NODE_COUNT_TIMEOUT });
    const match = window.matchMedia;
    const queries: MediaQueryList[] = [];
    window.matchMedia = query => {
      const list = match.call(window, query);
      queries.push(list);
      return list;
    };
    try {
      internal.canvasSurface.watchCanvasDpr();
      queries[0]!.dispatchEvent(new Event('change'));
      expect(internal.canvasSurface.canvasScene === undefined).to.equal(true);
      expect(queries.length).to.equal(2);
      queries[0]!.dispatchEvent(new Event('change'));
      expect(queries.length).to.equal(2);
    } finally { window.matchMedia = match; }
  });

  it('resolves a var(--x) node/link color to its cascaded value in the canvas scene (categorical fallback + explicit var() link color)', async () => {
    const el = (await fixture(
      html`<lr-graph
        renderer="canvas"
        width="400"
        height="300"
        style="width:400px;height:300px"
      ></lr-graph>`
    )) as LyraGraph;
    el.nodeTypes = [{ id: 'person', label: 'Person' }]; // no explicit color -> categorical var(--lr-graph-cat-1) fallback
    el.nodes = [
      { id: 'a', label: 'A', type: 'person' },
      { id: 'b', label: 'B' },
    ];
    el.edges = [{ source: 'a', target: 'b', color: 'var(--lr-color-danger)' }];
    await el.updateComplete;
    await waitUntil(() => !!el.shadowRoot!.querySelector('canvas'), undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    graphSupport.graphWork(el).scene.simulation?.stop();

    await waitUntil(
      () => !!graphSupport.graphWork(el).canvasSurface.canvasScene,
      undefined,
      { timeout: NODE_COUNT_TIMEOUT }
    );
    const scene = graphSupport.graphWork(el).canvasSurface.canvasScene!;
    expect(scene.nodes.length).to.equal(2);
    for (const n of scene.nodes) {
      expect(n.fill).to.not.include('var(');
      expect(n.fill).to.not.equal('');
    }
    expect(scene.links.length).to.equal(1);
    expect(scene.links[0]!.color).to.not.include('var(');
    expect(scene.links[0]!.color).to.not.equal('');
  });

  it('resolves inherited node, link, and community colors before canvas paint assignment', async () => {
    const el = await fixture<LyraGraph>(html`
      <lr-graph
        renderer="canvas"
        width="400"
        height="300"
        style="width:400px;height:300px;color:rgb(12, 34, 56)"
      ></lr-graph>
    `);
    el.communities = [{ id: 'team', memberIds: ['a', 'b'], color: 'inherit' }];
    el.nodes = [
      { id: 'a', label: 'A', communityId: 'team', color: 'inherit' },
      { id: 'b', label: 'B', communityId: 'team' },
    ];
    el.edges = [{ source: 'a', target: 'b', color: 'unset' }];
    await el.updateComplete;
    await waitUntil(() => !!el.shadowRoot!.querySelector('canvas'), undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    graphSupport.graphWork(el).scene.simulation?.stop();

    await waitUntil(
      () => !!graphSupport.graphWork(el).canvasSurface.canvasScene,
      undefined,
      { timeout: NODE_COUNT_TIMEOUT }
    );

    const scene = graphSupport.graphWork(el).canvasSurface.canvasScene!;
    expect(scene.hulls[0]!.fill).to.equal('rgb(12, 34, 56)');
    expect(scene.links[0]!.color).to.equal('rgb(12, 34, 56)');
    expect(scene.nodes[0]!.fill).to.equal('rgb(12, 34, 56)');
  });

  it('shares one computed-color probe across a navigable-link scan', async () => {
    const el = await fixture<LyraGraph>(html`<lr-graph></lr-graph>`);
    el.nodes = [
      { id: 'a' },
      { id: 'b' },
      { id: 'c' },
      { id: 'd' },
    ];
    el.edges = [
      { source: 'a', target: 'b', color: 'inherit' },
      { source: 'b', target: 'c', color: 'unset' },
      { source: 'c', target: 'd', color: 'initial' },
    ];
    await el.updateComplete;
    await waitUntil(
      () =>
        (el as unknown as { readonly simNodes: readonly unknown[] }).simNodes
          .length === 4,
      undefined,
      { timeout: NODE_COUNT_TIMEOUT }
    );
    graphSupport.graphWork(el).scene.simulation?.stop();
    const internals = graphSupport.graphWork(el);
    internals.scene.navigableLinksCache = undefined;
    internals.scene.resolvedCssColorCache.clear();
    const createProbe = internals.scene.createCanvasColorProbe;
    let probeCount = 0;
    internals.scene.createCanvasColorProbe = () => {
      probeCount += 1;
      return createProbe.call(internals.scene);
    };
    try {
      expect(internals.scene.navigableLinks().length).to.equal(3);
      expect(probeCount).to.equal(1);
      // A warm color cache adds no probe at all.
      internals.scene.navigableLinksCache = undefined;
      expect(internals.scene.navigableLinks().length).to.equal(3);
      expect(probeCount).to.equal(1);
    } finally {
      internals.scene.createCanvasColorProbe = createProbe;
    }
  });

  it('reuses the cached canvas scene on a same-band pan/zoom repaint instead of rebuilding it every frame', async () => {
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
    graphSupport.graphWork(el).scene.simulation?.stop();

    await waitUntil(
      () => !!graphSupport.graphWork(el).canvasSurface.canvasScene,
      undefined,
      { timeout: NODE_COUNT_TIMEOUT }
    );
    const sceneBefore = graphSupport.graphWork(el).canvasSurface.canvasScene;
    expect(sceneBefore).to.exist;
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    // Stay between both label thresholds to isolate camera-only scene reuse.
    canvas.dispatchEvent(
      new WheelEvent('wheel', {
        bubbles: true,
        cancelable: true,
        deltaY: -10,
        clientX: 10,
        clientY: 10,
      })
    );
    // wait-reason: negative assertion, a wheel event over the canvas must not rebuild the canvas scene
    await aTimeout(300);
    expect(graphSupport.graphWork(el).canvasSurface.canvasScene).to.equal(sceneBefore);
  });

  it('dragging a node in canvas mode live-updates its fx/fy via onCanvasPointerMove, clearing them on release', async () => {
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
    // Stop the simulation and pin the hit target so it cannot move under the pointer.
    graphSupport.graphWork(el).scene.simulation?.stop();
    const target = el.simNodes.find((n) => n.id === 'a')!;
    target.x = 100;
    target.y = 100;
    graphSupport.graphWork(el).canvasSurface.pickDirty = true;
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    const rect = canvas.getBoundingClientRect();
    const startX = rect.left + target.x;
    const startY = rect.top + target.y;
    const capture = stubPointerCapture(canvas);
    canvas.hasPointerCapture = id => capture.captured.has(id);
    try {
      canvas.dispatchEvent(
        new PointerEvent('pointerdown', {
          bubbles: true,
          clientX: startX,
          clientY: startY,
          pointerId: 1,
        })
      );
      expect(capture.captured.has(1)).to.equal(true);
      canvas.dispatchEvent(
        new PointerEvent('pointermove', {
          bubbles: true,
          clientX: startX + 40,
          clientY: startY + 20,
          pointerId: 1,
        })
      );
      expect(target.fx).to.be.a('number');
      expect(target.fy).to.be.a('number');
      canvas.dispatchEvent(
        new PointerEvent('pointerup', {
          bubbles: true,
          clientX: startX + 40,
          clientY: startY + 20,
          pointerId: 1,
        })
      );
      expect(capture.captured.has(1)).to.equal(false);
      expect(target.fx).to.be.null;
      expect(target.fy).to.be.null;
    } finally {
      Reflect.deleteProperty(canvas, 'hasPointerCapture');
      capture.restore();
    }
  });

  it('cancels a canvas node drag on pointercancel and lostpointercapture', async () => {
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

    type Internals = {
      canvasSurface: {
        canvasDragNode?: unknown;
        canvasPointerId?: number;
        canvasPointerDownAt?: { x: number; y: number };
        pickDirty: boolean;
      };
      scene: { simulation?: { stop: () => void; alphaTarget: () => number }; };
    };
    const internals = el as unknown as Internals;
    internals.scene.simulation?.stop();
    const target = el.simNodes.find((node) => node.id === 'a')!;
    target.x = 100;
    target.y = 100;
    internals.canvasSurface.pickDirty = true;
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    const rect = canvas.getBoundingClientRect();
    const startX = rect.left + target.x;
    const startY = rect.top + target.y;
    const captured: number[] = [];
    const released: number[] = [];
    canvas.setPointerCapture = (pointerId) => captured.push(pointerId);
    canvas.hasPointerCapture = id => captured.includes(id) && !released.includes(id);
    canvas.releasePointerCapture = (pointerId) => released.push(pointerId);

    canvas.dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        clientX: startX,
        clientY: startY,
        pointerId: 41,
      })
    );
    expect(target.fx).to.equal(100);
    expect(target.fy).to.equal(100);
    canvas.dispatchEvent(
      new PointerEvent('pointercancel', { bubbles: true, pointerId: 41 })
    );
    expect(target.fx).to.be.null;
    expect(target.fy).to.be.null;
    expect(internals.canvasSurface.canvasDragNode).to.be.undefined;
    expect(internals.canvasSurface.canvasPointerId).to.be.undefined;
    expect(internals.canvasSurface.canvasPointerDownAt).to.be.undefined;
    expect(internals.scene.simulation?.alphaTarget()).to.equal(0);
    expect(captured).to.deep.equal([41]);
    expect(released).to.deep.equal([41]);

    internals.canvasSurface.pickDirty = true;
    canvas.dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        clientX: startX,
        clientY: startY,
        pointerId: 42,
      })
    );
    expect(target.fx).to.equal(100);
    canvas.dispatchEvent(
      new PointerEvent('lostpointercapture', { bubbles: true, pointerId: 42 })
    );
    expect(target.fx).to.be.null;
    expect(target.fy).to.be.null;
    expect(internals.canvasSurface.canvasDragNode).to.be.undefined;
    expect(internals.canvasSurface.canvasPointerId).to.be.undefined;
    expect(internals.canvasSurface.canvasPointerDownAt).to.be.undefined;
    expect(internals.scene.simulation?.alphaTarget()).to.equal(0);
    expect(captured).to.deep.equal([41, 42]);
    expect(released).to.deep.equal([41]);
  });

  for (const change of ['empty', 'hidden', 'preset', 'columns']) {
    it(`abandons a canvas drag when the graph becomes ${change} and accepts another drag`, async () => {
      const a = { id: 'a', type: 'first' };
      const el = await fixture<LyraGraph>(html`<lr-graph renderer="canvas" seed="9" width="400"
        height="300" style="width:400px;height:300px" .nodes=${[a]}></lr-graph>`);
      await waitUntil(() => !!el.getNodeScreenPosition('a'), 'canvas ready', { timeout: NODE_COUNT_TIMEOUT });
      const { canvasSurface, scene } = graphSupport.graphWork(el);
      const canvas = () => el.shadowRoot!.querySelector('canvas')!;
      const first = canvas();
      const capture = stubPointerCapture(first);
      first.hasPointerCapture = id => capture.captured.has(id);
      const point = () => {
        const { x, y } = el.getNodeScreenPosition('a')!;
        const { left, top } = el.getBoundingClientRect();
        return { clientX: left + x, clientY: top + y };
      };
      const pointer = (type: string, pointerId: number, offset = 0) => {
        const { clientX, clientY } = point();
        canvas().dispatchEvent(new PointerEvent(type, { pointerId, clientX: clientX + offset, clientY }));
      };
      try {
        const start = el.getNodePosition('a')!;
        pointer('pointerdown', 41);
        pointer('pointermove', 41, 30);
        canvasSurface.flushCanvasDrag();
        // Rebuilding with the same node keeps its pin and applies the preview.
        el.nodes = [{ ...a }, { id: 'b' }];
        await el.updateComplete;
        scene.simulation?.stop();
        expect(capture.captured.has(41)).to.equal(true);
        expect(el.getNodePosition('a')!.x).to.be.greaterThan(start.x + 20);
        const dragged = scene.simNodeById.get('a')!;
        pointer('pointermove', 41, 50);
        if (change === 'empty') el.nodes = [];
        if (change === 'hidden') {
          el.hiddenTypes = ['first'];
          pointer('pointerup', 41);
        }
        if (change === 'preset') el.layout = 'preset';
        if (change === 'columns') el.graphColumns = { ids: ['a'], source: new Uint32Array(), target: new Uint32Array() };
        await el.updateComplete;
        expect(capture.captured.has(41)).to.equal(false);
        expect(dragged.fx).to.equal(null);
        expect(canvasSurface.canvasPointerDownAt).to.equal(undefined);
        if (change === 'hidden' || change === 'columns') expect(scene.lastPositionById.get('a')).to.deep.equal(start);

        el.nodes = [a];
        el.hiddenTypes = [];
        el.layout = 'force';
        el.graphColumns = undefined;
        await el.updateComplete;
        const restored = el.getNodePosition('a')!;
        pointer('pointermove', 41, 60);
        canvasSurface.flushCanvasDrag();
        pointer('pointerup', 41, 60);
        expect(el.getNodePosition('a')).to.deep.equal(restored);
        const before = point();
        pointer('pointerdown', 42);
        pointer('pointermove', 42, 30);
        el.nodes = [{ ...a }, { id: 'b' }];
        pointer('pointerup', 42, 30);
        await el.updateComplete;
        expect(point().clientX).to.be.greaterThan(before.clientX + 20);
      } finally {
        capture.restore();
      }
    });
  }

  it('cleans up a live canvas node drag when disconnected', async () => {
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

    type Internals = {
      canvasSurface: {
        canvasDragNode?: unknown;
        canvasPointerId?: number;
        canvasPointerDownAt?: { x: number; y: number };
        pickDirty: boolean;
      };
      scene: { simulation?: { stop: () => void; alphaTarget: () => number }; };
    };
    const internals = el as unknown as Internals;
    internals.scene.simulation?.stop();
    const target = el.simNodes.find((node) => node.id === 'a')!;
    target.x = 100;
    target.y = 100;
    internals.canvasSurface.pickDirty = true;
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    const rect = canvas.getBoundingClientRect();
    const released: number[] = [];
    let heldId: number | undefined;
    canvas.setPointerCapture = id => { heldId = id; };
    canvas.hasPointerCapture = id => id === heldId && !released.includes(id);
    canvas.releasePointerCapture = (pointerId) => released.push(pointerId);
    canvas.dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        clientX: rect.left + target.x,
        clientY: rect.top + target.y,
        pointerId: 43,
      })
    );
    expect(target.fx).to.equal(100);

    el.remove();
    expect(target.fx).to.be.null;
    expect(target.fy).to.be.null;
    expect(internals.canvasSurface.canvasDragNode).to.be.undefined;
    expect(internals.canvasSurface.canvasPointerId).to.be.undefined;
    expect(internals.canvasSurface.canvasPointerDownAt).to.be.undefined;
    expect(internals.scene.simulation?.alphaTarget()).to.equal(0);
    expect(released).to.deep.equal([43]);
  });

  it('canvas pointer click resolves a link (not a node) and emits lr-edge-activate', async () => {
    const el = (await fixture(
      html`<lr-graph
        renderer="canvas"
        width="400"
        height="300"
        style="width:400px;height:300px"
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
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    await waitForCanvasBackingStore(canvas);
    graphSupport.graphWork(el).scene.simulation?.stop();
    const a = el.simNodes.find((n) => n.id === 'a')!;
    const b = el.simNodes.find((n) => n.id === 'b')!;
    // Separate nodes so neither circle covers the link midpoint.
    a.x = 50;
    a.y = 150;
    b.x = 350;
    b.y = 150;
    graphSupport.graphWork(el).canvasSurface.pickDirty = true;
    const rect = canvas.getBoundingClientRect();
    let detail: { sourceNodeId: string; targetNodeId: string } | undefined;
    el.addEventListener(
      'lr-edge-activate',
      (e) => (detail = (e as CustomEvent).detail)
    );
    const midX = rect.left + 200;
    const midY = rect.top + 150;
    canvas.dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        clientX: midX,
        clientY: midY,
        pointerId: 32,
      })
    );
    canvas.dispatchEvent(
      new PointerEvent('pointerup', {
        bubbles: true,
        clientX: midX,
        clientY: midY,
        pointerId: 32,
      })
    );
    expect(detail).to.deep.equal({ sourceNodeId: 'a', targetNodeId: 'b' });
  });

  it('canvas pointer click resolves a community hull (not a node/link) and emits lr-community-activate', async () => {
    const el = (await fixture(
      html`<lr-graph
        renderer="canvas"
        width="400"
        height="300"
        style="width:400px;height:300px"
      ></lr-graph>`
    )) as LyraGraph;
    el.communities = [{ id: 'team-1', memberIds: [] }]; // no label -- also exercises the id fallback
    el.nodes = [
      { id: 'a', label: 'A', communityId: 'team-1' },
      { id: 'b', label: 'B', communityId: 'team-1' },
      { id: 'c', label: 'C', communityId: 'team-1' },
    ];
    el.edges = [];
    await el.updateComplete;
    await waitUntil(() => !!el.shadowRoot!.querySelector('canvas'), undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    await waitForCanvasBackingStore(canvas);
    graphSupport.graphWork(el).scene.simulation?.stop();
    const [a, b, c] = el.simNodes;
    a!.x = 100;
    a!.y = 100;
    b!.x = 300;
    b!.y = 100;
    c!.x = 200;
    c!.y = 250;
    graphSupport.graphWork(el).canvasSurface.pickDirty = true;
    const rect = canvas.getBoundingClientRect();
    let detail: { communityId: string } | undefined;
    el.addEventListener(
      'lr-community-activate',
      (e) => (detail = (e as CustomEvent).detail)
    );
    const cx = rect.left + 200;
    const cy = rect.top + 150; // centroid of the a/b/c triangle, well inside the hull, away from every node
    canvas.dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        clientX: cx,
        clientY: cy,
        pointerId: 33,
      })
    );
    canvas.dispatchEvent(
      new PointerEvent('pointerup', {
        bubbles: true,
        clientX: cx,
        clientY: cy,
        pointerId: 33,
      })
    );
    expect(detail).to.deep.equal({ communityId: 'team-1' });
  });

  it('pointerleave cancels an in-flight coalesced hover and hides the tooltip (canvas mode)', async () => {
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
    await waitForCanvasBackingStore(el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement);
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    const target = el.simNodes[0]!;
    const rect = canvas.getBoundingClientRect();
    canvas.dispatchEvent(
      new PointerEvent('pointermove', {
        bubbles: true,
        clientX: rect.left + target.x!,
        clientY: rect.top + target.y!,
        pointerId: 34,
      })
    );
    // Leave before the coalesced rAF hover has a chance to resolve.
    canvas.dispatchEvent(new PointerEvent('pointerleave', { bubbles: true }));
    expect(graphSupport.graphWork(el).canvasSurface.hoverFrame.pending).to.equal(false);
    const tooltip = el.shadowRoot!.querySelector(
      '[part="tooltip"]'
    ) as HTMLElement;
    expect(tooltip.hasAttribute('hidden')).to.be.true;
    await twoFrames(); // the canceled frame must never fire and re-show it
    expect(tooltip.hasAttribute('hidden')).to.be.true;
  });

  it('nodeAtCanvasPoint finds the nearest node within radius, undefined when nothing is close (dblclick geometric fallback)', async () => {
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
    await waitForCanvasBackingStore(el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement);
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    const target = el.simNodes[0]!;
    const rect = canvas.getBoundingClientRect();
    const surface = graphSupport.graphWork(el).canvasSurface;
    const found = surface.nodeAtCanvasPoint(
      rect.left + target.x!,
      rect.top + target.y!
    );
    expect(found?.id).to.equal(target.id);
    const miss = surface.nodeAtCanvasPoint(rect.left - 5000, rect.top - 5000);
    expect(miss).to.be.undefined;
  });

  it('canvas mode draws the focus halo in the built scene when focusNodeId resolves', async () => {
    const el = (await fixture(
      html`<lr-graph
        renderer="canvas"
        focus-node-id="a"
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
    graphSupport.graphWork(el).scene.simulation?.stop();

    await waitUntil(
      () => !!graphSupport.graphWork(el).canvasSurface.canvasScene,
      undefined,
      { timeout: NODE_COUNT_TIMEOUT }
    );
    expect(graphSupport.graphWork(el).canvasSurface.canvasScene?.focusHalo).to.exist;
  });

  it('canvas mode paints the cue for the actually focused node, link, or hull only', async () => {
    const el = (await fixture(
      html`<lr-graph
        renderer="canvas"
        width="400"
        height="300"
        style="width:400px;height:300px"
      ></lr-graph>`
    )) as LyraGraph;
    el.nodes = nodes;
    el.edges = [{ id: 'ab', source: 'a', target: 'b' }];
    el.communities = [{ id: 'team', memberIds: ['a', 'b'] }];
    await el.updateComplete;
    await waitUntil(
      () =>
        el.shadowRoot!.querySelectorAll('[part="cursor-item"]').length === 1,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    graphSupport.graphWork(el).scene.simulation?.stop();
    const items = [
      ...el.shadowRoot!.querySelectorAll<HTMLButtonElement>(
        '[part="cursor-item"]'
      ),
    ];
    const build = () =>
      graphSupport.graphWork(el).canvasSurface.buildCanvasScene(getComputedStyle(el));

    expect([
      build().keyboardFocusRing,
      build().keyboardFocusLink,
      build().keyboardFocusHull,
    ]).to.deep.equal([undefined, undefined, undefined]);

    await focusByKeyboard(items[0]!);
    let scene = build();
    expect(Boolean(scene.keyboardFocusRing)).to.equal(true);
    expect(Boolean(scene.keyboardFocusLink)).to.equal(false);
    expect(Boolean(scene.keyboardFocusHull)).to.equal(false);

    items[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    await el.updateComplete;
    items[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    await el.updateComplete;
    scene = build();
    expect(Boolean(scene.keyboardFocusRing)).to.equal(false);
    expect(Boolean(scene.keyboardFocusLink)).to.equal(true);
    expect(Boolean(scene.keyboardFocusHull)).to.equal(false);

    items[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    await el.updateComplete;
    scene = build();
    expect(Boolean(scene.keyboardFocusRing)).to.equal(false);
    expect(Boolean(scene.keyboardFocusLink)).to.equal(false);
    expect(Boolean(scene.keyboardFocusHull)).to.equal(true);

    const originalMatchMedia = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query === '(forced-colors: active)',
      media: query,
      onchange: null,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent: () => true,
    })) as typeof window.matchMedia;
    try {
      const probe = document.createElement('span');
      probe.style.color = 'CanvasText';
      el.shadowRoot!.append(probe);
      const expected = getComputedStyle(probe).color;
      probe.remove();
      expect(build().haloColor).to.equal(expected);
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  it('canvas mode with zero visible items becomes the tab stop itself, with no keyboard focus ring/halo in the scene', async () => {
    const el = (await fixture(
      html`<lr-graph
        renderer="canvas"
        width="400"
        height="300"
        style="width:400px;height:300px"
      ></lr-graph>`
    )) as LyraGraph;
    el.nodeTypes = [{ id: 'x', label: 'X' }];
    el.hiddenTypes = ['x'];
    el.nodes = [{ id: 'a', label: 'A', type: 'x' }];
    el.edges = [];
    await el.updateComplete;
    await waitUntil(() => !!el.shadowRoot!.querySelector('canvas'), undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    graphSupport.graphWork(el).scene.simulation?.stop();

    await waitUntil(
      () => !!graphSupport.graphWork(el).canvasSurface.canvasScene,
      undefined,
      { timeout: NODE_COUNT_TIMEOUT }
    );
    expect(el.simNodes.length).to.equal(0); // sanity: every node is hidden
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    expect(canvas.getAttribute('tabindex')).to.equal('0'); // no roving items -- the canvas itself is the tab stop
    // Hiding all nodes always announces a count, so graphLiveText cannot exercise the empty
    // fallback here.
    expect(
      el.shadowRoot!.querySelector('[part="live-region"]')!.textContent
    ).to.contain('Nodes hidden: 1 of 1');
    expect(graphSupport.graphWork(el).canvasSurface.canvasScene?.keyboardFocusRing).to.be
      .undefined;
    expect(graphSupport.graphWork(el).canvasSurface.canvasScene?.focusHalo).to.be.undefined;
  });

  it('a canvas cursor-item roving sequence can advance from nodes into a link (tabindex true branch for a link cursor-item)', async () => {
    const el = (await fixture(
      html`<lr-graph
        renderer="canvas"
        width="400"
        height="300"
        style="width:400px;height:300px"
      ></lr-graph>`
    )) as LyraGraph;
    el.nodes = nodes; // a, b
    el.edges = links; // one link a->b
    await el.updateComplete;
    await waitUntil(() => !!el.shadowRoot!.querySelector('canvas'), undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    const items = () =>
      [
        ...el.shadowRoot!.querySelectorAll('[part="cursor-item"]'),
      ] as HTMLButtonElement[];
    items()[0]!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })
    );
    await el.updateComplete;
    items()[0]!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })
    );
    await el.updateComplete;
    expect(items()[0]!.parentElement!.getAttribute('aria-posinset')).to.equal('3');
  });

  it('canvas virtual cursor reaches communities and activates them via click and Enter, with an id fallback when unlabeled', async () => {
    const el = (await fixture(
      html`<lr-graph
        renderer="canvas"
        width="400"
        height="300"
        style="width:400px;height:300px"
      ></lr-graph>`
    )) as LyraGraph;
    el.communities = [{ id: 'team-1', memberIds: [] }]; // no label -> falls back to the id
    el.nodes = [
      { id: 'a', label: 'A', communityId: 'team-1' },
      { id: 'b', label: 'B', communityId: 'team-1' },
    ];
    el.edges = [];
    await el.updateComplete;
    await waitUntil(() => !!el.shadowRoot!.querySelector('canvas'), undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    const items = [
      ...el.shadowRoot!.querySelectorAll('[part="cursor-item"]'),
    ] as HTMLButtonElement[];
    expect(items).to.have.length(1);
    const hullItem = items[0]!;
    hullItem.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    await el.updateComplete;
    expect(hullItem.getAttribute('aria-label')).to.contain('team-1');
    let detail: { communityId: string } | undefined;
    el.addEventListener(
      'lr-community-activate',
      (e) => (detail = (e as CustomEvent).detail)
    );
    hullItem.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(detail).to.deep.equal({ communityId: 'team-1' });
    detail = undefined;
    hullItem.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
    );
    expect(detail).to.deep.equal({ communityId: 'team-1' });
  });
});

describe('coverage: selection/drag/hover edge cases', () => {
  it('multiple mode: Ctrl-click toggles a LINK selection too, preserving other selected link ids', async () => {
    const el = (await fixture(
      html`<lr-graph selection-mode="multiple"></lr-graph>`
    )) as LyraGraph;
    el.nodes = [
      { id: 'a', label: 'A' },
      { id: 'b', label: 'B' },
      { id: 'c', label: 'C' },
    ];
    el.edges = [
      { source: 'a', target: 'b' },
      { source: 'b', target: 'c' },
    ];
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 3,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    const linkEls = [
      ...el.shadowRoot!.querySelectorAll('[part="link"]:not([data-dangling])'),
    ] as SVGElement[];
    let detail: { selectedNodeIds: string[]; selectedEdgeIds: string[] } | undefined;
    el.addEventListener(
      'lr-selection-change',
      (e) => (detail = (e as CustomEvent).detail)
    );

    linkEls[0]!.dispatchEvent(
      new MouseEvent('click', { bubbles: true, ctrlKey: true })
    );
    expect(detail).to.deep.equal({ selectedNodeIds: [], selectedEdgeIds: ['a->b'] });

    el.selectedEdgeIds = ['a->b'];
    await el.updateComplete;
    linkEls[1]!.dispatchEvent(
      new MouseEvent('click', { bubbles: true, ctrlKey: true })
    );
    expect(detail).to.deep.equal({ selectedNodeIds: [], selectedEdgeIds: ['a->b', 'b->c'] });

    el.selectedEdgeIds = ['a->b', 'b->c'];
    await el.updateComplete;
    linkEls[0]!.dispatchEvent(
      new MouseEvent('click', { bubbles: true, ctrlKey: true })
    );
    expect(detail).to.deep.equal({ selectedNodeIds: [], selectedEdgeIds: ['b->c'] });
  });

  it('dragging a node (svg mode) sets fx/fy live and clears them + isDragging on release (d3-drag start/drag/end)', async () => {
    const el = await graphSupport.mountGraphPair();
    const nodeEl = el.shadowRoot!.querySelector(
      '[part="node"]'
    ) as SVGCircleElement;
    const target = el.simNodes.find((n) => n.id === 'a')!;
    nodeEl.dispatchEvent(
      new MouseEvent('mousedown', {
        bubbles: true,
        clientX: 0,
        clientY: 0,
        view: window,
      })
    );
    expect(graphSupport.graphWork(el).viewport.isDragging).to.be.true;
    document.dispatchEvent(
      new MouseEvent('mousemove', {
        bubbles: true,
        clientX: 60,
        clientY: 40,
        view: window,
      })
    );
    expect(target.fx).to.be.a('number');
    expect(target.fy).to.be.a('number');
    document.dispatchEvent(
      new MouseEvent('mouseup', { bubbles: true, view: window })
    );
    expect(graphSupport.graphWork(el).viewport.isDragging).to.be.false;
    expect(target.fx).to.be.null;
    expect(target.fy).to.be.null;
  });

  it('suppresses lr-node-leave and leaves data-hovered untouched while panning (mouseleave, mirrors the existing mouseenter suppression tests)', async () => {
    const el = await graphSupport.mountGraphPair();
    const nodeEl = el.shadowRoot!.querySelector('[part="node"]') as SVGElement;
    nodeEl.setAttribute('data-hovered', ''); // as if entered before the pan started
    graphSupport.graphWork(el).viewport.isPanning = true;
    let fired = false;
    el.addEventListener('lr-node-leave', () => (fired = true));
    nodeEl.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }));
    expect(fired).to.be.false;
    expect(nodeEl.hasAttribute('data-hovered')).to.be.true; // untouched -- the guard returned early
  });

  it('an unseeded new node linked to an existing neighbor still spawns near it (Math.random() jitter branch)', async () => {
    const el = (await fixture(
      html`<lr-graph edge-distance="100"></lr-graph>`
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
    const before = el.simNodes.find((n) => n.id === 'a')!;
    const aX = before.x!;
    const aY = before.y!;

    el.nodes = [
      { id: 'a', label: 'A' },
      { id: 'b', label: 'B' },
    ];
    el.edges = [{ source: 'a', target: 'b' }];
    await el.updateComplete;
    const spawnedB = el.simNodes.find((n) => n.id === 'b')!;
    const distance = Math.hypot(spawnedB.x! - aX, spawnedB.y! - aY);
    expect(distance).to.be.lessThan(el.edgeDistance);
  });
});

describe('coverage: drawn edge label declutter gate (onTick, real ticks)', () => {
  it('a labelless link with withEdgeLabels on does not throw across a real tick (edgeLabelWidth("") fallback)', async () => {
    const el = (await fixture(
      html`<lr-graph with-edge-labels></lr-graph>`
    )) as LyraGraph;
    el.nodes = nodes;
    el.edges = links; // no .label
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 2,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    // wait-reason: negative assertion, an unlabeled edge must not produce a link-label after real ticks have run onTick()
    await aTimeout(100); // let at least one real tick run onTick()'s edge-label loop
    expect(el.shadowRoot!.querySelector('[part="link-label"]') == null).to.be
      .true;
  });

  it('hides a drawn edge label once its measured width exceeds the length-declutter gate (visibility toggle)', async () => {
    const el = (await fixture(
      html`<lr-graph
        with-edge-labels
        edge-distance="10"
        width="200"
        height="200"
      ></lr-graph>`
    )) as LyraGraph;
    el.nodes = nodes;
    el.edges = [
      {
        source: 'a',
        target: 'b',
        label: 'a very long label that will not fit on a short edge',
      },
    ];
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 2,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="link-label"]')?.getAttribute('visibility') === 'hidden',
      'link label rendered hidden',
      { timeout: NODE_COUNT_TIMEOUT }
    );
    const label = el.shadowRoot!.querySelector(
      '[part="link-label"]'
    ) as SVGTextElement;
    expect(label.getAttribute('visibility')).to.equal('hidden');
  });
});
