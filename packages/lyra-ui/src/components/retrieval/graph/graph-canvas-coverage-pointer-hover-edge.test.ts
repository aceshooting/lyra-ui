import { nextFrame, twoFrames } from '../../../../test/frames.js';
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

describe('coverage: ownerWindow-unavailable fallbacks', () => {
  it("computedStyle/cameraTransitionMs fall back to the element's own inline style when ownerWindow is unavailable", async () => {
    const el = (await fixture(html`<lr-graph></lr-graph>`)) as LyraGraph;
    const restore = stubNoOwnerWindow(el);
    try {
      const viewport = graphSupport.graphWork(el).viewport;
      expect(viewport.cameraTransitionMs()).to.equal(180); // no --lr-transition-base on the bare inline style -> default
    } finally {
      restore();
    }
  });

  it('scheduleViewportChange/scheduleCanvasDraw/tweenCamera no-op instead of throwing when ownerWindow is unavailable', async () => {
    const el = (await fixture(
      html`<lr-graph renderer="canvas" width="200" height="200"></lr-graph>`
    )) as LyraGraph;
    el.nodes = nodes;
    el.edges = links;
    await el.updateComplete;
    await waitUntil(() => !!el.shadowRoot!.querySelector('canvas'), undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    type Internals = {
      viewport: {
        scheduleViewportChange: () => void;
        viewportChangeFrame: { pending: boolean };
        tweenCamera: (fn: () => unknown) => Promise<boolean>;
      };
      canvasSurface: { markCanvasDirty: () => void; canvasDrawFrame: {pending:boolean}; };
      scene: { simulation?: { stop: () => void }; };
    };
    const internal = el as unknown as Internals;
    // Drain mount frames first. A pending draw or viewport frame would coalesce the request
    // before it checks ownerWindow.
    internal.scene.simulation?.stop();
    await waitUntil(
      () => internal.viewport.viewportChangeFrame.pending === false && internal.canvasSurface.canvasDrawFrame.pending === false,
      'in-flight canvas frames drained'
    );
    expect(internal.viewport.viewportChangeFrame.pending, 'precondition: no frame already pending').to.equal(false);
    expect(internal.canvasSurface.canvasDrawFrame.pending, 'precondition: no frame already pending').to.equal(false);
    const restore = stubNoOwnerWindow(el);
    try {
      internal.viewport.scheduleViewportChange();
      expect(internal.viewport.viewportChangeFrame.pending).to.equal(false);
      internal.canvasSurface.markCanvasDirty();
      expect(internal.canvasSurface.canvasDrawFrame.pending).to.equal(false);
      expect(await internal.viewport.tweenCamera(() => ({ k: 1, x: 0, y: 0 }))).to.equal(
        false
      );
    } finally {
      restore();
    }
  });

  it('drawCanvas/redrawPickCanvas/hitTest default devicePixelRatio to 1 when ownerWindow is unavailable', async () => {
    const el = (await fixture(
      html`<lr-graph renderer="canvas" width="200" height="200"></lr-graph>`
    )) as LyraGraph;
    el.nodes = nodes;
    el.edges = links;
    await el.updateComplete;
    await waitUntil(() => !!el.shadowRoot!.querySelector('canvas'), undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    const restore = stubNoOwnerWindow(el);
    try {
      const internal = graphSupport.graphWork(el);
      expect(() => internal.canvasSurface.drawCanvas()).to.not.throw();
      expect(() => internal.canvasSurface.redrawPickCanvas()).to.not.throw();
      const rect = canvas.getBoundingClientRect();
      expect(() =>
        internal.canvasSurface.hitTest(rect.left + 5, rect.top + 5)
      ).to.not.throw();
    } finally {
      restore();
    }
  });

  it('updateCanvasTooltip skips viewport clamping when ownerWindow is unavailable', async () => {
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
    const restore = stubNoOwnerWindow(el);
    try {
      const surface = graphSupport.graphWork(el).canvasSurface;
      const rect = (
        el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement
      ).getBoundingClientRect();
      expect(() =>
        surface.updateCanvasTooltip({ kind: 'node', node: a }, 12, 34)
      ).to.not.throw();
      const tooltip = el.shadowRoot!.querySelector(
        '[part="tooltip"]'
      ) as HTMLElement;
      // No clamp applies. Expect client coordinates minus the canvas offset.
      expect(tooltip.style.left).to.equal(`${12 - rect.left}px`);
      expect(tooltip.style.top).to.equal(`${34 - rect.top}px`);
    } finally {
      restore();
    }
  });

  it("onGraphKeyDown's double-activate timer falls back to 0 instead of throwing when ownerWindow is unavailable", async () => {
    const el = await graphSupport.mountGraphPair();
    const nodeEl = el.shadowRoot!.querySelector('[part="node"]') as SVGElement;
    const restore = stubNoOwnerWindow(el);
    try {
      expect(() =>
        nodeEl.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
        )
      ).to.not.throw();
    } finally {
      restore();
    }
  });

  it("scheduleViewportChange's/scheduleCanvasDraw's/tweenCamera's per-frame callbacks abort when ownerWindow changes mid-flight (no disconnect)", async () => {
    const el = (await fixture(
      html`<lr-graph renderer="canvas" width="200" height="200"></lr-graph>`
    )) as LyraGraph;
    el.nodes = nodes;
    el.edges = links;
    await el.updateComplete;
    await waitUntil(() => !!el.shadowRoot!.querySelector('canvas'), undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    const internal = graphSupport.graphWork(el);
    internal.scene.simulation?.stop();
    await twoFrames(); // flush any real frame already in flight from ordinary mount activity

    // Swap realms between scheduling and delivery to exercise the frame-owner check.
    let viewportChangeFired = false;
    el.addEventListener(
      'lr-viewport-change',
      () => (viewportChangeFired = true)
    );
    internal.viewport.scheduleViewportChange();
    let restore = stubNoOwnerWindow(el);
    try {
      await twoFrames();
      expect(viewportChangeFired).to.equal(false);
    } finally {
      restore();
    }

    // scheduleCanvasDraw() (via markCanvasDirty()): same shape, for the canvas draw rAF.
    internal.canvasSurface.markCanvasDirty();
    restore = stubNoOwnerWindow(el);
    try {
      await twoFrames(); // must not throw resolving the frame against the now-unavailable owner
    } finally {
      restore();
    }

    // Switch realms during a multi-frame tween. The stale step must abort and resolve false.
    const call = el.focusNode('a', { zoom: 2 });
    await nextFrame(); // let at least one real frame elapse so the tween is genuinely mid-flight
    restore = stubNoOwnerWindow(el);
    try {
      expect(await call).to.equal(false);
    } finally {
      restore();
    }
  });

  it('onCanvasPointerMove ignores a hover when ownerWindow is unavailable at dispatch time', async () => {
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
    const restore = stubNoOwnerWindow(el);
    try {
      canvas.dispatchEvent(
        new PointerEvent('pointermove', {
          bubbles: true,
          clientX: rect.left + target.x!,
          clientY: rect.top + target.y!,
          pointerId: 12,
        })
      );
      expect(graphSupport.graphWork(el).canvasSurface.hoverFrame.pending).to.equal(false);
    } finally {
      restore();
    }
  });
});

describe('coverage: canvas surface setup edge cases', () => {
  it('watchHostResize disconnects an existing observer and falls back gracefully when ResizeObserver is unavailable', async () => {
    const el = (await fixture(
      html`<lr-graph renderer="canvas" width="200" height="200"></lr-graph>`
    )) as LyraGraph;
    el.nodes = nodes;
    el.edges = links;
    await el.updateComplete;
    await waitUntil(() => !!el.shadowRoot!.querySelector('canvas'), undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    const internal = graphSupport.graphWork(el);
    expect(internal.viewport.hostResizeObserver).to.exist; // precondition: a real observer is already armed
    const original = window.ResizeObserver;
    (window as unknown as { ResizeObserver?: unknown }).ResizeObserver =
      undefined;
    try {
      expect(() => internal.viewport.watchHostResize()).to.not.throw();
      expect(internal.viewport.hostResizeObserver).to.be.undefined;
    } finally {
      window.ResizeObserver = original;
    }
  });

  it('watchCanvasDpr falls back gracefully when matchMedia is unavailable', async () => {
    const el = (await fixture(
      html`<lr-graph renderer="canvas" width="200" height="200"></lr-graph>`
    )) as LyraGraph;
    el.nodes = nodes;
    el.edges = links;
    await el.updateComplete;
    await waitUntil(() => !!el.shadowRoot!.querySelector('canvas'), undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    const internal = graphSupport.graphWork(el);
    const original = window.matchMedia;
    const query = original.call(window, '(resolution: 1dppx)');
    window.matchMedia = () => query;
    try {
      internal.canvasSurface.watchCanvasDpr();
      (window as unknown as {matchMedia?: unknown}).matchMedia = undefined;
      internal.canvasSurface.watchCanvasDpr();
      const scene = internal.canvasSurface.canvasScene;
      query.dispatchEvent(new Event('change'));
      expect(internal.canvasSurface.canvasScene === scene).to.equal(true);
    } finally { window.matchMedia = original; }
  });

  it('setUpCanvasSurface tolerates a missing 2D context and a missing tooltip element; ensureCanvasOwnerRealm skips an unchanged realm', async () => {
    const el = (await fixture(
      html`<lr-graph
        renderer="canvas"
        with-edge-labels
        width="200"
        height="200"
      ></lr-graph>`
    )) as LyraGraph;
    el.nodes = nodes;
    el.edges = [{ source: 'a', target: 'b', label: 'edge' }];
    await el.updateComplete;
    await waitUntil(() => !!el.shadowRoot!.querySelector('canvas'), undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    await waitUntil(
      () => graphSupport.graphWork(el).scene.edgeLabelMeasureCanvas != null,
      'a real tick called edgeLabelWidth() and created edgeLabelMeasureCanvas',
      { timeout: NODE_COUNT_TIMEOUT }
    );
    const internal = graphSupport.graphWork(el);
    const measureCanvasBefore = internal.scene.edgeLabelMeasureCanvas;
    expect(measureCanvasBefore != null).to.equal(true);
    internal.canvasSurface.ensureCanvasOwnerRealm(); // same document, same realm -- must NOT reset the cache
    expect(internal.scene.edgeLabelMeasureCanvas === measureCanvasBefore).to.equal(
      true
    );

    el.shadowRoot!.querySelector('[part="tooltip"]')?.remove();
    const originalGetContext = HTMLCanvasElement.prototype.getContext;
    (
      HTMLCanvasElement.prototype as unknown as {
        getContext: (...args: unknown[]) => unknown;
      }
    ).getContext = function () {
      return null;
    };
    try {
      expect(() => internal.canvasSurface.setUpCanvasSurface()).to.not.throw();
      expect(internal.canvasSurface.canvasCtx).to.be.undefined;
      expect(internal.canvasSurface.canvasTooltipEl).to.be.undefined;
    } finally {
      HTMLCanvasElement.prototype.getContext = originalGetContext;
    }
  });

  it('drawCanvas falls back to safeWidth/safeHeight when the canvas has no rendered client box', async () => {
    const el = (await fixture(
      html`<lr-graph
        renderer="canvas"
        width="333"
        height="222"
        style="width:0;height:0;overflow:hidden"
      ></lr-graph>`
    )) as LyraGraph;
    el.nodes = nodes;
    el.edges = links;
    await el.updateComplete;
    await waitUntil(() => !!el.shadowRoot!.querySelector('canvas'), undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    expect(canvas.clientWidth).to.equal(0); // precondition: the host itself is zero-sized
    expect(canvas.clientHeight).to.equal(0);
    const painting = el as unknown as {
      canvasSurface: {
        drawCanvas(): void;
        redrawPickCanvas(): void;
        hitTest(x: number, y: number): unknown;
        pickCtx: CanvasRenderingContext2D;
      };
    };
    painting.canvasSurface.drawCanvas();
    painting.canvasSurface.redrawPickCanvas();
    expect(painting.canvasSurface.pickCtx.getTransform().a).to.equal(canvas.width / 333);
    expect(painting.canvasSurface.pickCtx.getTransform().d).to.equal(canvas.height / 222);
    expect(painting.canvasSurface.hitTest(0, 0)).to.equal(undefined);
    canvas.style.width = '100px';
    expect(canvas.getBoundingClientRect().width).to.be.greaterThan(0);
    expect(painting.canvasSurface.hitTest(0, 0)).to.equal(undefined);
    expect(canvas.width).to.equal(333); // dpr(1) * safeWidth fallback, not clientWidth(0)
    expect(canvas.height).to.equal(222);
  });

  it('edgeLabelWidth falls back to a sans-serif font family when --lr-font resolves empty (disconnected element, no cascade)', async () => {
    const el = asTestGraph(document.createElement('lr-graph'));
    await graphSupport.graphWork(el).scene.ensure2dLoaded();
    const width = graphSupport.graphWork(el).scene.edgeLabelWidth('probe');
    expect(Number.isFinite(width)).to.be.true;
    const ctx = graphSupport.graphWork(el).scene.edgeLabelMeasureCtx;
    expect(ctx?.font).to.contain('sans-serif');
  });
});

describe('coverage: announcement-sink re-sync and camera/color-resolution edge cases', () => {
  it('announcement controller keeps active sinks in the current owner document (idempotent re-sync)', async () => {
    const el = (await fixture(html`<lr-graph></lr-graph>`)) as LyraGraph;
    type Internals = {
      announcements: {
        announcePolite(message: string): void;
        announceAssertive(message: string): void;
        current(politeness: 'polite' | 'assertive'): unknown;
        adopted(): void;
      };
    };
    const { announcements } = el as unknown as Internals;
    announcements.announcePolite('Graph status probe');
    announcements.announceAssertive('Graph error probe');
    expect(announcementTexts(document, 'polite')).to.include('Graph status probe');
    expect(announcementTexts(document, 'assertive')).to.include('Graph error probe');
    const politeBefore = announcements.current('polite');
    const assertiveBefore = announcements.current('assertive');
    expect(politeBefore != null).to.equal(true);
    expect(assertiveBefore != null).to.equal(true);
    announcements.adopted(); // same document, with no intervening release
    expect(announcements.current('polite') === politeBefore).to.equal(true);
    expect(announcements.current('assertive') === assertiveBefore).to.equal(
      true
    );
  });

  it('fit() no-ops without throwing when every node is hidden (simNodes empty), and defaults its padding option', async () => {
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
    expect(el.simNodes.length).to.equal(0);
    expect(() => el.fit()).to.not.throw(); // no options at all -- exercises the `options?.padding ?? 24` fallback too
  });

  it("fit()'s bounding-box reduction tolerates a node with still-undefined x/y (regression)", async () => {
    const el = (await fixture(
      html`<lr-graph seed="1" width="200" height="200"></lr-graph>`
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
    const a = el.simNodes.find((n) => n.id === 'a')!;
    a.x = undefined;
    a.y = undefined;
    expect(() => el.fit()).to.not.throw();
  });

  it('resolves both plain colors and unset custom properties to concrete canvas colors', async () => {
    const el = (await fixture(
      html`<lr-graph renderer="canvas" width="200" height="200"></lr-graph>`
    )) as LyraGraph;
    el.nodes = [
      { id: 'a', label: 'A' },
      { id: 'b', label: 'B' },
      { id: 'c', label: 'C' },
    ];
    el.edges = [
      { source: 'a', target: 'b', color: '#ff0000' },
      { source: 'a', target: 'c', color: 'var(--totally-unset-token-xyz)' },
    ];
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
    expect(scene.links[0]!.color).to.equal('rgb(255, 0, 0)');
    expect(scene.links[1]!.color).to.equal(getComputedStyle(el).color);
    expect(scene.links[1]!.color).to.not.include('var(');
  });
});

describe('coverage: canvas pointer and hover edge cases', () => {
  it('redrawPickCanvas/hitTest/nodeAtCanvasPoint/updateCanvasTooltip no-op when there is no canvas surface at all (svg renderer)', async () => {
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
    type Internals = {
      canvasSurface: {
        redrawPickCanvas: () => void;
        hitTest: (x: number, y: number) => unknown;
        nodeAtCanvasPoint: (x: number, y: number) => unknown;
        updateCanvasTooltip: (hit: unknown, x: number, y: number) => void;
        canvasTooltipEl?: unknown;
      };
    };
    const internal = el as unknown as Internals;
    expect(() => internal.canvasSurface.redrawPickCanvas()).to.not.throw();
    expect(internal.canvasSurface.hitTest(10, 10)).to.be.undefined;
    expect(internal.canvasSurface.nodeAtCanvasPoint(10, 10)).to.be.undefined;
    expect(internal.canvasSurface.canvasTooltipEl).to.be.undefined;
    expect(() =>
      internal.canvasSurface.updateCanvasTooltip({ kind: 'node', node: {} }, 10, 10)
    ).to.not.throw();
  });

  it('bindCanvasZoom no-ops when called before d3 has loaded (defensive guard, direct call)', async () => {
    const el = asTestGraph(document.createElement('lr-graph'));
    el.renderer = 'canvas';
    expect(() =>
      graphSupport.graphWork(el).canvasSurface.bindCanvasZoom()
    ).to.not.throw();
  });

  it('hitTest returns undefined for coordinates far outside the canvas backing store (out-of-bounds guard)', async () => {
    const el = (await fixture(
      html`<lr-graph renderer="canvas" width="200" height="200"></lr-graph>`
    )) as LyraGraph;
    el.nodes = nodes;
    el.edges = links;
    await el.updateComplete;
    await waitUntil(() => !!el.shadowRoot!.querySelector('canvas'), undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    const surface = graphSupport.graphWork(el).canvasSurface;
    expect(surface.hitTest(-99999, -99999)).to.be.undefined;
  });

  it('onCanvasPointerDown ignores a non-primary button, and arms no node drag in layered layout', async () => {
    const el = (await fixture(
      html`<lr-graph renderer="canvas" width="200" height="200"></lr-graph>`
    )) as LyraGraph;
    el.nodes = nodes;
    el.edges = links;
    await el.updateComplete;
    await waitUntil(() => !!el.shadowRoot!.querySelector('canvas'), undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    const rect = canvas.getBoundingClientRect();
    const internal = graphSupport.graphWork(el);

    canvas.dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        button: 2,
        clientX: rect.left + 5,
        clientY: rect.top + 5,
        pointerId: 90,
      })
    );
    expect(internal.canvasSurface.canvasPointerDownAt).to.be.undefined; // secondary button -- entirely ignored

    el.layout = 'layered';
    await el.updateComplete;
    canvas.dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        button: 0,
        clientX: rect.left + 5,
        clientY: rect.top + 5,
        pointerId: 91,
      })
    );
    expect(internal.canvasSurface.canvasPointerDownAt).to.exist; // click-vs-drag tracking still recorded...
    expect(internal.canvasSurface.canvasDragNode).to.be.undefined; // ...but no node drag armed in layered layout
  });

  it('takeCanvasPointerDown returns undefined for a pointerup whose id does not match the tracked pointerdown', async () => {
    const el = (await fixture(
      html`<lr-graph renderer="canvas" width="200" height="200"></lr-graph>`
    )) as LyraGraph;
    el.nodes = nodes;
    el.edges = links;
    await el.updateComplete;
    await waitUntil(() => !!el.shadowRoot!.querySelector('canvas'), undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    const rect = canvas.getBoundingClientRect();
    let clicked = false;
    el.addEventListener('lr-node-activate', () => (clicked = true));
    el.addEventListener('lr-community-activate', () => (clicked = true));
    canvas.dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        clientX: rect.left + 5,
        clientY: rect.top + 5,
        pointerId: 1,
      })
    );
    canvas.dispatchEvent(
      new PointerEvent('pointerup', {
        bubbles: true,
        clientX: rect.left + 5,
        clientY: rect.top + 5,
        pointerId: 2,
      })
    );
    expect(clicked).to.equal(false); // mismatched pointerId -- takeCanvasPointerDown() returns undefined, click dropped
  });

  it('finishCanvasNodeDrag swallows a releasePointerCapture that throws (capture already revoked by the browser)', async () => {
    const el = (await fixture(
      html`<lr-graph renderer="canvas" width="200" height="200"></lr-graph>`
    )) as LyraGraph;
    el.nodes = nodes;
    el.edges = links;
    await el.updateComplete;
    await waitUntil(() => !!el.shadowRoot!.querySelector('canvas'), undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    graphSupport.graphWork(el).scene.simulation?.stop();
    const target = el.simNodes.find((n) => n.id === 'a')!;
    target.x = 100;
    target.y = 100;
    graphSupport.graphWork(el).canvasSurface.pickDirty = true;
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    let heldId: number | undefined;
    let releaseAttempts = 0;
    canvas.setPointerCapture = id => { heldId = id; };
    canvas.hasPointerCapture = id => id === heldId;
    canvas.releasePointerCapture = () => {
      releaseAttempts++;
      throw new DOMException('already released', 'InvalidStateError');
    };
    const rect = canvas.getBoundingClientRect();
    canvas.dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        clientX: rect.left + 100,
        clientY: rect.top + 100,
        pointerId: 55,
      })
    );
    expect(() =>
      canvas.dispatchEvent(
        new PointerEvent('pointerup', {
          bubbles: true,
          clientX: rect.left + 100,
          clientY: rect.top + 100,
          pointerId: 55,
        })
      )
    ).to.not.throw();
    expect(releaseAttempts).to.equal(1);
  });

  it('a hover over a link shows its bounded tooltip text in the canvas tooltip', async () => {
    const el = (await fixture(
      html`<lr-graph
        renderer="canvas"
        seed="7"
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
    await waitForCanvasBackingStore(el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement);
    graphSupport.graphWork(el).scene.simulation?.stop();
    const a = el.simNodes.find((n) => n.id === 'a')!;
    const b = el.simNodes.find((n) => n.id === 'b')!;
    a.x = 50;
    a.y = 150;
    b.x = 350;
    b.y = 150;
    graphSupport.graphWork(el).canvasSurface.pickDirty = true;
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    const rect = canvas.getBoundingClientRect();
    canvas.dispatchEvent(
      new PointerEvent('pointermove', {
        bubbles: true,
        clientX: rect.left + 200,
        clientY: rect.top + 150,
        pointerId: 61,
      })
    );
    const tooltip = el.shadowRoot!.querySelector(
      '[part="tooltip"]'
    ) as HTMLElement;
    await waitUntil(
      () => !tooltip.hasAttribute('hidden'),
      'coalesced hover should resolve on the next frame'
    );
    const expectedLabel = (
      el as unknown as { scene: { linkTooltipText: (l: unknown) => string }; }
    ).scene.linkTooltipText(el.simLinks[0]);
    expect(tooltip.textContent).to.equal(expectedLabel);
  });

  it('updateCanvasTooltip clamps against the left/top canvas edges when the tooltip would overflow them (direct call)', async () => {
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
    const surface = graphSupport.graphWork(el).canvasSurface;
    // Anchor beyond the top-left corner to force both clamps.
    surface.updateCanvasTooltip(
      { kind: 'node', node: a },
      rect.left - 50,
      rect.top - 50
    );
    const tooltip = el.shadowRoot!.querySelector(
      '[part="tooltip"]'
    ) as HTMLElement;
    // The unclamped offset is -50. Exact corrections depend on the rendered tooltip.
    expect(parseFloat(tooltip.style.left)).to.be.greaterThan(-50);
    expect(parseFloat(tooltip.style.top)).to.be.greaterThan(-50);
  });

  it('a second pointermove within the same coalesced frame is a no-op (already-scheduled short-circuit)', async () => {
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
        pointerId: 71,
      })
    );
    expect(graphSupport.graphWork(el).canvasSurface.hoverFrame.pending).to.equal(true);
    canvas.dispatchEvent(
      new PointerEvent('pointermove', {
        bubbles: true,
        clientX: rect.left + target.x! + 1,
        clientY: rect.top + target.y!,
        pointerId: 71,
      })
    );
    // Still pending -- the second pointermove's own scheduling attempt short-circuited.
    expect(graphSupport.graphWork(el).canvasSurface.hoverFrame.pending).to.equal(true);
    const tooltip = el.shadowRoot!.querySelector(
      '[part="tooltip"]'
    ) as HTMLElement;
    await waitUntil(() => !tooltip.hasAttribute('hidden'));
  });

  it('the coalesced hover callback no-ops if pendingHover was cleared before its frame fires (regression)', async () => {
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
        pointerId: 72,
      })
    );
    graphSupport.graphWork(el).canvasSurface.pendingHover = undefined; // cleared without canceling the raf
    await twoFrames();
    const tooltip = el.shadowRoot!.querySelector(
      '[part="tooltip"]'
    ) as HTMLElement;
    expect(tooltip.hasAttribute('hidden')).to.be.true; // never resolved -- the frame found nothing pending
  });

  it('the coalesced hover callback defers resolution while the simulation is still actively ticking (unsettled, non-seeded)', async () => {
    const el = (await fixture(
      html`<lr-graph renderer="canvas" width="200" height="200"></lr-graph>`
    )) as LyraGraph; // no seed -- a real, multi-hundred-tick settle animation
    el.nodes = nodes;
    el.edges = links;
    await el.updateComplete;
    await waitUntil(() => !!el.shadowRoot!.querySelector('canvas'), undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    const rect = canvas.getBoundingClientRect();
    canvas.dispatchEvent(
      new PointerEvent('pointermove', {
        bubbles: true,
        clientX: rect.left + 50,
        clientY: rect.top + 50,
        pointerId: 77,
      })
    );
    await nextFrame(); // one coalesced frame
    const tooltip = el.shadowRoot!.querySelector(
      '[part="tooltip"]'
    ) as HTMLElement;
    expect(tooltip.hasAttribute('hidden')).to.be.true; // hover deferred, never resolved this frame
  });
});
