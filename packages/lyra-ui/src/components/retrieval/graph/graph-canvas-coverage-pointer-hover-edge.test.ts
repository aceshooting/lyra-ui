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
      const cameraTransitionMs = (
        el as unknown as { cameraTransitionMs: () => number }
      ).cameraTransitionMs.bind(el);
      expect(cameraTransitionMs()).to.equal(180); // no --lr-transition-base on the bare inline style -> default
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
      scheduleViewportChange: () => void;
      viewportChangeFrame: { pending: boolean };
      markCanvasDirty: () => void;
      canvasDrawFrame: {pending:boolean};
      simulation?: { stop: () => void };
      tweenCamera: (fn: () => unknown) => Promise<boolean>;
    };
    const internal = el as unknown as Internals;
    // Stop the settle animation and let any already-in-flight rAF (a real, pre-stub draw/viewport
    // frame) actually run to completion first -- both scheduleCanvasDraw() and
    // scheduleViewportChange() coalesce to at most one outstanding frame, so a frame already
    // pending from ordinary mount activity would otherwise make each call below return via that
    // "already scheduled" short-circuit before ever reaching the ownerWindow check this test targets.
    internal.simulation?.stop();
    await waitUntil(
      () => internal.viewportChangeFrame.pending === false && internal.canvasDrawFrame.pending === false,
      'in-flight canvas frames drained'
    );
    expect(internal.viewportChangeFrame.pending, 'precondition: no frame already pending').to.equal(false);
    expect(internal.canvasDrawFrame.pending, 'precondition: no frame already pending').to.equal(false);
    const restore = stubNoOwnerWindow(el);
    try {
      internal.scheduleViewportChange();
      expect(internal.viewportChangeFrame.pending).to.equal(false);
      internal.markCanvasDirty();
      expect(internal.canvasDrawFrame.pending).to.equal(false);
      expect(await internal.tweenCamera(() => ({ k: 1, x: 0, y: 0 }))).to.equal(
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
      type Internals = {
        drawCanvas: () => void;
        redrawPickCanvas: () => void;
        hitTest: (x: number, y: number) => unknown;
      };
      const internal = el as unknown as Internals;
      expect(() => internal.drawCanvas()).to.not.throw();
      expect(() => internal.redrawPickCanvas()).to.not.throw();
      const rect = canvas.getBoundingClientRect();
      expect(() =>
        internal.hitTest(rect.left + 5, rect.top + 5)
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
      const updateCanvasTooltip = (
        el as unknown as {
          updateCanvasTooltip: (hit: unknown, x: number, y: number) => void;
        }
      ).updateCanvasTooltip.bind(el);
      const rect = (
        el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement
      ).getBoundingClientRect();
      expect(() =>
        updateCanvasTooltip({ kind: 'node', node: a }, 12, 34)
      ).to.not.throw();
      const tooltip = el.shadowRoot!.querySelector(
        '[part="tooltip"]'
      ) as HTMLElement;
      // Unclamped -- the viewport-adjustment branch never ran, so this is exactly clientX/Y minus
      // the canvas's own rect offset, with no further boundary correction applied on top.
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
    type Internals = {
      scheduleViewportChange: () => void;
      markCanvasDirty: () => void;
      simulation?: { stop: () => void };
    };
    const internal = el as unknown as Internals;
    internal.simulation?.stop();
    await twoFrames(); // flush any real frame already in flight from ordinary mount activity

    // scheduleViewportChange(): schedule with a REAL ownerWindow, then swap it out before the frame
    // fires -- the callback's own `this.ownerWindow !== frameOwner` guard must bail instead of
    // emitting against a stale/foreign realm.
    let viewportChangeFired = false;
    el.addEventListener(
      'lr-viewport-change',
      () => (viewportChangeFired = true)
    );
    internal.scheduleViewportChange();
    let restore = stubNoOwnerWindow(el);
    try {
      await twoFrames();
      expect(viewportChangeFired).to.equal(false);
    } finally {
      restore();
    }

    // scheduleCanvasDraw() (via markCanvasDirty()): same shape, for the canvas draw rAF.
    internal.markCanvasDirty();
    restore = stubNoOwnerWindow(el);
    try {
      await twoFrames(); // must not throw resolving the frame against the now-unavailable owner
    } finally {
      restore();
    }

    // tweenCamera() (via focusNode()): a real, multi-frame tween started against the real window,
    // then the realm changes mid-flight -- the step() callback's own guard must abort and resolve
    // false instead of continuing to animate against a stale frameOwner.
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
      expect((el as unknown as { hoverFrame: { pending: boolean } }).hoverFrame.pending).to.equal(false);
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
    type Internals = {
      watchHostResize: () => void;
      hostResizeObserver?: { disconnect: () => void };
    };
    const internal = el as unknown as Internals;
    expect(internal.hostResizeObserver).to.exist; // precondition: a real observer is already armed
    const original = window.ResizeObserver;
    (window as unknown as { ResizeObserver?: unknown }).ResizeObserver =
      undefined;
    try {
      expect(() => internal.watchHostResize()).to.not.throw();
      expect(internal.hostResizeObserver).to.be.undefined;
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
    const internal = el as unknown as { watchCanvasDpr(): void; canvasScene?: unknown };
    const original = window.matchMedia;
    const query = original.call(window, '(resolution: 1dppx)');
    window.matchMedia = () => query;
    try {
      internal.watchCanvasDpr();
      (window as unknown as {matchMedia?: unknown}).matchMedia = undefined;
      internal.watchCanvasDpr();
      const scene = internal.canvasScene;
      query.dispatchEvent(new Event('change'));
      expect(internal.canvasScene === scene).to.equal(true);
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
      () => (el as unknown as { edgeLabelMeasureCanvas?: HTMLCanvasElement }).edgeLabelMeasureCanvas != null,
      'a real tick called edgeLabelWidth() and created edgeLabelMeasureCanvas',
      { timeout: NODE_COUNT_TIMEOUT }
    );

    type Internals = {
      ensureCanvasOwnerRealm: () => void;
      edgeLabelMeasureCanvas?: HTMLCanvasElement;
      setUpCanvasSurface: () => void;
      canvasCtx?: CanvasRenderingContext2D;
      canvasTooltipEl?: HTMLDivElement;
    };
    const internal = el as unknown as Internals;
    const measureCanvasBefore = internal.edgeLabelMeasureCanvas;
    expect(measureCanvasBefore != null).to.equal(true);
    internal.ensureCanvasOwnerRealm(); // same document, same realm -- must NOT reset the cache
    expect(internal.edgeLabelMeasureCanvas === measureCanvasBefore).to.equal(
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
      expect(() => internal.setUpCanvasSurface()).to.not.throw();
      expect(internal.canvasCtx).to.be.undefined;
      expect(internal.canvasTooltipEl).to.be.undefined;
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
      drawCanvas(): void; redrawPickCanvas(): void; hitTest(x: number, y: number): unknown;
      pickCtx: CanvasRenderingContext2D;
    };
    painting.drawCanvas();
    painting.redrawPickCanvas();
    expect(painting.pickCtx.getTransform().a).to.equal(canvas.width / 333);
    expect(painting.pickCtx.getTransform().d).to.equal(canvas.height / 222);
    expect(painting.hitTest(0, 0)).to.equal(undefined);
    canvas.style.width = '100px';
    expect(canvas.getBoundingClientRect().width).to.be.greaterThan(0);
    expect(painting.hitTest(0, 0)).to.equal(undefined);
    expect(canvas.width).to.equal(333); // dpr(1) * safeWidth fallback, not clientWidth(0)
    expect(canvas.height).to.equal(222);
  });

  it('edgeLabelWidth falls back to a sans-serif font family when --lr-font resolves empty (disconnected element, no cascade)', async () => {
    const el = asTestGraph(document.createElement('lr-graph'));
    const width = (
      el as unknown as { edgeLabelWidth: (t: string) => number }
    ).edgeLabelWidth('probe');
    expect(Number.isFinite(width)).to.be.true;
    const ctx = (
      el as unknown as { edgeLabelMeasureCtx?: CanvasRenderingContext2D }
    ).edgeLabelMeasureCtx;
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
    (el as unknown as { simulation?: { stop: () => void } }).simulation?.stop();
    type Internals = { canvasScene?: { links: { color: string }[] } };
    await waitUntil(
      () => !!(el as unknown as Internals).canvasScene,
      undefined,
      { timeout: NODE_COUNT_TIMEOUT }
    );
    const scene = (el as unknown as Internals).canvasScene!;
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
      redrawPickCanvas: () => void;
      hitTest: (x: number, y: number) => unknown;
      nodeAtCanvasPoint: (x: number, y: number) => unknown;
      updateCanvasTooltip: (hit: unknown, x: number, y: number) => void;
      canvasTooltipEl?: unknown;
    };
    const internal = el as unknown as Internals;
    expect(() => internal.redrawPickCanvas()).to.not.throw();
    expect(internal.hitTest(10, 10)).to.be.undefined;
    expect(internal.nodeAtCanvasPoint(10, 10)).to.be.undefined;
    expect(internal.canvasTooltipEl).to.be.undefined;
    expect(() =>
      internal.updateCanvasTooltip({ kind: 'node', node: {} }, 10, 10)
    ).to.not.throw();
  });

  it('bindCanvasZoom no-ops when called before d3 has loaded (defensive guard, direct call)', async () => {
    const el = asTestGraph(document.createElement('lr-graph'));
    el.renderer = 'canvas';
    expect(() =>
      (el as unknown as { bindCanvasZoom: () => void }).bindCanvasZoom()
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
    const hitTest = (
      el as unknown as { hitTest: (x: number, y: number) => unknown }
    ).hitTest.bind(el);
    expect(hitTest(-99999, -99999)).to.be.undefined;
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
    type Internals = {
      canvasPointerDownAt?: unknown;
      canvasDragNode?: unknown;
    };
    const internal = el as unknown as Internals;

    canvas.dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        button: 2,
        clientX: rect.left + 5,
        clientY: rect.top + 5,
        pointerId: 90,
      })
    );
    expect(internal.canvasPointerDownAt).to.be.undefined; // secondary button -- entirely ignored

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
    expect(internal.canvasPointerDownAt).to.exist; // click-vs-drag tracking still recorded...
    expect(internal.canvasDragNode).to.be.undefined; // ...but no node drag armed in layered layout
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
    (el as unknown as { simulation?: { stop: () => void } }).simulation?.stop();
    const target = el.simNodes.find((n) => n.id === 'a')!;
    target.x = 100;
    target.y = 100;
    (el as unknown as { pickDirty: boolean }).pickDirty = true;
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
    (el as unknown as { simulation?: { stop: () => void } }).simulation?.stop();
    const a = el.simNodes.find((n) => n.id === 'a')!;
    const b = el.simNodes.find((n) => n.id === 'b')!;
    a.x = 50;
    a.y = 150;
    b.x = 350;
    b.y = 150;
    (el as unknown as { pickDirty: boolean }).pickDirty = true;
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
      el as unknown as { linkTooltipText: (l: unknown) => string }
    ).linkTooltipText(el.simLinks[0]);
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
    const updateCanvasTooltip = (
      el as unknown as {
        updateCanvasTooltip: (hit: unknown, x: number, y: number) => void;
      }
    ).updateCanvasTooltip.bind(el);
    // Coordinates above/left of the canvas's own top-left corner -- the tooltip is anchored there
    // and would overflow past the canvas's left/top edge without the clamp.
    updateCanvasTooltip(
      { kind: 'node', node: a },
      rect.left - 50,
      rect.top - 50
    );
    const tooltip = el.shadowRoot!.querySelector(
      '[part="tooltip"]'
    ) as HTMLElement;
    // The naive, unclamped position would be exactly -50 -- proving the clamp branches actually ran
    // (rather than asserting an exact pixel value, which depends on the tooltip's own rendered box)
    // is enough: both clamps pull the position back up from that naive value.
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
    expect((el as unknown as { hoverFrame: { pending: boolean } }).hoverFrame.pending).to.equal(true);
    canvas.dispatchEvent(
      new PointerEvent('pointermove', {
        bubbles: true,
        clientX: rect.left + target.x! + 1,
        clientY: rect.top + target.y!,
        pointerId: 71,
      })
    );
    // Still pending -- the second pointermove's own scheduling attempt short-circuited.
    expect((el as unknown as { hoverFrame: { pending: boolean } }).hoverFrame.pending).to.equal(true);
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
    (el as unknown as { pendingHover?: unknown }).pendingHover = undefined; // cleared without canceling the raf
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
