import { nextFrame, twoFrames } from '../../../../test/frames.js';
import { settledTransform } from '../../../../test/svg-transform.js';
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

describe('canvas renderer — static draw', () => {
  async function mountCanvas(): Promise<LyraGraph> {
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
    await waitForCanvasBackingStore(el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement);
    await nextFrame(); // let the draw rAF paint
    return el;
  }

  it('defaults renderer to svg', async () => {
    const el = (await fixture(html`<lr-graph></lr-graph>`)) as LyraGraph;
    expect(el.renderer).to.equal('svg');
    expect(el.shadowRoot!.querySelector('canvas') == null).to.equal(true);
  });

  it('keeps host naming on one owner in canvas mode too', async () => {
    const el = (await fixture(
      html`<lr-graph
        renderer="canvas"
        aria-label="Citation relationships"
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
    const canvas = el.shadowRoot!.querySelector('canvas')!;
    expect(el.getAttribute('role')).to.equal('group');
    expect(canvas.hasAttribute('role')).to.equal(false);
    expect(canvas.hasAttribute('aria-label')).to.equal(false);
  });

  it('renderer="canvas" renders a canvas element instead of an svg, no [part="node"]/[part="link"] elements', async () => {
    const el = await mountCanvas();
    expect(el.shadowRoot!.querySelector('canvas') != null).to.equal(true);
    expect(el.shadowRoot!.querySelector('svg') == null).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="node"]') == null).to.be.true;
  });

  it('sizes the backing store to CSS size * devicePixelRatio', async () => {
    const el = await mountCanvas();
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    const dpr = window.devicePixelRatio || 1;
    expect(canvas.width).to.equal(Math.round(canvas.clientWidth * dpr));
    expect(canvas.height).to.equal(Math.round(canvas.clientHeight * dpr));
  });

  it('every event/method/prop still works identically in canvas mode (selectionMode, hiddenTypes, withEdgeLabels)', async () => {
    const el = (await fixture(
      html`<lr-graph
        renderer="canvas"
        with-edge-labels
        selection-mode="single"
        width="400"
        height="300"
        style="width:400px;height:300px"
      ></lr-graph>`
    )) as LyraGraph;
    el.nodes = nodes;
    el.edges = [{ source: 'a', target: 'b', label: 'cites' }];
    await el.updateComplete;
    await waitUntil(() => !!el.shadowRoot!.querySelector('canvas'), undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    const ok = await el.focusNode('a');
    expect(ok).to.be.true;
  });

  it('is accessible in canvas mode', async () => {
    const el = await mountCanvas();
    await expect(el).to.be.accessible();
  });

  it('canvas mode mirrors the first graph item without announcing it before focus/navigation', async () => {
    // A fresh canvas mount has empty live text and a cursor at zero, so its mirror falls back to
    // the first item.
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
    const liveRegion = el.shadowRoot!.querySelector(
      '[part="live-region"]'
    ) as HTMLElement;
    // graphItemCount() === simNodes.length(2) + simLinks.length(1) + communities(0) === 3.
    expect(liveRegion.textContent).to.contain('(1 of 3)');
    expect(liveRegion.getAttribute('aria-hidden')).to.equal('true');
    expect(announcementTexts()).to.deep.equal([]);
  });

  it('switching renderer back to svg tears down the canvas resize watcher (no observer stacking across round trips, regression)', async () => {
    const el = await mountCanvas();
    expect(
      graphSupport.graphWork(el)
        .viewport.hostResizeObserver
    ).to.exist;
    el.renderer = 'svg';
    await el.updateComplete;
    await waitUntil(() => !!el.shadowRoot!.querySelector('svg'), undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    // Each return to canvas creates a new observer. The old one must disconnect to prevent
    // accumulation.
    expect(
      graphSupport.graphWork(el)
        .viewport.hostResizeObserver
    ).to.be.undefined;
  });

  it('existing graph usage unaffected: renderer unset renders the untouched svg path', async () => {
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
    expect(el.shadowRoot!.querySelector('canvas') == null).to.equal(true);
  });

  it('feeds dimmedNodeIds/dimmedEdgeIds into the drawn canvas scene', async () => {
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
    el.dimmedNodeIds = ['a'];
    el.style.setProperty('--lr-graph-dimmed-opacity', '0');
    await el.updateComplete;
    await waitUntil(() => !!el.shadowRoot!.querySelector('canvas'), undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    await waitUntil(
      () =>
        graphSupport.graphWork(el).canvasSurface.canvasScene
          ?.nodes.length === 2,
      undefined,
      { timeout: NODE_COUNT_TIMEOUT }
    );

    const scene = graphSupport.graphWork(el).canvasSurface.canvasScene!;
    expect(scene.nodes.some((n) => n.dimmed)).to.be.true;
    expect(scene.nodes.some((n) => !n.dimmed)).to.be.true;
    expect(scene.dimmedOpacity).to.equal(0);
  });

  // Canvas lacks per-node DOM. Inspect the scene for the same expandable-only indicator as SVG.
  it('feeds only expandable: true nodes into the drawn canvas scene as expand indicators', async () => {
    const el = (await fixture(
      html`<lr-graph
        renderer="canvas"
        width="400"
        height="300"
        style="width:400px;height:300px"
      ></lr-graph>`
    )) as LyraGraph;
    el.nodes = [
      { id: 'a', label: 'A', expandable: true },
      { id: 'b', label: 'B' },
    ];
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
    const scene = graphSupport.graphWork(el).canvasSurface.canvasScene!;
    expect(scene.expandIndicators!.length).to.equal(1);
  });

  it('existing canvas usage unaffected: no expandable nodes draw zero expand indicators', async () => {
    const el = await mountCanvas();
    graphSupport.graphWork(el).scene.simulation?.stop();

    await waitUntil(
      () => !!graphSupport.graphWork(el).canvasSurface.canvasScene,
      undefined,
      { timeout: NODE_COUNT_TIMEOUT }
    );
    const scene = graphSupport.graphWork(el).canvasSurface.canvasScene!;
    expect(scene.expandIndicators!.length).to.equal(0);
  });

  it('resolves --lr-graph-hull-opacity into the drawn canvas scene instead of a hardcoded value', async () => {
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
    el.communities = [{ id: 'c1', memberIds: ['a', 'b'] }];
    el.style.setProperty('--lr-graph-hull-opacity', '0.5');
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
    expect(scene.hullOpacity).to.equal(0.5);
  });

  it('keeps default dimmed and hull opacities when tokens are unset and honors an explicit 0', async () => {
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
    el.communities = [{ id: 'c1', memberIds: ['a', 'b'] }];
    el.dimmedNodeIds = ['a'];
    await el.updateComplete;
    await waitUntil(() => !!graphSupport.graphWork(el).canvasSurface.canvasScene, undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    const scene = graphSupport.graphWork(el).canvasSurface.canvasScene!;
    expect(scene.dimmedOpacity).to.equal(0.35);
    expect(scene.hullOpacity).to.equal(0.12);

    el.style.setProperty('--lr-graph-dimmed-opacity', '0');
    el.style.setProperty('--lr-graph-hull-opacity', '0');
    el.requestUpdate();
    await el.updateComplete;
    await waitUntil(() => graphSupport.graphWork(el).canvasSurface.canvasScene?.dimmedOpacity === 0, undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    expect(graphSupport.graphWork(el).canvasSurface.canvasScene!.dimmedOpacity).to.equal(0);
    expect(graphSupport.graphWork(el).canvasSurface.canvasScene!.hullOpacity).to.equal(0);
  });

  it('adopts graphTokens without pulling terminal ANSI palette tokens onto the host', async () => {
    const el = (await fixture(html`<lr-graph></lr-graph>`)) as LyraGraph;
    const style = getComputedStyle(el);
    expect(style.getPropertyValue('--lr-graph-cat-1').trim().length).to.be.greaterThan(0);
    expect(style.getPropertyValue('--lr-terminal-ansi-red').trim()).to.equal('');
  });

  it('reports a generic scene error instead of blaming d3 when only the layered layout module fails', async () => {
    const el = (await fixture(
      html`<lr-graph width="400" height="300" style="width:400px;height:300px"></lr-graph>`
    )) as LyraGraph;
    const seam = el as unknown as { loadLayeredLayout: () => Promise<never> };
    seam.loadLayeredLayout = () => Promise.reject(new Error('chunk failed'));
    el.layout = 'layered';
    el.nodes = nodes;
    el.edges = links;
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null, undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    const errorText = el.shadowRoot!.querySelector('[part="error"]')?.textContent ?? '';
    expect(errorText.length).to.be.greaterThan(0);
    expect(errorText.toLowerCase()).to.not.include('d3');
  });
});

describe('canvas renderer — interaction and a11y', () => {
  async function mountCanvas(): Promise<LyraGraph> {
    // A seed settles the layout synchronously, so positions are final for hit-testing.
    const el = (await fixture(
      html`<lr-graph
        renderer="canvas"
        seed="1"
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
    return el;
  }

  it('clicking a node (via pointer hit-test) emits lr-node-activate, same detail shape as svg mode', async () => {
    const el = await mountCanvas();
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    const target = el.simNodes[0]!;
    const rect = canvas.getBoundingClientRect();
    const clientX = rect.left + target.x!;
    const clientY = rect.top + target.y!;
    let detail: { nodeId: string; x: number; y: number } | undefined;
    el.addEventListener(
      'lr-node-activate',
      (e) => (detail = (e as CustomEvent).detail)
    );
    const capture = stubPointerCapture(canvas);
    canvas.hasPointerCapture = id => capture.captured.has(id);
    try {
      canvas.dispatchEvent(
        new PointerEvent('pointerdown', {
          bubbles: true,
          clientX,
          clientY,
          pointerId: 1,
        })
      );
      expect(capture.captured.has(1)).to.equal(true);
      canvas.dispatchEvent(
        new PointerEvent('pointerup', {
          bubbles: true,
          clientX,
          clientY,
          pointerId: 1,
        })
      );
      expect(capture.captured.has(1)).to.equal(false);
      expect(detail?.nodeId).to.equal(target.id);
      expect(detail?.x).to.be.a('number');
      expect(detail?.y).to.be.a('number');
    } finally {
      Reflect.deleteProperty(canvas, 'hasPointerCapture');
      capture.restore();
    }
  });

  it('continues a canvas node click when pointer capture rejects a synthetic pointer id', async () => {
    // The seeded node settles at center before hit testing.
    const el = (await fixture(
      html`<lr-graph
        renderer="canvas"
        seed="7"
        width="200"
        height="200"
        style="width:200px;height:200px"
      ></lr-graph>`
    )) as LyraGraph;
    el.nodes = [{ id: 'only', label: 'Only node' }];
    await el.updateComplete;
    await waitUntil(() => !!el.shadowRoot!.querySelector('canvas'), undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    const rect = canvas.getBoundingClientRect();
    const originalSetPointerCapture = Object.getOwnPropertyDescriptor(
      canvas,
      'setPointerCapture'
    );
    Object.defineProperty(canvas, 'setPointerCapture', {
      configurable: true,
      value: (_pointerId: number) => {
        throw new DOMException(
          'Synthetic pointer id is not active',
          'InvalidStateError'
        );
      },
    });
    let releaseAttempts = 0;
    canvas.releasePointerCapture = () => { releaseAttempts++; };
    let detail: { nodeId: string; x: number; y: number } | undefined;
    el.addEventListener(
      'lr-node-activate',
      (event) => (detail = (event as CustomEvent).detail)
    );
    try {
      const clientX = rect.left + rect.width / 2;
      const clientY = rect.top + rect.height / 2;
      canvas.dispatchEvent(
        new PointerEvent('pointerdown', {
          bubbles: true,
          clientX,
          clientY,
          pointerId: 70,
        })
      );
      canvas.dispatchEvent(
        new PointerEvent('pointerup', {
          bubbles: true,
          clientX,
          clientY,
          pointerId: 70,
        })
      );

      expect(detail?.nodeId).to.equal('only');
      expect(releaseAttempts).to.equal(0);
    } finally {
      Reflect.deleteProperty(canvas, 'releasePointerCapture');
      if (originalSetPointerCapture)
        Object.defineProperty(
          canvas,
          'setPointerCapture',
          originalSetPointerCapture
        );
      else
        delete (canvas as unknown as { setPointerCapture?: unknown })
          .setPointerCapture;
    }
  });

  it('clicking empty canvas space with no hit clears the selection when selectionMode is set', async () => {
    const el = (await fixture(
      html`<lr-graph
        renderer="canvas"
        selection-mode="single"
        seed="1"
        width="400"
        height="300"
        style="width:400px;height:300px"
      ></lr-graph>`
    )) as LyraGraph;
    el.nodes = nodes;
    el.edges = links;
    el.selectedNodeIds = ['a'];
    await el.updateComplete;
    await waitUntil(() => !!el.shadowRoot!.querySelector('canvas'), undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    const rect = canvas.getBoundingClientRect();
    let detail: { selectedNodeIds: string[]; selectedEdgeIds: string[] } | undefined;
    el.addEventListener(
      'lr-selection-change',
      (e) => (detail = (e as CustomEvent).detail)
    );
    canvas.dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        clientX: rect.left + 399,
        clientY: rect.top + 299,
        pointerId: 2,
      })
    );
    canvas.dispatchEvent(
      new PointerEvent('pointerup', {
        bubbles: true,
        clientX: rect.left + 399,
        clientY: rect.top + 299,
        pointerId: 2,
      })
    );
    expect(detail).to.deep.equal({ selectedNodeIds: [], selectedEdgeIds: [] });
  });

  it('dblclick on a node emits lr-node-expand in canvas mode too', async () => {
    const el = await mountCanvas();
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    const target = el.simNodes[0]!;
    const rect = canvas.getBoundingClientRect();
    let detail: { nodeId: string } | undefined;
    el.addEventListener(
      'lr-node-expand',
      (e) => (detail = (e as CustomEvent).detail)
    );
    canvas.dispatchEvent(
      new MouseEvent('dblclick', {
        bubbles: true,
        clientX: rect.left + target.x!,
        clientY: rect.top + target.y!,
      })
    );
    expect(detail?.nodeId).to.equal(target.id);
    expect(detail).to.deep.equal({ nodeId: target.id });
  });

  // Seed the layout because hover readback waits for the simulation to settle.
  async function mountSettledCanvas(): Promise<LyraGraph> {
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
    await waitForCanvasBackingStore(el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement); // the draw rAF sizes the backing store for hit-testing
    return el;
  }

  it('shows a hover tooltip with the item label on pointer hover, hides it off-item', async () => {
    const el = await mountSettledCanvas();
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    const target = el.simNodes[0]!;
    const rect = canvas.getBoundingClientRect();
    canvas.dispatchEvent(
      new PointerEvent('pointermove', {
        bubbles: true,
        clientX: rect.left + target.x!,
        clientY: rect.top + target.y!,
        pointerId: 3,
      })
    );
    const tooltip = el.shadowRoot!.querySelector(
      '[part="tooltip"]'
    ) as HTMLElement;
    // Hover runs on the frame after pointermove.
    await waitUntil(
      () => !tooltip.hasAttribute('hidden'),
      'coalesced hover should resolve on the next frame'
    );
    const expectedLabel = graphSupport.graphWork(el).scene.nodeTooltipText(target);
    expect(tooltip.textContent).to.equal(expectedLabel);

    canvas.dispatchEvent(
      new PointerEvent('pointermove', {
        bubbles: true,
        clientX: rect.left + 399,
        clientY: rect.top + 299,
        pointerId: 3,
      })
    );
    await waitUntil(
      () => tooltip.hasAttribute('hidden'),
      'off-item hover should hide the tooltip on the next frame'
    );
  });

  it('positions the hover tooltip from the physical left edge so it tracks the cursor under dir="rtl" (regression)', async () => {
    const container = (await fixture(html`
      <div dir="rtl">
        <lr-graph
          renderer="canvas"
          seed="7"
          width="400"
          height="300"
          style="width:400px;height:300px"
        ></lr-graph>
      </div>
    `)) as HTMLElement;
    const el = asTestGraph(container.querySelector('lr-graph')!);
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
        pointerId: 9,
      })
    );
    const tooltip = el.shadowRoot!.querySelector(
      '[part="tooltip"]'
    ) as HTMLElement;
    await waitUntil(
      () => !tooltip.hasAttribute('hidden'),
      'coalesced hover should resolve on the next frame'
    );
    // The offset is measured from physical left. An inline-start offset would mirror it in RTL.
    expect(parseFloat(tooltip.style.left)).to.be.closeTo(target.x!, 1);
    expect(parseFloat(tooltip.style.top)).to.be.closeTo(target.y!, 1);
    expect(tooltip.style.insetInlineStart).to.equal('');
  });

  it('keeps one virtual cursor while advancing through the complete graph order', async () => {
    const el = await mountCanvas();
    const items = [
      ...el.shadowRoot!.querySelectorAll('[part="cursor-item"]'),
    ] as HTMLButtonElement[];
    expect(items).to.have.length(1);
    expect(items[0]!.parentElement!.getAttribute('aria-setsize')).to.equal('3');
    expect(
      items.filter((i) => i.getAttribute('tabindex') === '0')
    ).to.have.length(1);
    items[0]!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })
    );
    await el.updateComplete;
    expect(items[0]!.getAttribute('tabindex')).to.equal('0');
    expect(items[0]!.parentElement!.getAttribute('aria-posinset')).to.equal('2');
    expect(
      el.shadowRoot!.querySelector('[part="live-region"]')!.textContent
    ).to.not.equal('');
  });

  it('exposes explicit selection state on canvas virtual-cursor nodes and links', async () => {
    const el = (await fixture(
      html`<lr-graph
        renderer="canvas"
        selection-mode="multiple"
        width="400"
        height="300"
        style="width:400px;height:300px"
      ></lr-graph>`
    )) as LyraGraph;
    el.nodes = nodes;
    el.edges = links;
    el.selectedNodeIds = ['a'];
    el.selectedEdgeIds = ['a->b'];
    await waitUntil(() => !!el.shadowRoot!.querySelector('canvas'), undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    const items = [...el.shadowRoot!.querySelectorAll('[part="cursor-item"]')];
    const cursor = items[0]!;
    const states = [cursor.getAttribute('aria-pressed')];
    for (const key of ['ArrowDown', 'End']) {
      cursor.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      await el.updateComplete;
      states.push(cursor.getAttribute('aria-pressed'));
    }
    expect(states).to.deep.equal(['true', 'false', 'true']);
  });

  it('tracks the cursor in layout pixels inside a scaled canvas', async () => {
    const el = await mountSettledCanvas();
    el.style.transformOrigin = 'top left';
    el.style.transform = 'scale(.5)';
    const canvas = el.shadowRoot!.querySelector('canvas')!;
    const rect = canvas.getBoundingClientRect();
    const api = graphSupport.graphWork(el);
    api.canvasSurface.updateCanvasTooltip({kind:'node',node:el.simNodes[0]!}, rect.left + 20, rect.top + 15);
    const tip = el.shadowRoot!.querySelector<HTMLElement>('[part="tooltip"]')!;
    expect(parseFloat(tip.style.left)).to.be.closeTo(40, 1);
    expect(parseFloat(tip.style.top)).to.be.closeTo(30, 1);
  });

  it('bounds the drawing and picking buffers for a very wide, shallow canvas', async () => {
    const el = await mountSettledCanvas();
    const api = graphSupport.graphWork(el);
    const canvas = el.shadowRoot!.querySelector('canvas')!;
    Object.defineProperty(canvas, 'clientWidth', {configurable:true,value:20_000});
    Object.defineProperty(canvas, 'clientHeight', {configurable:true,value:20});
    api.canvasSurface.drawCanvas();
    api.canvasSurface.redrawPickCanvas();
    expect(canvas.width).to.be.at.most(16_384);
    expect(canvas.width * canvas.height).to.be.at.most(16_777_216);
    expect(api.canvasSurface.pickCanvas!.width).to.equal(canvas.width);
    expect(api.canvasSurface.pickCanvas!.height).to.equal(canvas.height);
    expect(canvas.getContext('2d')!.getTransform().a).to.be.closeTo(canvas.width / 20_000, .001);
  });

  it('clamps the canvas tooltip inside the visible canvas and viewport bounds', async () => {
    const el = await mountCanvas();
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    const tooltip = el.shadowRoot!.querySelector(
      '[part="tooltip"]'
    ) as HTMLDivElement;
    const originalCanvasRect = canvas.getBoundingClientRect.bind(canvas);
    const originalTooltipRect = tooltip.getBoundingClientRect.bind(tooltip);
    canvas.getBoundingClientRect = () =>
      ({
        left: 0,
        top: 0,
        right: 400,
        bottom: 300,
        width: 400,
        height: 300,
        x: 0,
        y: 0,
        toJSON() {},
      } as DOMRect);
    tooltip.getBoundingClientRect = () =>
      ({
        left: 395,
        top: -20,
        right: 515,
        bottom: 10,
        width: 120,
        height: 30,
        x: 395,
        y: -20,
        toJSON() {},
      } as DOMRect);
    try {
      const internals = graphSupport.graphWork(el);
      internals.canvasSurface.updateCanvasTooltip(
        { kind: 'node', node: el.simNodes[0]! },
        395,
        5
      );
      expect(parseFloat(tooltip.style.left)).to.be.lessThan(395);
      expect(parseFloat(tooltip.style.top)).to.be.greaterThan(5);
    } finally {
      canvas.getBoundingClientRect = originalCanvasRect;
      tooltip.getBoundingClientRect = originalTooltipRect;
    }
  });

  it('Enter/Space on a cursor-item activates the same click handler as pointer interaction', async () => {
    const el = await mountCanvas();
    const items = [
      ...el.shadowRoot!.querySelectorAll('[part="cursor-item"]'),
    ] as HTMLButtonElement[];
    let detail: { nodeId: string; x: number; y: number } | undefined;
    el.addEventListener(
      'lr-node-activate',
      (e) => (detail = (e as CustomEvent).detail)
    );
    items[0]!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
    );
    expect(detail?.nodeId).to.equal(el.simNodes[0]!.id);
    expect(detail?.x).to.be.a('number');
    expect(detail?.y).to.be.a('number');
  });

  it('is accessible with interactions and a selection applied in canvas mode', async () => {
    const el = (await fixture(
      html`<lr-graph
        renderer="canvas"
        selection-mode="multiple"
        width="400"
        height="300"
        style="width:400px;height:300px"
      ></lr-graph>`
    )) as LyraGraph;
    el.nodes = nodes;
    el.edges = links;
    el.selectedNodeIds = ['a'];
    await el.updateComplete;
    await waitUntil(() => !!el.shadowRoot!.querySelector('canvas'), undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    await expect(el).to.be.accessible();
  });

  it('starts in the shared loading state before any renderer-specific markup, same as svg mode', () => {
    // Loading precedes the renderer branch. Inspect the unconnected default because an already
    // cached d3 import from graph-loader.ts may resolve before an async fixture returns.
    const el = asTestGraph(document.createElement('lr-graph'));
    el.renderer = 'canvas';
    expect((el as unknown as { loading: boolean }).loading).to.be.true;
  });
});

it('does not let a LyraGraphNode.color value inject extra CSS declarations via the node style attribute', async () => {
  const el = (await fixture(html`<lr-graph></lr-graph>`)) as LyraGraph;
  el.nodes = [
    { id: 'a', label: 'A', color: 'red; position: fixed; top: 0px' },
    { id: 'b', label: 'B' },
  ];
  el.edges = links;
  await el.updateComplete;
  await waitUntil(
    () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 2,
    undefined,
    {
      timeout: NODE_COUNT_TIMEOUT,
    }
  );
  const [coloredEl] = [
    ...el.shadowRoot!.querySelectorAll('[part="node"]'),
  ] as SVGCircleElement[];
  // Read the inline declaration to detect injected properties. Computed position on SVG shapes
  // stays static regardless.
  expect(coloredEl!.style.position).to.equal('');
  expect(coloredEl!.style.top).to.equal('');
});

it('rejects url paint servers from node, type, link, and community colors', async () => {
  const paintServer = 'url("data:image/svg+xml,<svg/>")';
  const el = await fixture<LyraGraph>(html`<lr-graph seed="42"></lr-graph>`);
  el.nodeTypes = [{ id: 'unsafe', label: 'Unsafe', color: paintServer }];
  el.nodes = [
    { id: 'a', label: 'A', type: 'unsafe', communityId: 'team' },
    { id: 'b', label: 'B', color: paintServer, communityId: 'team' },
  ];
  el.edges = [{ source: 'a', target: 'b', color: paintServer }];
  el.communities = [{ id: 'team', memberIds: [], color: paintServer }];
  await el.updateComplete;
  await waitUntil(
    () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 2,
    undefined,
    {
      timeout: NODE_COUNT_TIMEOUT,
    }
  );
  for (const node of el.shadowRoot!.querySelectorAll<SVGElement>(
    '[part="node"]'
  )) {
    expect(node.style.getPropertyValue('--lr-graph-node-fill')).to.not.contain(
      'url('
    );
  }
  expect(
    (
      el.shadowRoot!.querySelector('[part="link"]') as SVGElement
    ).style.getPropertyValue('--lr-graph-edge-color')
  ).to.equal('');
  expect(
    (
      el.shadowRoot!.querySelector('[part="hull"]') as SVGElement
    ).style.getPropertyValue('--lr-graph-hull-fill')
  ).to.equal('');
});

it('wires up d3-drag on each draggable node', async () => {
  const el = await graphSupport.mountGraphPair();
  const nodeEl = el.shadowRoot!.querySelector(
    '[part="node"]'
  ) as SVGCircleElement;
  expect(select(nodeEl).on('mousedown.drag')).to.be.a('function');
});

it('wires up d3-zoom pan/zoom on the svg', async () => {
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
  const svgEl = el.shadowRoot!.querySelector('svg') as SVGSVGElement;
  const g = el.shadowRoot!.querySelector('g') as SVGGElement;
  expect(select(svgEl).on('wheel.zoom')).to.be.a('function');
  expect(g.getAttribute('transform')).to.equal('');

  svgEl.dispatchEvent(
    new WheelEvent('wheel', {
      bubbles: true,
      cancelable: true,
      deltaY: -100,
      clientX: 10,
      clientY: 10,
    })
  );
  await el.updateComplete;
  expect(g.getAttribute('transform')).to.match(/scale\(/);
});

it('bounds zoom to a sane scaleExtent instead of zooming in unbounded', async () => {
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
  const svgEl = el.shadowRoot!.querySelector('svg') as SVGSVGElement;
  const g = el.shadowRoot!.querySelector('g') as SVGGElement;

  // A single huge wheel delta would zoom far past any sane bound if
  // scaleExtent isn't set.
  svgEl.dispatchEvent(
    new WheelEvent('wheel', {
      bubbles: true,
      cancelable: true,
      deltaY: -100000,
      clientX: 10,
      clientY: 10,
    })
  );
  await el.updateComplete;
  const match = /scale\(([^)]+)\)/.exec(g.getAttribute('transform') ?? '');
  expect(match).to.exist;
  expect(Number(match![1])).to.be.at.most(8);
});

it('retunes the live zoom scaleExtent when minZoom/maxZoom change after the svg has already been bound', async () => {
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

  // The svg is already bound to d3-zoom (with the default 0.1–8 scaleExtent)
  // by this point — this is the post-mount case that used to be a no-op.
  el.minZoom = 1;
  el.maxZoom = 2;
  await el.updateComplete;

  const svgEl = el.shadowRoot!.querySelector('svg') as SVGSVGElement;
  const g = el.shadowRoot!.querySelector('g') as SVGGElement;

  // A large wheel delta would exceed 2 without the new scale extent.
  svgEl.dispatchEvent(
    new WheelEvent('wheel', {
      bubbles: true,
      cancelable: true,
      deltaY: -100000,
      clientX: 10,
      clientY: 10,
    })
  );
  await el.updateComplete;
  const match = /scale\(([^)]+)\)/.exec(g.getAttribute('transform') ?? '');
  expect(match).to.exist;
  expect(Number(match![1])).to.be.at.most(2);
});

it('updates the charge/link forces in place when chargeStrength/edgeDistance change after mount', async () => {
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

  el.chargeStrength = -900;
  el.edgeDistance = 250;
  await el.updateComplete;

  const chargeForce = (el as any).scene.chargeForce as {
    strength: () => () => number;
  };
  const linkForce = (el as any).scene.linkForce as { distance: () => () => number };
  expect(chargeForce.strength()()).to.equal(-900);
  expect(linkForce.distance()()).to.equal(250);
});

it('still retunes chargeStrength/edgeDistance when width/height change in the same update batch', async () => {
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

  // Apply sizing and charge together so an exclusive branch would miss one retune.
  el.width = 1000;
  el.chargeStrength = -900;
  await el.updateComplete;

  const chargeForce = (el as any).scene.chargeForce as {
    strength: () => () => number;
  };
  expect(chargeForce.strength()()).to.equal(-900);
});

it('recenters the simulation and bumps alpha when width/height change post-mount', async () => {
  // Seeding cools the layout synchronously. A resize must still recenter it, and settles it again.
  const el = (await fixture(html`<lr-graph seed="7"></lr-graph>`)) as LyraGraph;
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

  const simulation = (el as any).scene.simulation as {
    alpha: () => number;
    alphaMin: () => number;
    force: (name: string) => { x: () => number; y: () => number };
  };
  expect(simulation.alpha(), 'the initial simulation has cooled').to.be.at.most(simulation.alphaMin());

  el.width = 1000;
  el.height = 400;
  await el.updateComplete;

  const center = simulation.force('center');
  expect(center.x()).to.equal(500);
  expect(center.y()).to.equal(200);
  expect(simulation.alpha()).to.be.at.most(simulation.alphaMin());
  expect((el.getNodePosition('a')!.x + el.getNodePosition('b')!.x) / 2).to.be.closeTo(500, 5);
});

// Guards in src/internal/numbers.ts keep NaN out of d3 forces, zoom extents and the SVG viewBox.
it('normalizes non-finite/non-positive width or height so the viewBox and force-center stay finite', async () => {
  const el = (await fixture(
    html`<lr-graph width="NaN" height="-100"></lr-graph>`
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

  const svgEl = el.shadowRoot!.querySelector('svg') as SVGSVGElement;
  expect(svgEl.getAttribute('viewBox')).to.not.match(/NaN|Infinity|-100/);

  const simulation = (el as any).scene.simulation as {
    force: (name: string) => { x: () => number; y: () => number };
  };
  const center = simulation.force('center');
  expect(Number.isFinite(center.x())).to.be.true;
  expect(Number.isFinite(center.y())).to.be.true;
});

it('normalizes public link widths before SVG, canvas, and picking geometry consume them', async () => {
  const el = (await fixture(
    html`<lr-graph layout="layered"></lr-graph>`
  )) as LyraGraph;
  el.nodes = nodes;
  el.edges = [
    { id: 'nan', source: 'a', target: 'b', width: NaN },
    { id: 'negative', source: 'a', target: 'b', width: -4 },
    { id: 'infinite', source: 'a', target: 'b', width: Infinity },
    { id: 'valid', source: 'a', target: 'b', width: 2.25 },
  ];
  await el.updateComplete;
  await waitUntil(
    () => el.shadowRoot!.querySelectorAll('[part="link"]').length === 4,
    undefined,
    {
      timeout: NODE_COUNT_TIMEOUT,
    }
  );
  const svgWidths = [...el.shadowRoot!.querySelectorAll('[part="link"]')].map(
    (link) => Number(link.getAttribute('stroke-width'))
  );
  expect(svgWidths).to.deep.equal([1.5, 0, 1.5, 2.25]);

  el.renderer = 'canvas';
  await el.updateComplete;

  await waitUntil(() => !!graphSupport.graphWork(el).canvasSurface.canvasScene, undefined, {
    timeout: NODE_COUNT_TIMEOUT,
  });
  expect(
    graphSupport.graphWork(el).canvasSurface.canvasScene!.links.map((link) => link.width)
  ).to.deep.equal([1.5, 0, 1.5, 2.25]);
  expect(
    el.edges.map((link) => graphSupport.graphWork(el).scene.safeLinkWidth(link))
  ).to.deep.equal([1.5, 0, 1.5, 2.25]);
});

it('normalizes non-finite/negative min-zoom or max-zoom so the live scaleExtent and zoomed scale stay finite', async () => {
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

  el.minZoom = NaN;
  el.maxZoom = Infinity;
  await el.updateComplete;
  const zoomBehavior = (el as any).viewport.zoomBehavior as {
    scaleExtent: () => [number, number];
  };
  let [lo, hi] = zoomBehavior.scaleExtent();
  expect(Number.isFinite(lo)).to.be.true;
  expect(Number.isFinite(hi)).to.be.true;
  expect(lo).to.be.greaterThan(0);

  el.minZoom = -Infinity;
  el.maxZoom = -5; // a negative upper zoom bound is meaningless
  await el.updateComplete;
  [lo, hi] = zoomBehavior.scaleExtent();
  expect(Number.isFinite(lo)).to.be.true;
  expect(Number.isFinite(hi)).to.be.true;
  expect(hi).to.be.greaterThan(0);

  const svgEl = el.shadowRoot!.querySelector('svg') as SVGSVGElement;
  const g = el.shadowRoot!.querySelector('g') as SVGGElement;
  svgEl.dispatchEvent(
    new WheelEvent('wheel', {
      bubbles: true,
      cancelable: true,
      deltaY: -100000,
      clientX: 10,
      clientY: 10,
    })
  );
  await el.updateComplete;
  const match = /scale\(([^)]+)\)/.exec(g.getAttribute('transform') ?? '');
  expect(match).to.exist;
  expect(Number.isFinite(Number(match![1]))).to.be.true;
});

it('orders inverted zoom bounds before configuring d3 and imperative camera operations', async () => {
  const el = (await fixture(
    html`<lr-graph min-zoom="10" max-zoom="2"></lr-graph>`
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

  const zoomBehavior = (el as any).viewport.zoomBehavior as {
    scaleExtent: () => [number, number];
  };
  expect(zoomBehavior.scaleExtent()).to.deep.equal([2, 10]);

  expect(await el.focusNode('a', { zoom: Number.NaN })).to.equal(true);
  const group = el.shadowRoot!.querySelector('g')!;
  el.fit({ padding: Number.POSITIVE_INFINITY });
  // The final transform is only meaningful once the tween (no completion signal) has come to rest.
  const transform = (await settledTransform(group))!;
  const scale = Number(transform.match(/scale\(([-\d.]+)\)/)?.[1]);
  expect(Number.isFinite(scale)).to.equal(true);
  expect(scale).to.be.within(2, 10);
});

it('normalizes non-finite charge-strength and non-finite/negative edge-distance so the live d3-force objects never receive NaN', async () => {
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

  el.chargeStrength = NaN;
  el.edgeDistance = -250; // a negative link distance has no sane geometric meaning
  await el.updateComplete;

  const chargeForce = (el as any).scene.chargeForce as {
    strength: () => () => number;
  };
  const linkForce = (el as any).scene.linkForce as { distance: () => () => number };
  expect(Number.isFinite(chargeForce.strength()())).to.be.true;
  const distance = linkForce.distance()();
  expect(Number.isFinite(distance)).to.be.true;
  expect(distance).to.be.at.least(0);

  el.chargeStrength = Infinity;
  await el.updateComplete;
  expect(Number.isFinite(chargeForce.strength()())).to.be.true;
});

it('normalizes a non-finite seed to a finite integer instead of poisoning the deterministic spawn hash', async () => {
  const el = (await fixture(html`<lr-graph></lr-graph>`)) as LyraGraph;
  el.seed = Number.NaN;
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

  for (const n of el.nodes) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const sim = (el as any).simNodes.find((s: { id: string }) => s.id === n.id);
    expect(Number.isFinite(sim.x)).to.be.true;
    expect(Number.isFinite(sim.y)).to.be.true;
  }

  el.seed = Infinity;
  el.edges = [...links];
  await el.updateComplete;
  await waitUntil(
    () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 2,
    undefined,
    {
      timeout: NODE_COUNT_TIMEOUT,
    }
  );
  for (const n of el.nodes) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const sim = (el as any).simNodes.find((s: { id: string }) => s.id === n.id);
    expect(Number.isFinite(sim.x)).to.be.true;
    expect(Number.isFinite(sim.y)).to.be.true;
  }
});

it('leaves seed undefined (unseeded/random) alone -- only a defined-but-non-finite seed is normalized', async () => {
  const el = (await fixture(html`<lr-graph></lr-graph>`)) as LyraGraph;
  expect(el.seed).to.be.undefined;
  expect((el as any).scene.safeSeed).to.be.undefined;
});

it('normalizes a non-finite edge-label-min-zoom so the live edge-label visibility gate keeps working instead of never hiding', async () => {
  const el = (await fixture(
    html`<lr-graph with-edge-labels></lr-graph>`
  )) as LyraGraph;
  el.nodes = nodes;
  el.edges = [{ source: 'a', target: 'b', label: 'A to B' }];
  await el.updateComplete;
  await waitUntil(
    () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 2,
    undefined,
    {
      timeout: NODE_COUNT_TIMEOUT,
    }
  );

  el.edgeLabelMinZoom = Number.NaN;
  await el.updateComplete;
  expect(Number.isFinite((el as any).scene.safeEdgeLabelMinZoom)).to.be.true;

  // A NaN threshold makes every less-than comparison false. Zoom past the fallback to check the
  // gate.
  const svgEl = el.shadowRoot!.querySelector('svg') as SVGSVGElement;
  const g = el.shadowRoot!.querySelector('g') as SVGGElement;
  svgEl.dispatchEvent(
    new WheelEvent('wheel', {
      bubbles: true,
      cancelable: true,
      deltaY: 100000,
      clientX: 10,
      clientY: 10,
    })
  );
  await el.updateComplete;
  expect(g.hasAttribute('data-edge-labels-hidden')).to.be.true;
});

it('does not reassign simNodes/simLinks references on tick, only positions (avoids a full Lit re-render every animation frame)', async () => {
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

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const simNodesRef = (el as any).simNodes;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const simLinksRef = (el as any).simLinks;
  const initialCx = (
    el.shadowRoot!.querySelector('[part="node"]') as SVGCircleElement
  ).getAttribute('cx');

  // Let the simulation tick for a while.
  await waitUntil(
    () =>
      (el.shadowRoot!.querySelector('[part="node"]') as SVGCircleElement).getAttribute('cx') !== initialCx,
    'simulation ticks moved node a',
    { timeout: NODE_COUNT_TIMEOUT }
  );

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  expect((el as any).simNodes).to.equal(simNodesRef);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  expect((el as any).simLinks).to.equal(simLinksRef);
  // Tick updates must still reach the DOM without replacing reactive arrays.
  const laterCx = (
    el.shadowRoot!.querySelector('[part="node"]') as SVGCircleElement
  ).getAttribute('cx');
  expect(laterCx).to.not.equal(initialCx);
});

it('skips the settle animation under prefers-reduced-motion (jumps straight to a converged layout)', async () => {
  const originalMatchMedia = window.matchMedia;
  window.matchMedia = mediaQueryOverride(
    window,
    (query) => query === '(prefers-reduced-motion: reduce)'
  );

  try {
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

    const simulation = (el as any).scene.simulation as {
      alpha: () => number;
      alphaMin: () => number;
    };
    expect(simulation.alpha()).to.be.at.most(simulation.alphaMin());
  } finally {
    window.matchMedia = originalMatchMedia;
  }
});

it('stops and resumes an existing force simulation when the scoped motion preference changes', async () => {
  const original = window.matchMedia;
  window.matchMedia = mediaQueryOverride(window, () => false);
  try {
    const graph = await fixture<LyraGraph>(html`<lr-graph></lr-graph>`);
    graph.nodes = nodes;
    graph.edges = links;
    await graph.updateComplete;
    await waitUntil(() => graph.shadowRoot!.querySelectorAll('[part="node"]').length === 2, undefined, { timeout: NODE_COUNT_TIMEOUT });
    const simulation = (graph as any).scene.simulation;
    const stop = simulation.stop;
    const restart = simulation.restart;
    let stops = 0;
    let restarts = 0;
    simulation.stop = function () { stops += 1; return stop.call(this); };
    simulation.restart = function () { restarts += 1; return restart.call(this); };
    try {
      graph.setAttribute('data-lr-motion', 'reduce');
      await waitUntil(() => stops > 0);
      graph.setAttribute('data-lr-motion', 'system');
      await waitUntil(() => restarts > 0);
    } finally {
      simulation.stop = stop;
      simulation.restart = restart;
    }
  } finally {
    window.matchMedia = original;
  }
});

it('seeded layout: two separate instances with the same nodes/links/seed converge to bit-identical final positions', async () => {
  const seededNodes = [
    { id: 'a', label: 'A' },
    { id: 'b', label: 'B' },
    { id: 'c', label: 'C' },
  ];
  const seededLinks = [
    { source: 'a', target: 'b' },
    { source: 'b', target: 'c' },
  ];

  const positionsOf = (el: LyraGraph) =>
    Array.from(el.shadowRoot!.querySelectorAll('[part="node"]')).map((n) => ({
      cx: n.getAttribute('cx'),
      cy: n.getAttribute('cy'),
    }));

  const elA = (await fixture(
    html`<lr-graph seed="42"></lr-graph>`
  )) as LyraGraph;
  elA.nodes = seededNodes;
  elA.edges = seededLinks;
  await elA.updateComplete;
  await waitUntil(
    () => elA.shadowRoot!.querySelectorAll('[part="node"]').length === 3,
    undefined,
    {
      timeout: NODE_COUNT_TIMEOUT,
    }
  );

  const elB = (await fixture(
    html`<lr-graph seed="42"></lr-graph>`
  )) as LyraGraph;
  // Reordering nodes distinguishes ID-based seeds from array indices.
  elB.nodes = [seededNodes[2]!, seededNodes[0]!, seededNodes[1]!];
  elB.edges = seededLinks;
  await elB.updateComplete;
  await waitUntil(
    () => elB.shadowRoot!.querySelectorAll('[part="node"]').length === 3,
    undefined,
    {
      timeout: NODE_COUNT_TIMEOUT,
    }
  );

  // Match by accessible node ID because the two graphs receive different node orders.
  const byLabel = (el: LyraGraph) => {
    const map = new Map<string, { cx: string | null; cy: string | null }>();
    el.shadowRoot!.querySelectorAll('[part="node"]').forEach((n) => {
      map.set(n.getAttribute('aria-label')!, {
        cx: n.getAttribute('cx'),
        cy: n.getAttribute('cy'),
      });
    });
    return map;
  };
  const mapA = byLabel(elA);
  const mapB = byLabel(elB);
  expect(mapA.size).to.equal(3);
  for (const [label, posA] of mapA) {
    const posB = mapB.get(label);
    expect(posB, `missing node ${label} in elB`).to.exist;
    expect(posB).to.deep.equal(posA);
  }
  // Sanity: positions actually recorded, this isn't vacuously true.
  expect(positionsOf(elA).every((p) => p.cx != null && p.cy != null)).to.be
    .true;
});

it('seeded layout: different seeds produce different final positions', async () => {
  const seededNodes = [
    { id: 'a', label: 'A' },
    { id: 'b', label: 'B' },
    { id: 'c', label: 'C' },
  ];
  const seededLinks = [
    { source: 'a', target: 'b' },
    { source: 'b', target: 'c' },
  ];

  const elA = (await fixture(
    html`<lr-graph seed="1"></lr-graph>`
  )) as LyraGraph;
  elA.nodes = seededNodes;
  elA.edges = seededLinks;
  await elA.updateComplete;
  await waitUntil(
    () => elA.shadowRoot!.querySelectorAll('[part="node"]').length === 3,
    undefined,
    {
      timeout: NODE_COUNT_TIMEOUT,
    }
  );

  const elB = (await fixture(
    html`<lr-graph seed="2"></lr-graph>`
  )) as LyraGraph;
  elB.nodes = seededNodes;
  elB.edges = seededLinks;
  await elB.updateComplete;
  await waitUntil(
    () => elB.shadowRoot!.querySelectorAll('[part="node"]').length === 3,
    undefined,
    {
      timeout: NODE_COUNT_TIMEOUT,
    }
  );

  const posA = Array.from(
    elA.shadowRoot!.querySelectorAll('[part="node"]')
  ).map((n) => [n.getAttribute('cx'), n.getAttribute('cy')]);
  const posB = Array.from(
    elB.shadowRoot!.querySelectorAll('[part="node"]')
  ).map((n) => [n.getAttribute('cx'), n.getAttribute('cy')]);
  expect(posA).to.not.deep.equal(posB);
});

it('seeded layout: settles synchronously (like prefers-reduced-motion) so the layout is reproducible without waiting on animation frames', async () => {
  const el = (await fixture(html`<lr-graph seed="7"></lr-graph>`)) as LyraGraph;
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

  const simulation = (el as any).scene.simulation as {
    alpha: () => number;
    alphaMin: () => number;
  };
  expect(simulation.alpha()).to.be.at.most(simulation.alphaMin());
});

it('seed unset: layout is unaffected (still uses forceSimulation()s own random initial start, not the deterministic PRNG)', async () => {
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

  // Without a seed, the simulation still animates its settle instead of
  // jumping straight to alphaMin — the existing (pre-seed-feature) behavior.
  const simulation = (el as any).scene.simulation as {
    alpha: () => number;
    alphaMin: () => number;
  };
  expect(simulation.alpha()).to.be.greaterThan(simulation.alphaMin());
});

it('user-initiated drag still works normally after a seeded synchronous settle', async () => {
  const el = await graphSupport.mountGraphPair(7);

  const nodeEl = el.shadowRoot!.querySelector(
    '[part="node"]'
  ) as SVGCircleElement;
  expect(select(nodeEl).on('mousedown.drag')).to.be.a('function');
});

it('changing seed after nodes/links already have positions is a documented no-op (does not retroactively reposition)', async () => {
  const seededNodes = [
    { id: 'a', label: 'A' },
    { id: 'b', label: 'B' },
  ];
  const seededLinks = [{ source: 'a', target: 'b' }];

  const el = (await fixture(html`<lr-graph seed="1"></lr-graph>`)) as LyraGraph;
  el.nodes = seededNodes;
  el.edges = seededLinks;
  await el.updateComplete;
  await waitUntil(
    () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 2,
    undefined,
    {
      timeout: NODE_COUNT_TIMEOUT,
    }
  );

  const before = Array.from(
    el.shadowRoot!.querySelectorAll('[part="node"]')
  ).map((n) => [n.getAttribute('cx'), n.getAttribute('cy')]);

  // Changing the seed must preserve settled positions.
  el.seed = 999;
  await el.updateComplete;

  const after = Array.from(
    el.shadowRoot!.querySelectorAll('[part="node"]')
  ).map((n) => [n.getAttribute('cx'), n.getAttribute('cy')]);
  expect(after).to.deep.equal(before);
});

it('clamps an out-of-range LyraGraphNode.radius so the node still renders visibly-sized and focusable', async () => {
  const el = (await fixture(html`<lr-graph></lr-graph>`)) as LyraGraph;
  el.nodes = [
    { id: 'a', label: 'A', radius: 0 },
    { id: 'b', label: 'B', radius: -50 },
    { id: 'c', label: 'C', radius: 1000 },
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

  const circles = Array.from(
    el.shadowRoot!.querySelectorAll('[part="node"]')
  ) as SVGCircleElement[];
  for (const [index, circle] of circles.entries()) {
    const r = Number(circle.getAttribute('r'));
    expect(r).to.be.at.least(6);
    expect(r).to.be.at.most(24);
    expect(circle.getAttribute('tabindex')).to.equal(index === 0 ? '0' : '-1');
    expect(circle.getAttribute('role')).to.equal('button');
  }
});

it('stops the force simulation on disconnect so a detached instance stops ticking', async () => {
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

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const simulation = (el as any).scene.simulation;
  let stopped = false;
  const originalStop = simulation.stop.bind(simulation);
  simulation.stop = (...args: unknown[]) => {
    stopped = true;
    return originalStop(...args);
  };

  el.remove();
  expect(stopped, 'disconnectedCallback should call simulation.stop()').to.be
    .true;

  // Continued alpha decay would reveal a timer still animating the detached graph.
  const alphaAfterDisconnect = simulation.alpha();
  // Two paint frames: a still-running d3 timer would have ticked (and decayed alpha) by then.
  await twoFrames();
  expect(simulation.alpha()).to.equal(alphaAfterDisconnect);
});

it('does not recreate a force simulation when a structural update flushes after disconnect', async () => {
  const el = (await fixture(html`<lr-graph></lr-graph>`)) as LyraGraph;
  el.nodes = nodes;
  el.edges = links;
  await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="node"]').length === 2, undefined, {
    timeout: NODE_COUNT_TIMEOUT,
  });
  const internals = graphSupport.graphWork(el);
  const before = internals.scene.simulation;
  expect(before === undefined).to.equal(false);
  const parent = el.parentNode!;
  el.nodes = [...nodes, { id: 'c', label: 'C' }];
  el.remove();
  expect(el.isConnected).to.equal(false);
  await el.updateComplete;
  expect(el.isConnected).to.equal(false);
  expect(internals.scene.simulation === before, 'detached update must not start a replacement simulation').to.equal(true);
  parent.appendChild(el);
  try {
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="node"]').length === 3, undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
  } finally {
    internals.scene.simulation?.stop();
  }
});

it('defers force retuning until reconnect when an update flushes while detached', async () => {
  const el = (await fixture(html`<lr-graph></lr-graph>`)) as LyraGraph;
  el.nodes = nodes;
  el.edges = links;
  await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="node"]').length === 2, undefined, {
    timeout: NODE_COUNT_TIMEOUT,
  });
  const internals = el as unknown as {
    scene: {
      simulation: { restart(): unknown; stop(): void };
      chargeForce: { strength(): () => number };
    };
  };
  const simulation = internals.scene.simulation;
  const initialStrength = internals.scene.chargeForce.strength()();
  const originalRestart = simulation.restart.bind(simulation);
  let detachedRestarts = 0;
  simulation.restart = () => { detachedRestarts++; return originalRestart(); };
  const parent = el.parentNode!;
  el.chargeStrength = -900;
  el.remove();
  await el.updateComplete;
  expect(el.isConnected).to.equal(false);
  expect(internals.scene.simulation === simulation).to.equal(true);
  expect(detachedRestarts, 'detached update must not restart the stopped simulation').to.equal(0);
  expect(internals.scene.chargeForce.strength()()).to.equal(initialStrength);
  parent.appendChild(el);
  try {
    await waitUntil(() => internals.scene.chargeForce.strength()() === -900, undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
  } finally {
    internals.scene.simulation.stop();
  }
});

it('replays a detached focus-only update after reconnect', async () => {
  const el = (await fixture(html`<lr-graph></lr-graph>`)) as LyraGraph;
  el.nodes = nodes;
  el.edges = links;
  await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="node"]').length === 2, undefined, {
    timeout: NODE_COUNT_TIMEOUT,
  });
  const parent = el.parentNode!;
  const internal = graphSupport.graphWork(el);
  el.focusNodeId = 'b';
  el.remove();
  await el.updateComplete;
  expect(internal.lastAppliedFocusNodeId).to.equal(null);
  parent.appendChild(el);
  try {
    await waitUntil(() => internal.lastAppliedFocusNodeId === 'b', undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
  } finally {
    internal.scene.simulation?.stop();
  }
});

it('rebinds the final renderer after a detached renderer round trip', async () => {
  const el = (await fixture(html`<lr-graph seed="7"></lr-graph>`)) as LyraGraph;
  el.nodes = nodes;
  el.edges = links;
  await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="node"]').length === 2, undefined, {
    timeout: NODE_COUNT_TIMEOUT,
  });
  const internals = graphSupport.graphWork(el);
  const oldSvg = el.shadowRoot!.querySelector('svg');
  const parent = el.parentNode!;
  el.remove();
  el.renderer = 'canvas';
  await el.updateComplete;
  el.renderer = 'svg';
  await el.updateComplete;
  expect(el.isConnected).to.equal(false);
  expect(el.shadowRoot!.querySelector('svg') === oldSvg).to.equal(false);
  parent.appendChild(el);
  try {
    await waitUntil(() => internals.viewport.zoomedEl === el.shadowRoot!.querySelector('svg'), undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    expect(internals.viewport.zoomedEl === el.shadowRoot!.querySelector('svg')).to.equal(true);
    expect(internals.svgSurface.nodeEls[0] === el.shadowRoot!.querySelector('[part="node"]')).to.equal(true);
  } finally {
    internals.scene.simulation?.stop();
  }
});

it('does not restart the simulation from scratch on a reconnect (e.g. a drag-and-drop reparent)', async () => {
  // Seed to avoid waiting for hundreds of frames. Simulation identity proves continuity.
  const el = (await fixture(html`<lr-graph seed="7"></lr-graph>`)) as LyraGraph;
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

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const simulation = (el as any).scene.simulation as {
    alpha: () => number;
    alphaMin: () => number;
  };
  expect(simulation.alpha(), 'seeded setup should already be settled').to.be.at
    .most(simulation.alphaMin());

  const otherContainer = document.createElement('div');
  document.body.appendChild(otherContainer);
  try {
    otherContainer.appendChild(el); // reparenting an already-connected node fires disconnectedCallback then connectedCallback synchronously

    // A buggy connectedCallback kicks off its rebuild from an already-resolved
    // `loadD3()` promise's `.then()` — that callback lands on a later
    // microtask/task, not synchronously within this reparent — so give it a
    // moment to run before asserting nothing changed.
    // wait-reason: negative assertion, a reparent must not rebuild the simulation on a later task
    await aTimeout(50);

    // A from-scratch rebuild would swap in a brand-new forceSimulation() instance. The seed makes
    // either instance settle synchronously, so object identity remains the discriminating signal:
    // the same, already-settled instance must be reused instead.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect((el as any).scene.simulation).to.equal(simulation);
    expect(simulation.alpha()).to.be.at.most(simulation.alphaMin());
  } finally {
    otherContainer.remove();
  }
});

it('renders a dangling-target link as a stub off the source instead of dropping it', async () => {
  const el = (await fixture(html`<lr-graph></lr-graph>`)) as LyraGraph;
  el.nodes = nodes; // ids: a, b
  el.edges = [...links, { source: 'a', target: 'does-not-exist' }];
  await el.updateComplete;
  await waitUntil(
    () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 2,
    undefined,
    {
      timeout: NODE_COUNT_TIMEOUT,
    }
  );
  await waitUntil(
    () =>
      el.shadowRoot!.querySelectorAll('[part="link"]').length === 2 &&
      el.shadowRoot!.querySelector('[part="link"][data-dangling]') != null,
    'real link plus dangling stub rendered',
    { timeout: NODE_COUNT_TIMEOUT }
  );

  const linkEls = [...el.shadowRoot!.querySelectorAll('[part="link"]')];
  expect(linkEls).to.have.length(2); // the real a-b link, plus a dangling stub off 'a'
  const stub = linkEls.find((l) => l.hasAttribute('data-dangling'))!;
  expect(stub != null).to.equal(true);
  expect(stub.getAttribute('aria-hidden')).to.equal('true');
});

it('keeps a dangling stub synced to its source node across ticks, instead of freezing at its initial position', async () => {
  const el = (await fixture(html`<lr-graph></lr-graph>`)) as LyraGraph;
  el.nodes = nodes; // ids: a, b
  el.edges = [...links, { source: 'a', target: 'does-not-exist' }];
  await el.updateComplete;
  await waitUntil(
    () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 2,
    undefined,
    {
      timeout: NODE_COUNT_TIMEOUT,
    }
  );

  const sourceCircle = [
    ...el.shadowRoot!.querySelectorAll('[part="node"]'),
  ].find((c) => c.getAttribute('aria-label') === 'A') as SVGCircleElement;
  const stub = el.shadowRoot!.querySelector(
    '[part="link"][data-dangling]'
  ) as SVGLineElement;
  const internal = graphSupport.graphWork(el);
  internal.scene.simulation?.stop();
  const sourceNode = internal.simNodes.find((node) => node.id === 'a')!;

  internal.onTick();
  const firstSourceX = sourceCircle.getAttribute('cx');
  expect(stub.getAttribute('x1')).to.equal(firstSourceX);
  expect(stub.getAttribute('y1')).to.equal(sourceCircle.getAttribute('cy'));

  sourceNode.x = (sourceNode.x ?? 0) + 47;
  sourceNode.y = (sourceNode.y ?? 0) + 31;
  internal.onTick();
  const laterSourceX = sourceCircle.getAttribute('cx');
  expect(
    laterSourceX,
    'sanity check: the controlled tick moves the source node'
  ).to.not.equal(firstSourceX);
  // A moving source must update the rendered stub coordinates as well as the synthetic target.
  expect(stub.getAttribute('x1')).to.equal(laterSourceX);
  expect(stub.getAttribute('y1')).to.equal(sourceCircle.getAttribute('cy'));
});

it('silently drops a link whose source id has no matching node, without throwing, and still renders the valid links', async () => {
  const el = (await fixture(html`<lr-graph></lr-graph>`)) as LyraGraph;
  el.nodes = nodes; // ids: a, b
  el.edges = [...links, { source: 'does-not-exist', target: 'b' }];
  await el.updateComplete;
  await waitUntil(
    () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 2,
    undefined,
    {
      timeout: NODE_COUNT_TIMEOUT,
    }
  );
  await waitUntil(
    () => el.shadowRoot!.querySelectorAll('[part="link"]').length === 1,
    'link rendered',
    { timeout: NODE_COUNT_TIMEOUT }
  );

  const linkEls = el.shadowRoot!.querySelectorAll('[part="link"]');
  expect(linkEls.length).to.equal(1);
  expect((linkEls[0] as SVGLineElement).getAttribute('aria-label')).to.equal(
    'Link from A to B'
  );
});

it('is accessible', async () => {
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
  await expect(el).to.be.accessible();
});
