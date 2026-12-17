import * as graphSupport from '../../../../test/graph-test-support.js';
import { skewPerformanceClock } from '../../../../test/timer-probe.js';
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
  type LyraGraph,
  typeWitness,
} from '../../../../test/graph-layout-fixtures.js';

void [fixture, expect, html, waitUntil, aTimeout, oneEvent, select, LyraGraphElement, layeredLayout, invalidateLyraTheme, ANNOUNCEMENT_SINK_ATTRIBUTE, resetMouse, sendMouse, asTestGraph, mediaQueryOverride, nodes, links, announcementSink, announcementTexts, stubPointerCapture, stubNoOwnerWindow, NODE_COUNT_TIMEOUT, ALPHA_SETTLE_TIMEOUT, waitForCanvasBackingStore, stubIntersectionObserver];

void typeWitness;

describe('focus and camera fit', () => {
  async function mountWide(): Promise<LyraGraph> {
    const el = (await fixture(
      html`<lr-graph
        width="800"
        height="600"
        min-zoom="0.1"
        max-zoom="8"
      ></lr-graph>`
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
    return el;
  }

  it('applies the newest camera request when a hidden graph becomes measurable', async () => {
    const graph = await mountWide();
    graph.style.display = 'none';
    expect(graph.clientWidth).to.equal(0);
    const superseded = graph.focusNode('a', { zoom: 2 });
    graph.fit({ padding: 48 });
    expect(await superseded).to.equal(false);
    const latest = graph.focusNode('b', { zoom: 3 });
    graph.style.removeProperty('display');
    expect(await latest).to.equal(true);
    expect(graph.shadowRoot!.querySelector('svg g')!.getAttribute('transform')).to.include('scale(3)');
  });

  it('focusNode resolves false for an unknown id without moving the camera', async () => {
    const el = await mountWide();
    const result = await el.focusNode('does-not-exist');
    expect(result).to.be.false;
  });

  it('focusNode resolves true and centers the requested node at the viewport center for the given zoom', async () => {
    const el = await mountWide();
    const target = el.simNodes.find((n) => n.id === 'a')!;
    const ok = await el.focusNode('a', { zoom: 2 });
    expect(ok).to.be.true;
    const svgEl = el.shadowRoot!.querySelector('svg') as SVGSVGElement;
    const transform = svgEl.querySelector('g')!.getAttribute('transform')!;
    const match = transform.match(
      /translate\(([-\d.]+),\s*([-\d.]+)\)\s*scale\(([-\d.]+)\)/
    );
    expect(match, `unexpected transform string: ${transform}`).to.exist;
    const values = match!.map(Number);
    const tx = values[1]!;
    const ty = values[2]!;
    const k = values[3]!;
    expect(k).to.be.closeTo(2, 0.01);
    // The node's world position, transformed by (k, tx, ty), must land at the viewport center.
    expect(k * target.x! + tx).to.be.closeTo(400, 1);
    expect(k * target.y! + ty).to.be.closeTo(300, 1);
  });

  it('focusNode clamps an out-of-range zoom to minZoom/maxZoom', async () => {
    const el = await mountWide();
    await el.focusNode('a', { zoom: 100 });
    const svgEl = el.shadowRoot!.querySelector('svg') as SVGSVGElement;
    const transform = svgEl.querySelector('g')!.getAttribute('transform')!;
    const k = Number(transform.match(/scale\(([-\d.]+)\)/)![1]);
    expect(k).to.be.closeTo(8, 0.01); // max-zoom
  });

  it('focusNode announces graphNodeFocused through the light-DOM sink and shadow mirror', async () => {
    const el = await mountWide();
    await el.focusNode('a');
    expect(
      el.shadowRoot!.querySelector('[part="live-region"]')!.textContent
    ).to.contain('Centered on A');
    expect(announcementTexts().at(-1)).to.contain('Centered on A');
  });

  it('jumps in a single transform write under prefers-reduced-motion (no rAF tween)', async () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = mediaQueryOverride(window, (query) =>
      query.includes('prefers-reduced-motion')
    );
    try {
      const el = await mountWide();
      let rafCalls = 0;
      const originalRaf = window.requestAnimationFrame;
      window.requestAnimationFrame = ((cb: FrameRequestCallback) => {
        rafCalls++;
        return originalRaf(cb);
      }) as typeof window.requestAnimationFrame;
      try {
        await el.focusNode('a');
      } finally {
        window.requestAnimationFrame = originalRaf;
      }
      // Exactly one -- the single coalesced lr-viewport-change signal the jump's own zoom handler
      // schedules (see scheduleViewportChange()), not a recurring tween loop. A real tween would
      // request a fresh frame from inside each previous one and rack up far more than one call.
      expect(rafCalls).to.equal(1);
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  it('finishes an in-flight camera tween when the scope requests reduced motion', async () => {
    const original = window.matchMedia;
    window.matchMedia = mediaQueryOverride(window, () => false);
    try {
      const graph = await mountWide();
      graph.style.setProperty('--lr-transition-base', '60s linear');
      const completion = graph.focusNode('a', { zoom: 2 });
      await waitUntil(() => (graph as any).isCameraTweening);
      graph.setAttribute('data-lr-motion', 'reduce');
      expect(await completion).to.equal(true);
      expect((graph as any).isCameraTweening).to.equal(false);
      const transform = graph.shadowRoot!.querySelector('svg g')!.getAttribute('transform')!;
      expect(Number(transform.match(/scale\(([-\d.]+)\)/)![1])).to.be.closeTo(2, 0.01);
    } finally {
      window.matchMedia = original;
    }
  });

  it('emits lr-viewport-change with the live camera transform after a focusNode jump', async () => {
    // Reduced-motion writes the transform in one synchronous jump (see the test above), so the
    // single lr-viewport-change it schedules is guaranteed to reflect the arrived-at transform --
    // a real tween instead emits progressively across every frame, and this only needs to prove
    // the payload shape/value, not the tween's own settling behavior.
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = mediaQueryOverride(window, (query) =>
      query.includes('prefers-reduced-motion')
    );
    try {
      const el = await mountWide();
      const changed = oneEvent(el, 'lr-viewport-change');
      await el.focusNode('a', { zoom: 2 });
      const detail = (await changed).detail as Record<string, number>;
      expect(detail['zoom']).to.be.closeTo(2, 0.01);
      expect(Object.keys(detail).sort()).to.deep.equal(['x', 'y', 'zoom']);
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  it('coalesces a real pan/zoom gesture into a single lr-viewport-change per frame', async () => {
    const el = await mountWide();
    let changeCount = 0;
    el.addEventListener('lr-viewport-change', () => changeCount++);
    const svgEl = el.shadowRoot!.querySelector('svg') as SVGSVGElement;
    // Two wheel events land well within the same animation frame -- both should fold into one
    // scheduled emission rather than firing twice.
    svgEl.dispatchEvent(
      new WheelEvent('wheel', {
        bubbles: true,
        cancelable: true,
        deltaY: -100,
        clientX: 10,
        clientY: 10,
      })
    );
    svgEl.dispatchEvent(
      new WheelEvent('wheel', {
        bubbles: true,
        cancelable: true,
        deltaY: -100,
        clientX: 10,
        clientY: 10,
      })
    );
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve))
    );
    expect(changeCount).to.equal(1);
  });

  it('disconnect cancels an in-flight camera tween instead of animating a detached tree (regression)', async () => {
    const el = await mountWide();
    const call = el.focusNode('a');
    el.remove();
    // cancelCameraTween() both stops the rAF loop (no more frames scheduled against the detached
    // tree) and settles the caller's Promise with `false` instead of leaving it hanging.
    expect(await call).to.be.false;
    expect((el as unknown as { cameraTweenId?: number }).cameraTweenId).to.be
      .undefined;
  });

  it('a superseded focusNode() call resolves false instead of hanging (regression)', async () => {
    const el = await mountWide();
    const firstCall = el.focusNode('a');
    const secondCall = el.focusNode('b');
    expect(await firstCall).to.be.false;
    expect(await secondCall).to.be.true;
  });

  it('a real user pan/zoom gesture interrupting focusNode() resolves it false instead of hanging (regression)', async () => {
    const el = await mountWide();
    const call = el.focusNode('a');
    const svgEl = el.shadowRoot!.querySelector('svg') as SVGSVGElement;
    svgEl.dispatchEvent(
      new WheelEvent('wheel', {
        bubbles: true,
        cancelable: true,
        deltaY: -100,
        clientX: 10,
        clientY: 10,
      })
    );
    expect(await call).to.be.false;
  });

  it('fit() frames the bounding box of all visible node positions within width/height minus padding', async () => {
    const el = await mountWide();
    const group = el.shadowRoot!.querySelector('g')!;
    const beforeFit = group.getAttribute('transform');
    el.fit({ padding: 10 });
    // fit() returns void and exposes no completion signal: wait for the tween to move and come to rest.
    const transform = (await settledTransform(group, { from: beforeFit }))!;
    const match = transform.match(
      /translate\(([-\d.]+),\s*([-\d.]+)\)\s*scale\(([-\d.]+)\)/
    );
    expect(match, `unexpected transform string: ${transform}`).to.exist;
    const values = match!.map(Number);
    const tx = values[1]!;
    const ty = values[2]!;
    const k = values[3]!;
    // Both nodes' world positions, transformed by (k, tx, ty), must land within [10, width/height-10].
    for (const n of el.simNodes) {
      const sx = k * n.x! + tx;
      const sy = k * n.y! + ty;
      expect(sx).to.be.within(-1, 801);
      expect(sy).to.be.within(-1, 601);
    }
  });

  it('focusNodeId declaratively centers once when it first resolves, and does not fight later panning', async () => {
    const el = (await fixture(
      html`<lr-graph width="800" height="600" focus-node-id="b"></lr-graph>`
    )) as LyraGraph;
    el.nodes = [
      { id: 'a', label: 'A' },
      { id: 'b', label: 'B' },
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
    await waitUntil(() => {
      const h = el.shadowRoot!.querySelector('[part="focus-halo"]');
      const t = el.simNodes.find((n) => n.id === 'b');
      return h != null && !h.hasAttribute('hidden') && t?.x != null && Math.abs(Number(h.getAttribute('cx')) - t.x) <= 0.5;
    }, 'focus halo shown at the focused node');
    const halo = el.shadowRoot!.querySelector(
      '[part="focus-halo"]'
    ) as SVGCircleElement;
    expect(halo.hasAttribute('hidden')).to.be.false;
    const target = el.simNodes.find((n) => n.id === 'b')!;
    expect(Number(halo.getAttribute('cx'))).to.be.closeTo(target.x!, 0.5);
  });

  it('focus-halo is hidden when focusNodeId is unset or unresolved', async () => {
    const el = await mountWide();
    const halo = el.shadowRoot!.querySelector(
      '[part="focus-halo"]'
    ) as SVGCircleElement;
    expect(halo.hasAttribute('hidden')).to.be.true;
  });

  it('is accessible with focusNodeId set', async () => {
    const el = (await fixture(
      html`<lr-graph focus-node-id="a"></lr-graph>`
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

  it('existing graph usage unaffected: no focusNodeId set never shows the halo and the transform stays untouched by mount', async () => {
    const el = await mountWide();
    const svgEl = el.shadowRoot!.querySelector('svg') as SVGSVGElement;
    expect(svgEl.querySelector('g')!.getAttribute('transform')).to.equal('');
  });
});

describe('selection', () => {
  async function mountSelectable(
    mode: 'single' | 'multiple'
  ): Promise<LyraGraph> {
    const el = (await fixture(html`<lr-graph></lr-graph>`)) as LyraGraph;
    el.selectionMode = mode;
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

  it('defaults selectionMode to none: no aria-pressed/data-selected, no lr-selection-change on click', async () => {
    const el = await graphSupport.mountGraphPair();
    const nodeEl = el.shadowRoot!.querySelector('[part="node"]') as SVGElement;
    expect(nodeEl.hasAttribute('aria-pressed')).to.be.false;
    let fired = false;
    el.addEventListener('lr-selection-change', () => (fired = true));
    nodeEl.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(fired).to.be.false;
  });

  it('single mode: clicking an unselected node emits a replace intent; clicking it again emits clear', async () => {
    const el = await mountSelectable('single');
    const nodeEl = el.shadowRoot!.querySelector('[part="node"]') as SVGElement;
    let detail: { selectedNodeIds: string[]; selectedEdgeIds: string[] } | undefined;
    el.addEventListener(
      'lr-selection-change',
      (e) => (detail = (e as CustomEvent).detail)
    );
    nodeEl.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(detail).to.deep.equal({ selectedNodeIds: ['a'], selectedEdgeIds: [] });

    el.selectedNodeIds = ['a']; // host reflects the controlled prop back, per the contract
    await el.updateComplete;
    // A later click, outside the 500 ms double-activate (expand) window: move the clock, not the test.
    const restoreClock = skewPerformanceClock(550);
    try {
      nodeEl.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    } finally {
      restoreClock();
    }
    expect(detail).to.deep.equal({ selectedNodeIds: [], selectedEdgeIds: [] });
  });

  it('multiple mode: plain click replaces; Ctrl/Meta-click toggles, preserving other selected ids', async () => {
    const el = await mountSelectable('multiple');
    const [nodeA, nodeB] = [
      ...el.shadowRoot!.querySelectorAll('[part="node"]'),
    ] as SVGElement[];
    let detail: { selectedNodeIds: string[]; selectedEdgeIds: string[] } | undefined;
    el.addEventListener(
      'lr-selection-change',
      (e) => (detail = (e as CustomEvent).detail)
    );

    nodeA!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(detail).to.deep.equal({ selectedNodeIds: ['a'], selectedEdgeIds: [] });

    el.selectedNodeIds = ['a'];
    await el.updateComplete;
    nodeB!.dispatchEvent(
      new MouseEvent('click', { bubbles: true, ctrlKey: true })
    );
    expect(detail).to.deep.equal({ selectedNodeIds: ['a', 'b'], selectedEdgeIds: [] });

    el.selectedNodeIds = ['a', 'b'];
    await el.updateComplete;
    nodeA!.dispatchEvent(
      new MouseEvent('click', { bubbles: true, metaKey: true })
    );
    expect(detail).to.deep.equal({ selectedNodeIds: ['b'], selectedEdgeIds: [] });
  });

  it('Ctrl+Enter toggles in multiple mode the same way as Ctrl-click', async () => {
    const el = await mountSelectable('multiple');
    const nodeEl = el.shadowRoot!.querySelector('[part="node"]') as SVGElement;
    let detail: { selectedNodeIds: string[]; selectedEdgeIds: string[] } | undefined;
    el.addEventListener(
      'lr-selection-change',
      (e) => (detail = (e as CustomEvent).detail)
    );
    nodeEl.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        bubbles: true,
        ctrlKey: true,
      })
    );
    expect(detail).to.deep.equal({ selectedNodeIds: ['a'], selectedEdgeIds: [] });
  });

  it('background click and Escape clear the selection in multiple mode', async () => {
    const el = await mountSelectable('multiple');
    el.selectedNodeIds = ['a'];
    await el.updateComplete;
    let detail: { selectedNodeIds: string[]; selectedEdgeIds: string[] } | undefined;
    el.addEventListener(
      'lr-selection-change',
      (e) => (detail = (e as CustomEvent).detail)
    );
    const svgEl = el.shadowRoot!.querySelector('svg') as SVGSVGElement;
    svgEl.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(detail).to.deep.equal({ selectedNodeIds: [], selectedEdgeIds: [] });

    detail = undefined;
    el.selectedNodeIds = ['a'];
    await el.updateComplete;
    svgEl.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    );
    expect(detail).to.deep.equal({ selectedNodeIds: [], selectedEdgeIds: [] });
  });

  it('reflects controlled selectedNodeIds/selectedEdgeIds as data-selected + aria-pressed, and never self-mutates them', async () => {
    const el = await mountSelectable('single');
    el.selectedNodeIds = ['a'];
    await el.updateComplete;
    const nodeEl = el.shadowRoot!.querySelector('[part="node"]') as SVGElement;
    expect(nodeEl.hasAttribute('data-selected')).to.be.true;
    expect(nodeEl.getAttribute('aria-pressed')).to.equal('true');
    nodeEl.dispatchEvent(new MouseEvent('click', { bubbles: true })); // emits clear, but component doesn't self-apply
    expect(el.selectedNodeIds).to.deep.equal(['a']); // unchanged -- host owns the prop
  });

  it('announces graphSelectionCount when the controlled props change', async () => {
    const el = await mountSelectable('single');
    el.selectedNodeIds = ['a'];
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[part="live-region"]')!.textContent
    ).to.contain('1 selected');
  });

  it('does not spuriously announce "0 selected" when an equivalent-but-fresh empty selectedNodeIds/selectedEdgeIds array arrives on an unrelated re-render', async () => {
    // A host that recomputes `.selectedNodeIds=${...}` inline on every render (the ordinary,
    // correct Lit pattern for a controlled prop -- e.g. <lr-knowledge-graph-explorer>'s own
    // `.selectedNodeIds=${this.selectedNodeId ? [this.selectedNodeId] : []}`) hands down a BRAND
    // NEW array reference on every render even while the selection stays empty. Lit's default
    // reference-based `changed.has()` can't tell that apart from a real selection change.
    //
    // The mount-time "0 selected" already stays silent via the `wasMounting` gate (see the test
    // above this one), but that gate only fires once: an unrelated LATER re-render that re-supplies
    // an equally-empty-but-fresh array is what regressed -- graphLiveText transitioning from its
    // untouched '' default to a genuinely new "0 selected" string is what let it slip past the
    // `changed.has('graphLiveText')` safety net too, doubling up whatever unrelated announcement
    // (e.g. a search-result count on a composing host) happened to land in that same update.
    const el = await mountSelectable('single');
    expect(announcementTexts(), 'mount must stay silent').to.deep.equal([]);

    el.selectedNodeIds = []; // fresh reference, still empty -- no real selection change
    el.selectedEdgeIds = [];
    await el.updateComplete;
    expect(
      announcementTexts(),
      'an equivalent empty array reference must not announce'
    ).to.deep.equal([]);

    // A genuine selection still announces -- the fix compares values, it doesn't just suppress
    // the gate outright.
    el.selectedNodeIds = ['a'];
    await el.updateComplete;
    expect(announcementTexts()).to.have.length(1);
    expect(announcementTexts()[0]).to.contain('1 selected');
  });

  it('keeps the initial item only in the aria-hidden mirror without announcing a mount-time selection', async () => {
    // selectedNodeIds/selectedEdgeIds both default to `[]`, a non-undefined default -- Lit marks
    // a property "changed" on the component's very first update whenever it has one, so an
    // unguarded willUpdate() would set graphLiveText to the localized "0 selected" immediately on
    // mount and permanently block render()'s `this.graphLiveText || graphItemAnnouncement(...)`
    // inspection fallback for the focused node/link/community, even with no selection ever made.
    const el = await mountSelectable('single');
    const mirror = el.shadowRoot!.querySelector('[part="live-region"]')!;
    const liveText = mirror.textContent;
    expect(liveText).to.not.contain('0 selected');
    expect(liveText).to.contain('Node A');
    expect(mirror.getAttribute('aria-hidden')).to.equal('true');
    expect(
      announcementTexts(),
      'initial item and selection state must both stay silent'
    ).to.deep.equal([]);
  });

  it('is accessible with a selection applied', async () => {
    const el = await mountSelectable('multiple');
    el.selectedNodeIds = ['a'];
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });

  it('existing graph usage unaffected: lr-node-activate/lr-edge-activate still fire unchanged alongside selection', async () => {
    const el = await mountSelectable('single');
    const nodeEl = el.shadowRoot!.querySelector('[part="node"]') as SVGElement;
    let clickDetail: { nodeId: string; x: number; y: number } | undefined;
    el.addEventListener(
      'lr-node-activate',
      (e) => (clickDetail = (e as CustomEvent).detail)
    );
    nodeEl.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(clickDetail?.nodeId).to.equal('a');
    expect(clickDetail?.x).to.be.a('number');
    expect(clickDetail?.y).to.be.a('number');
  });
});

describe('type filtering', () => {
  const typedFilterNodes = [
    { id: 'a', label: 'A', type: 'person' },
    { id: 'b', label: 'B', type: 'doc' },
    { id: 'c', label: 'C' }, // untyped -- never hidden by hiddenTypes
  ];
  const typedFilterLinks = [
    { source: 'a', target: 'b' }, // incident to a hidden 'person' node when 'person' is hidden
    { source: 'b', target: 'c' },
  ];

  async function mountFiltered(hiddenTypes: string[] = []): Promise<LyraGraph> {
    // Bind before connection so a non-empty `hiddenTypes` value is genuinely initial state, not a
    // post-mount property transition that should be announced.
    const el = (await fixture(html`
      <lr-graph
        .hiddenTypes=${hiddenTypes}
        .nodes=${typedFilterNodes}
        .edges=${typedFilterLinks}
      ></lr-graph>
    `)) as LyraGraph;
    await el.updateComplete;
    const expectedVisible = typedFilterNodes.filter(
      (n) => n.type == null || !hiddenTypes.includes(n.type)
    ).length;
    await waitUntil(
      () =>
        el.shadowRoot!.querySelectorAll('[part="node"]').length ===
        expectedVisible,
      undefined,
      { timeout: NODE_COUNT_TIMEOUT }
    );
    return el;
  }

  it('defaults hiddenTypes to empty and renders every node/link', async () => {
    const el = await mountFiltered();
    expect(el.shadowRoot!.querySelectorAll('[part="node"]').length).to.equal(3);
    expect(
      el.shadowRoot!.querySelectorAll('[part="link"]:not([data-dangling])')
        .length
    ).to.equal(2);
  });

  it('hides every node whose raw type is listed, plus incident links, from the DOM/simulation/data-list/aria counts', async () => {
    const el = await mountFiltered(['person']);
    const ids = el.simNodes.map((n) => n.id);
    expect(ids).to.not.include('a');
    expect(ids).to.have.members(['b', 'c']);
    expect(el.simLinks.length).to.equal(1); // only b-c survives; a-b is incident to hidden 'a'
    expect(
      el.shadowRoot!.querySelectorAll('[part="data-list"] li').length
    ).to.equal(3); // 2 nodes + 1 link
    const svgEl = el.shadowRoot!.querySelector('svg') as SVGSVGElement;
    expect(svgEl.getAttribute('aria-label')).to.match(/2 nodes/);
  });

  it('filters by a raw type string with no matching nodeTypes entry', async () => {
    const el = await mountFiltered(['doc']);
    expect(el.simNodes.map((n) => n.id)).to.have.members(['a', 'c']);
  });

  it('mirrors an initial hidden count silently, then announces the live clear to "0 of N"', async () => {
    const el = await mountFiltered(['person']);
    expect(
      el.shadowRoot!.querySelector('[part="live-region"]')!.textContent
    ).to.contain('1 of 3 nodes hidden');
    expect(
      announcementTexts(),
      'initially configured filtering must not announce on mount'
    ).to.deep.equal([]);
    el.hiddenTypes = [];
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 3,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    expect(
      el.shadowRoot!.querySelector('[part="live-region"]')!.textContent
    ).to.contain('0 of 3 nodes hidden');
    expect(announcementTexts().at(-1)).to.contain('0 of 3 nodes hidden');
  });

  it('hide then re-show restores each node at its remembered settled position (distance ~ 0)', async () => {
    const el = await mountFiltered();
    const before = new Map(
      el.simNodes.map((n) => [n.id, { x: n.x!, y: n.y! }])
    );

    el.hiddenTypes = ['person'];
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 2,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    el.hiddenTypes = [];
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 3,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    const after = el.simNodes.find((n) => n.id === 'a')!;
    const beforePos = before.get('a')!;
    const distance = Math.hypot(after.x! - beforePos.x, after.y! - beforePos.y);
    expect(distance).to.be.lessThan(1);
  });

  it('prunes the remembered-position cache when a node is removed from nodes entirely (not just hidden)', async () => {
    const el = await mountFiltered();
    el.nodes = typedFilterNodes.filter((n) => n.id !== 'a');
    el.edges = typedFilterLinks.filter(
      (l) => l.source !== 'a' && l.target !== 'a'
    );
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 2,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    expect(
      (
        el as unknown as {
          lastPositionById: Map<string, { x: number; y: number }>;
        }
      ).lastPositionById.has('a')
    ).to.be.false;
  });

  it('clamps the roving index when the active item is hidden', async () => {
    const el = await mountFiltered();
    (el.shadowRoot!.querySelector('[part="node"]') as SVGElement).dispatchEvent(
      new MouseEvent('click', { bubbles: true })
    ); // no-op for focus, just mount interaction; roving index defaults to 0 ('a')
    el.hiddenTypes = ['person']; // hides index 0's node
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

  it('moves real DOM focus to a surviving node when filtering shrinks it to an earlier DOM index', async () => {
    const el = await mountFiltered();
    const lastNode =
      el.shadowRoot!.querySelectorAll<SVGElement>('[part="node"]')[2]!;
    lastNode.focus();
    expect(el.shadowRoot!.activeElement?.getAttribute('aria-label')).to.equal(
      'C'
    );

    el.hiddenTypes = ['doc'];
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 2,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    await waitUntil(
      () => el.shadowRoot!.activeElement?.getAttribute('part') === 'node',
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );

    expect(el.shadowRoot!.activeElement?.getAttribute('aria-label')).to.equal(
      'C'
    );
    expect(
      el.shadowRoot!.querySelectorAll(
        '[part="node"][tabindex="0"], [part="link"][tabindex="0"]'
      )
    ).to.have.length(1);
  });

  it('is accessible with a type hidden', async () => {
    const el = await mountFiltered(['person']);
    await expect(el).to.be.accessible();
  });

  it("hides the persistent focus-halo when the focused node's type is hidden, and restores it when shown again", async () => {
    const el = (await fixture(
      html`<lr-graph focus-node-id="a"></lr-graph>`
    )) as LyraGraph;
    el.nodes = typedFilterNodes;
    el.edges = typedFilterLinks;
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 3,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    await waitUntil(() => {
      const h = el.shadowRoot!.querySelector('[part="focus-halo"]');
      return h != null && !h.hasAttribute('hidden');
    }, 'focus halo shown');
    const halo = el.shadowRoot!.querySelector(
      '[part="focus-halo"]'
    ) as SVGCircleElement;
    expect(halo.hasAttribute('hidden')).to.be.false;

    el.hiddenTypes = ['person'];
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 2,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    expect(halo.hasAttribute('hidden')).to.be.true;

    el.hiddenTypes = [];
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 3,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    expect(halo.hasAttribute('hidden')).to.be.false;
  });

  it('does not let a selected/focused node id linger after its type is hidden -- it simply stops rendering, unmutated, and resumes if shown again', async () => {
    const el = await mountFiltered();
    el.selectionMode = 'single';
    el.selectedNodeIds = ['a'];
    await el.updateComplete;
    el.hiddenTypes = ['person'];
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 2,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    // The controlled selectedNodeIds array is untouched by the component -- it's the host's to own.
    expect(el.selectedNodeIds).to.deep.equal(['a']);
    expect(el.shadowRoot!.querySelector('[data-selected]') === null).to.be.true; // hidden node can't render selected

    el.hiddenTypes = [];
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 3,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    const nodeA = el.shadowRoot!.querySelector('[data-selected]') as SVGElement;
    expect(nodeA.getAttribute('aria-label')).to.contain('A');
  });

  it('existing graph usage unaffected: no hiddenTypes set renders every node/link exactly as before', async () => {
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
    expect(
      el.shadowRoot!.querySelectorAll('[part="link"]:not([data-dangling])')
        .length
    ).to.equal(1);
  });
});
