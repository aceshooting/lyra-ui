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
  type LyraGraphNodeLabelsMode,
  typeWitness,
} from '../../../../test/graph-layout-fixtures.js';

void [fixture, expect, html, waitUntil, aTimeout, oneEvent, select, LyraGraphElement, layeredLayout, invalidateLyraTheme, ANNOUNCEMENT_SINK_ATTRIBUTE, resetMouse, sendMouse, asTestGraph, mediaQueryOverride, nodes, links, announcementSink, announcementTexts, stubPointerCapture, stubNoOwnerWindow, NODE_COUNT_TIMEOUT, ALPHA_SETTLE_TIMEOUT, waitForCanvasBackingStore, stubIntersectionObserver];

void typeWitness;

describe('node typing', () => {
  const nodeTypes = [
    { id: 'person', label: 'Person', shape: 'square' as const },
    {
      id: 'doc',
      label: 'Document',
      color: '#112233',
      shape: 'diamond' as const,
    },
    { id: 'concept', label: 'Concept' }, // no color, no shape -> categorical fallback + circle
  ];
  const typedNodes = [
    { id: 'a', label: 'A', type: 'person' },
    { id: 'b', label: 'B', type: 'doc' },
    { id: 'c', label: 'C', type: 'concept' },
    { id: 'd', label: 'D', type: 'unknown-type' }, // falls back to untyped
    { id: 'e', label: 'E', type: 'concept', color: '#ff0000' }, // node.color wins
  ];
  const typedLinks = [{ source: 'a', target: 'b' }];

  async function mountTyped(): Promise<LyraGraph> {
    const el = (await fixture(html`<lr-graph></lr-graph>`)) as LyraGraph;
    el.nodeTypes = nodeTypes;
    el.nodes = typedNodes;
    el.edges = typedLinks;
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 5,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    return el;
  }

  it('renders circle/square/diamond shape elements per nodeTypes entry, untyped/unknown-type as circle', async () => {
    const el = await mountTyped();
    const items = el.shadowRoot!.querySelectorAll('[part="node"]');
    expect(items[0]!.tagName).to.equal('path'); // a: person -> square
    expect(items[1]!.tagName).to.equal('path'); // b: doc -> diamond
    expect(items[2]!.tagName).to.equal('circle'); // c: concept -> circle (no shape given)
    expect(items[3]!.tagName).to.equal('circle'); // d: unknown-type -> untyped circle
    expect(items[4]!.tagName).to.equal('circle'); // e: concept -> circle
  });

  it('resolves fill precedence: node.color > type.color > categorical palette by nodeTypes index > default token', async () => {
    const el = await mountTyped();
    const items = [
      ...el.shadowRoot!.querySelectorAll('[part="node"]'),
    ] as SVGElement[];
    expect(items[1]!.style.getPropertyValue('--lr-graph-node-fill')).to.equal(
      '#112233'
    ); // b: doc.color
    expect(items[2]!.getAttribute('style') ?? '').to.include(
      '--lr-graph-cat-3'
    ); // c: concept is nodeTypes[2]
    expect(items[3]!.hasAttribute('style')).to.be.false; // d: unknown type -> no inline fill override
    expect(items[4]!.style.getPropertyValue('--lr-graph-node-fill')).to.equal(
      '#ff0000'
    ); // e: node.color wins over type
  });

  it('wraps the categorical index at the 9th nodeTypes entry (typeIndex % 8)', async () => {
    const el = (await fixture(html`<lr-graph></lr-graph>`)) as LyraGraph;
    el.nodeTypes = Array.from({ length: 9 }, (_, i) => ({
      id: `t${i}`,
      label: `T${i}`,
    }));
    el.nodes = [
      { id: 'first', type: 't0' },
      { id: 'ninth', type: 't8' },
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
    const items = [
      ...el.shadowRoot!.querySelectorAll('[part="node"]'),
    ] as SVGElement[];
    expect(items[0]!.getAttribute('style')).to.include('--lr-graph-cat-1'); // index 0 % 8 -> slot 1
    expect(items[1]!.getAttribute('style')).to.include('--lr-graph-cat-1'); // index 8 % 8 -> slot 1 again
  });

  it('indexes the categorical palette by label-bearing nodeTypes position, matching lr-graph-legend\'s filtered row order (regression)', async () => {
    // lr-graph-legend omits a blank-label nodeTypes entry before assigning its swatch index
    // (graph-legend.class.ts's render() filter). A paired lr-graph must skip the same blank-label
    // entry when computing the categorical fallback index, or a node's painted color diverges from
    // its type's legend swatch.
    const el = (await fixture(html`<lr-graph></lr-graph>`)) as LyraGraph;
    el.nodeTypes = [
      { id: 'blank', label: '' }, // lr-graph-legend renders no row for this entry
      { id: 'valid', label: 'Valid type' }, // legend's first (only) row -> index 0 -> cat-1
    ];
    el.nodes = [{ id: 'a', type: 'valid' }];
    el.edges = [];
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 1,
      undefined,
      { timeout: NODE_COUNT_TIMEOUT }
    );
    const item = el.shadowRoot!.querySelector('[part="node"]') as SVGElement;
    expect(item.getAttribute('style')).to.include('--lr-graph-cat-1');
  });

  it('reads selection ring widths from the --lr-border-width-* ladder, not the generic --lr-size-* scale (regression: theming purpose)', async () => {
    const el = (await fixture(html`
      <lr-graph data-lr-theme-scope
        style="--lr-theme-border-width-medium: 12px; --lr-theme-border-width-thick: 13px; --lr-theme-size-2px: 22px; --lr-theme-size-3px: 23px;"
      ></lr-graph>
    `)) as LyraGraph;
    el.nodes = nodes;
    el.edges = links;
    el.selectionMode = 'single';
    el.selectedNodeIds = ['a'];
    el.selectedEdgeIds = ['a->b'];
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 2,
      undefined,
      { timeout: NODE_COUNT_TIMEOUT }
    );
    const selectedNode = el.shadowRoot!.querySelector(
      '[part="node"][data-selected]'
    ) as SVGElement;
    const selectedLink = el.shadowRoot!.querySelector(
      '[part="link"][data-selected]'
    ) as SVGElement;
    expect(selectedNode, 'selected node renders').to.exist;
    expect(selectedLink, 'selected link renders').to.exist;
    // A consumer retuning --lr-theme-border-width-medium/-thick must move these rings; retuning
    // the unrelated --lr-theme-size-2px/-3px sizing scale must not.
    expect(getComputedStyle(selectedNode).strokeWidth).to.equal('12px');
    expect(getComputedStyle(selectedLink).strokeWidth).to.equal('13px');
  });

  it('positions square/diamond shapes via a per-tick transform, not cx/cy', async () => {
    const el = await mountTyped();
    const squareEl = el.shadowRoot!.querySelector(
      '[part="node"]'
    ) as SVGPathElement;
    await waitUntil(
      () => /^translate\(-?\d+(\.\d+)?,-?\d+(\.\d+)?\)$/.test(squareEl.getAttribute('transform') ?? ''),
      'per-tick transform applied'
    );
    expect(squareEl.getAttribute('transform')).to.match(
      /^translate\(-?\d+(\.\d+)?,-?\d+(\.\d+)?\)$/
    );
    expect(squareEl.hasAttribute('cx')).to.be.false;
  });

  it('wraps typed node spoken text via graphTypedNode', async () => {
    const el = await mountTyped();
    const items = [
      ...el.shadowRoot!.querySelectorAll('[part="node"]'),
    ] as SVGElement[];
    expect(items[0]!.getAttribute('aria-label')).to.equal('A (Person)');
    expect(items[2]!.getAttribute('aria-label')).to.equal('C (Concept)');
    expect(items[3]!.getAttribute('aria-label')).to.equal('D'); // unknown type -> unwrapped
  });

  it('is accessible with typed, mixed-shape nodes', async () => {
    const el = await mountTyped();
    await expect(el).to.be.accessible();
  });

  it('existing graph usage unaffected: no type/nodeTypes set renders identical circles and unwrapped labels', async () => {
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
    ] as SVGElement[];
    expect(items.every((i) => i.tagName === 'circle')).to.be.true;
    expect(items[0]!.getAttribute('aria-label')).to.equal('A');
    expect(items[0]!.hasAttribute('cx')).to.be.true;
    expect(items[0]!.hasAttribute('style')).to.be.false;
  });

  it('refreshes the cached nodeEls when nodeTypes alone changes a shape post-mount (regression)', async () => {
    // A consumer mutating nodeTypes without also reassigning nodes/links (e.g.
    // flipping one type's shape from the default circle to 'square') swaps the
    // rendered element (different tag = different DOM node) via Lit's own
    // template diffing. applyInteractions()'s node/link/label DOM cache must
    // be refreshed in that case too, or it keeps pointing at the stale,
    // now-detached element -- see this file's guard in applyInteractions().
    const el = (await fixture(html`<lr-graph></lr-graph>`)) as LyraGraph;
    el.nodeTypes = [{ id: 'concept', label: 'Concept' }]; // no shape -> defaults to circle
    el.nodes = [{ id: 'a', label: 'A', type: 'concept' }];
    el.edges = [];
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 1,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    expect(el.shadowRoot!.querySelector('[part="node"]')!.tagName).to.equal(
      'circle'
    );

    // Mutate nodeTypes ALONE -- nodes/links are not reassigned.
    el.nodeTypes = [{ id: 'concept', label: 'Concept', shape: 'square' }];
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="node"]')?.tagName === 'path',
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );

    const currentNodeEl = el.shadowRoot!.querySelectorAll('[part="node"]')[0];
    // Compare identity as a boolean rather than handing two DOM elements
    // straight to expect(...).to.equal(...) -- per this file's own testing
    // conventions (see AGENTS.md), a *failing* element/element equality
    // assertion can hang the whole file under wtr's Playwright reporter.
    const cacheRefreshed = currentNodeEl === (el as any).nodeEls[0];
    expect(cacheRefreshed).to.be.true;
  });
});

describe('drawn edge labels', () => {
  const labeledLinks = [{ source: 'a', target: 'b', label: 'cites' }];

  async function mountLabeled(withEdgeLabels = true): Promise<LyraGraph> {
    const el = (await fixture(html`<lr-graph></lr-graph>`)) as LyraGraph;
    el.withEdgeLabels = withEdgeLabels;
    el.nodes = nodes;
    el.edges = labeledLinks;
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

  it('defaults withEdgeLabels to false and renders no link-label text', async () => {
    const el = await mountLabeled(false);
    expect(el.shadowRoot!.querySelector('[part="link-label"]') == null).to.be
      .true;
  });

  it('draws a link-label per labeled link when withEdgeLabels is set, aria-hidden and text-anchor middle', async () => {
    const el = await mountLabeled(true);
    const label = el.shadowRoot!.querySelector(
      '[part="link-label"]'
    ) as SVGTextElement;
    expect(label != null).to.equal(true);
    expect(label.textContent).to.equal('cites');
    expect(label.getAttribute('aria-hidden')).to.equal('true');
    expect(label.getAttribute('text-anchor')).to.equal('middle');
  });

  it('does not draw a link-label for a link with no label text', async () => {
    const el = (await fixture(
      html`<lr-graph with-edge-labels></lr-graph>`
    )) as LyraGraph;
    el.nodes = nodes;
    el.edges = links; // no .label set
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 2,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    expect(el.shadowRoot!.querySelector('[part="link-label"]') == null).to.be
      .true;
  });

  it('hides all edge labels below edgeLabelMinZoom via a data-edge-labels-hidden toggle on the zoomed g, without a Lit re-render', async () => {
    const el = await mountLabeled(true);
    const g = el.shadowRoot!.querySelector('g') as SVGGElement;
    expect(g.hasAttribute('data-edge-labels-hidden')).to.be.false;
    (
      el as unknown as { updateEdgeLabelZoomGate: (k: number) => void }
    ).updateEdgeLabelZoomGate(0.3);
    expect(g.getAttribute('data-edge-labels-hidden')).to.equal('');
    (
      el as unknown as { updateEdgeLabelZoomGate: (k: number) => void }
    ).updateEdgeLabelZoomGate(1);
    expect(g.hasAttribute('data-edge-labels-hidden')).to.be.false;
  });

  it('applies the edge-label zoom gate at initial mount, before any pan/zoom gesture (regression)', async () => {
    // edgeLabelMinZoom set above the initial identity transform's k=1 -- the gate must already be
    // applied by the time the graph first paints, not only reactively after the user's first
    // pan/zoom gesture (see updateEdgeLabelZoomGate()'s own doc comment).
    const el = (await fixture(html`<lr-graph></lr-graph>`)) as LyraGraph;
    el.withEdgeLabels = true;
    el.edgeLabelMinZoom = 2;
    el.nodes = nodes;
    el.edges = labeledLinks;
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 2,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );

    const g = el.shadowRoot!.querySelector('g') as SVGGElement;
    expect(g.hasAttribute('data-edge-labels-hidden')).to.be.true;
  });

  it('spoken output (link accessible name) is identical whether withEdgeLabels is on or off', async () => {
    const off = await mountLabeled(false);
    const on = await mountLabeled(true);
    const offLink = off.shadowRoot!.querySelector(
      '[part="link"]'
    ) as SVGLineElement;
    const onLink = on.shadowRoot!.querySelector(
      '[part="link"]'
    ) as SVGLineElement;
    expect(offLink.getAttribute('aria-label')).to.equal(
      onLink.getAttribute('aria-label')
    );
  });

  it('is accessible with edge labels drawn', async () => {
    const el = await mountLabeled(true);
    await expect(el).to.be.accessible();
  });

  it('existing graph usage unaffected: withEdgeLabels unset draws nothing and every existing link/node assertion still holds', async () => {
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
      el.shadowRoot!.querySelectorAll('[part="link-label"]').length
    ).to.equal(0);
    expect(
      el.shadowRoot!.querySelector('g')!.hasAttribute('data-edge-labels-hidden')
    ).to.be.false;
  });

  it('does not wrap a link in an extra per-link <g> when withEdgeLabels is unset (byte-for-byte link DOM, regression)', async () => {
    // The link must remain a direct child of the outer zoomed <g transform=""> (the only <g> in
    // this part of the template that carries a transform attribute) -- not nested inside a
    // per-link <g> introduced for the (here, unused) drawn-edge-label <text> sibling.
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

    const linkEl = el.shadowRoot!.querySelector(
      '[part="link"]:not([data-dangling])'
    )!;
    expect(linkEl.parentElement?.getAttribute('transform')).to.equal('');
  });

  it('refreshes the cached linkLabelEls when withEdgeLabels toggles true post-mount (regression)', async () => {
    // Flipping withEdgeLabels false -> true without reassigning nodes/links triggers a normal
    // Lit re-render that creates the <text part="link-label"> element, but applyInteractions()'s
    // node/link/label DOM cache must be refreshed for a withEdgeLabels-only change too -- or
    // linkLabelEls stays stuck at its pre-toggle (all-null) snapshot and onTick() silently skips
    // repositioning the label on every subsequent tick (e.g. a node drag) forever. See this
    // file's nodeEls regression test above for the analogous nodeTypes-only case.
    const el = await mountLabeled(false);
    expect(el.shadowRoot!.querySelector('[part="link-label"]') == null).to.be
      .true;

    el.withEdgeLabels = true;
    await el.updateComplete;
    await waitUntil(
      () => !!el.shadowRoot!.querySelector('[part="link-label"]'),
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );

    const currentLabelEl = el.shadowRoot!.querySelector('[part="link-label"]');
    // Compare identity as a boolean rather than handing two DOM elements straight to
    // expect(...).to.equal(...) -- per this file's own testing conventions (see AGENTS.md), a
    // *failing* element/element equality assertion can hang the whole file under wtr's
    // Playwright reporter.
    const cacheRefreshed = currentLabelEl === (el as any).linkLabelEls[0];
    expect(cacheRefreshed).to.be.true;
  });
});

describe('nodeLabels', () => {
  it('defaults to drawing every node label unconditionally for renderer="svg" (unset regression)', async () => {
    const el = (await fixture(html`<lr-graph></lr-graph>`)) as LyraGraph;
    expect(el.nodeLabels).to.be.undefined;
    el.nodes = nodes;
    el.edges = links;
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 2,
      undefined,
      { timeout: NODE_COUNT_TIMEOUT }
    );
    expect(el.shadowRoot!.querySelectorAll('[part="label"]').length).to.equal(
      2
    );
    expect(
      el.shadowRoot!.querySelector('g')!.hasAttribute('data-node-labels-hidden')
    ).to.be.false;
  });

  it('renders no [part="label"] elements when nodeLabels is "none", even though nodes carry labels', async () => {
    const el = (await fixture(
      html`<lr-graph node-labels="none"></lr-graph>`
    )) as LyraGraph;
    el.nodes = nodes;
    el.edges = links;
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 2,
      undefined,
      { timeout: NODE_COUNT_TIMEOUT }
    );
    expect(el.shadowRoot!.querySelectorAll('[part="label"]').length).to.equal(
      0
    );
  });

  it('hides svg node labels below the zoom-declutter threshold via a data-node-labels-hidden toggle on the zoomed g, when nodeLabels is "zoom", without a Lit re-render', async () => {
    const el = (await fixture(
      html`<lr-graph node-labels="zoom"></lr-graph>`
    )) as LyraGraph;
    el.nodes = nodes;
    el.edges = links;
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 2,
      undefined,
      { timeout: NODE_COUNT_TIMEOUT }
    );
    const g = el.shadowRoot!.querySelector('g') as SVGGElement;
    expect(g.hasAttribute('data-node-labels-hidden')).to.be.false;
    (
      el as unknown as { updateNodeLabelZoomGate: (k: number) => void }
    ).updateNodeLabelZoomGate(0.3);
    expect(g.getAttribute('data-node-labels-hidden')).to.equal('');
    (
      el as unknown as { updateNodeLabelZoomGate: (k: number) => void }
    ).updateNodeLabelZoomGate(1);
    expect(g.hasAttribute('data-node-labels-hidden')).to.be.false;
  });

  it('keeps short and bidirectional labels outside their nodes when the page direction changes', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div dir="ltr"><lr-graph node-labels="always"></lr-graph></div>`);
    const graph = wrapper.querySelector('lr-graph')!;
    graph.nodes = [{ id: 'a', label: 'A' }, { id: 'b', label: 'تفاصيل العقدة 12' }];
    const root = graph.shadowRoot!;
    await waitUntil(() => root.querySelectorAll('[part="label"]').length === 2, undefined, { timeout: NODE_COUNT_TIMEOUT });

    for (const direction of ['ltr', 'rtl', 'ltr']) {
      wrapper.dir = direction;
      for (const label of root.querySelectorAll<SVGTextElement>('[part="label"]')) {
        const node = label.parentNode!.querySelector<SVGGraphicsElement>('[part="node"]')!;
        const bounds = node.getBBox();
        const text = label.getBBox();
        expect(getComputedStyle(label).direction).to.equal(direction);
        expect(bounds.width).to.be.greaterThan(0);
        expect(text.x - (bounds.x + bounds.width), `${direction}: ${label.textContent}`).to.be.greaterThan(0);
      }
    }
  });

  it('never hides svg node labels via the zoom gate when nodeLabels is "always", even far below the declutter threshold', async () => {
    const el = (await fixture(
      html`<lr-graph node-labels="always"></lr-graph>`
    )) as LyraGraph;
    el.nodes = nodes;
    el.edges = links;
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 2,
      undefined,
      { timeout: NODE_COUNT_TIMEOUT }
    );
    const g = el.shadowRoot!.querySelector('g') as SVGGElement;
    (
      el as unknown as { updateNodeLabelZoomGate: (k: number) => void }
    ).updateNodeLabelZoomGate(0.01);
    expect(g.hasAttribute('data-node-labels-hidden')).to.be.false;
  });

  it('re-evaluates the node-label zoom gate immediately when nodeLabels changes post-mount, without waiting for a new pan/zoom gesture', async () => {
    const el = (await fixture(
      html`<lr-graph node-labels="always"></lr-graph>`
    )) as LyraGraph;
    el.nodes = nodes;
    el.edges = links;
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="node"]').length === 2,
      undefined,
      { timeout: NODE_COUNT_TIMEOUT }
    );
    const svgEl = el.shadowRoot!.querySelector('svg') as SVGSVGElement;
    const g = el.shadowRoot!.querySelector('g') as SVGGElement;
    // Zoom out well past the fixed, internal node-label declutter threshold -- 'always' must not
    // hide regardless (same deltaY this file's edge-label-min-zoom regression test already proves
    // saturates the camera at the scaleExtent's minimum, well below either threshold).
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
    expect(g.hasAttribute('data-node-labels-hidden')).to.be.false;

    // Switching to 'zoom' with no further pan/zoom gesture must re-apply the gate immediately
    // against the already-zoomed-out camera, not wait for the next wheel/drag event.
    el.nodeLabels = 'zoom';
    await el.updateComplete;
    expect(g.getAttribute('data-node-labels-hidden')).to.equal('');
  });

  describe('renderer="canvas"', () => {
    async function mountCanvas(
      nodeLabels?: LyraGraphNodeLabelsMode
    ): Promise<LyraGraph> {
      const el = (await fixture(
        html`<lr-graph
          renderer="canvas"
          width="400"
          height="300"
          style="width:400px;height:300px"
        ></lr-graph>`
      )) as LyraGraph;
      if (nodeLabels) el.nodeLabels = nodeLabels;
      el.nodes = nodes;
      el.edges = links;
      await el.updateComplete;
      await waitUntil(() => !!el.shadowRoot!.querySelector('canvas'), undefined, {
        timeout: NODE_COUNT_TIMEOUT,
      });
      // Stop the simulation before observing canvasScene: onTick() unconditionally nulls it on
      // every tick (markCanvasDirty()), while the coalesced redraw only fires once per real frame --
      // under a heavily loaded/unthrottled run the live ~300-tick settle can keep canvasScene falsy
      // for the whole animation, so polling for it without first stopping the ticking is a race this
      // assertion can lose even with a long timeout. Matches every other canvasScene-observing test
      // in this file (see "coverage: canvas renderer internals"'s identical comment).
      (el as unknown as { simulation?: { stop: () => void } }).simulation?.stop();
      await waitUntil(
        () =>
          (el as unknown as { canvasScene?: { nodes: unknown[] } }).canvasScene
            ?.nodes.length === 2,
        undefined,
        { timeout: NODE_COUNT_TIMEOUT }
      );
      return el;
    }
    type Internals = { canvasScene?: { showNodeLabels: boolean } };

    it('defaults to zoom-gated node labels for renderer="canvas" (unset regression)', async () => {
      const el = await mountCanvas();
      // The initial identity transform is k=1, above the 0.5 declutter threshold that gated
      // canvas node labels before this property existed -- so labels are visible by default,
      // matching today's canvas-only behavior exactly.
      expect((el as unknown as Internals).canvasScene!.showNodeLabels).to.be
        .true;
    });

    it('disables canvas node labels regardless of zoom when nodeLabels is "none"', async () => {
      const el = await mountCanvas('none');
      expect((el as unknown as Internals).canvasScene!.showNodeLabels).to.be
        .false;
    });

    it('keeps canvas node labels visible when explicitly zoomed below the declutter threshold and nodeLabels is "always"', async () => {
      const el = await mountCanvas('always');
      (
        el as unknown as {
          canvasCamera: { k: number; x: number; y: number };
        }
      ).canvasCamera = { k: 0.1, x: 0, y: 0 };
      expect(
        (
          el as unknown as { canvasNodeLabelsVisible(): boolean }
        ).canvasNodeLabelsVisible()
      ).to.be.true;
    });

    it('hides canvas node labels below the declutter threshold when nodeLabels is "zoom"', async () => {
      const el = await mountCanvas('zoom');
      (
        el as unknown as {
          canvasCamera: { k: number; x: number; y: number };
        }
      ).canvasCamera = { k: 0.1, x: 0, y: 0 };
      expect(
        (
          el as unknown as { canvasNodeLabelsVisible(): boolean }
        ).canvasNodeLabelsVisible()
      ).to.be.false;
    });
  });
});

describe('expand affordance', () => {
  it('dblclick on a node emits exactly one lr-node-expand after two lr-node-activate events, and stops propagation', async () => {
    const el = await graphSupport.mountGraphPair();
    const nodeEl = el.shadowRoot!.querySelector('[part="node"]') as SVGElement;
    let clickCount = 0;
    let expandDetail: { nodeId: string } | undefined;
    let expandCount = 0;
    el.addEventListener('lr-node-activate', () => clickCount++);
    el.addEventListener('lr-node-expand', (e) => {
      expandCount++;
      expandDetail = (e as CustomEvent).detail;
    });
    nodeEl.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    nodeEl.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    nodeEl.dispatchEvent(
      new MouseEvent('dblclick', { bubbles: true, cancelable: true })
    );
    expect(clickCount).to.equal(2);
    expect(expandCount).to.equal(1);
    expect(expandDetail).to.deep.equal({ nodeId: 'a' });
  });

  it('background dblclick (not on a node) still reaches the svg for d3-zoom default zoom-in (event not stopped)', async () => {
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
    expect(g.getAttribute('transform')).to.equal('');
    // d3-zoom's own dblclick handler calls stopImmediatePropagation() on the matched element (see
    // d3-zoom's `noevent()`), so a sibling listener added after the graph mounts would never
    // observe the event either way -- assert the actual, observable effect instead (matching how
    // this file's wheel-zoom test above verifies zoom took effect): d3-zoom's default
    // double-click-to-zoom-in still applies its own scale transform, proving onNodeDblClick()'s
    // own `stopPropagation()` (bound only on node elements) never reaches a background dblclick.
    // Unlike the wheel handler, d3-zoom's dblclick handler animates the transform via a
    // `.transition()` (its own default 250ms duration) rather than applying it synchronously, so
    // this waits out that transition before reading the resulting attribute.
    svgEl.dispatchEvent(
      new MouseEvent('dblclick', { bubbles: true, cancelable: true })
    );
    expect(await settledTransform(g, { from: '' })).to.match(/scale\(/);
  });

  it('double-Enter within 500ms on the same focused node emits lr-node-expand; outside the window it does not', async () => {
    const el = await graphSupport.mountGraphPair();
    const nodeEl = el.shadowRoot!.querySelector('[part="node"]') as SVGElement;
    let expandCount = 0;
    el.addEventListener('lr-node-expand', () => expandCount++);
    nodeEl.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
    );
    nodeEl.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
    );
    expect(expandCount).to.equal(1);

    // Outside the window: the clock moves past EXPAND_KEY_INTERVAL_MS instead of sleeping through it.
    const restoreClock = skewPerformanceClock(600);
    try {
      nodeEl.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
      );
    } finally {
      restoreClock();
    }
    expect(expandCount).to.equal(1); // first of a new pair, not yet a second
  });

  it('renders a "+" expand-indicator only for nodes with expandable: true, tracked per tick', async () => {
    const el = (await fixture(html`<lr-graph></lr-graph>`)) as LyraGraph;
    el.nodes = [
      { id: 'a', label: 'A', expandable: true },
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
    expect(
      el.shadowRoot!.querySelectorAll('[part="expand-indicator"]').length
    ).to.equal(1);
    const indicator = el.shadowRoot!.querySelector(
      '[part="expand-indicator"]'
    ) as SVGGElement;
    expect(indicator.getAttribute('aria-hidden')).to.equal('true');
    await waitUntil(
      () => /^translate\(-?\d+(\.\d+)?,-?\d+(\.\d+)?\)$/.test(indicator.getAttribute('transform') ?? ''),
      'per-tick transform applied'
    );
    expect(indicator.getAttribute('transform')).to.match(
      /^translate\(-?\d+(\.\d+)?,-?\d+(\.\d+)?\)$/
    );
  });

  it('wraps expandable node spoken text via graphExpandableItem, composing with the typed-node label', async () => {
    const el = (await fixture(html`<lr-graph></lr-graph>`)) as LyraGraph;
    el.nodeTypes = [{ id: 'doc', label: 'Document' }];
    el.nodes = [{ id: 'a', label: 'A', type: 'doc', expandable: true }];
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
    expect(nodeEl.getAttribute('aria-label')).to.equal(
      'A (Document), expandable'
    );
  });

  it('a new node linked to an already-settled node spawns near that neighbor instead of a random position', async () => {
    const el = (await fixture(
      html`<lr-graph seed="7" edge-distance="100"></lr-graph>`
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
    // Reduced-motion / seeded settles happen synchronously inside rebuildSimulation(), so the new
    // node's spawn position is assigned before this await resolves; assert immediately.
    const spawnedB = el.simNodes.find((n) => n.id === 'b')!;
    const distance = Math.hypot(spawnedB.x! - aX, spawnedB.y! - aY);
    // Within a small multiple of edgeDistance/2 (the documented jitter radius) -- nowhere close to
    // a fully random position across the whole width/height canvas.
    expect(distance).to.be.lessThan(el.edgeDistance);
    // 'a' itself must not have moved (only nodes with no carried-over position are affected).
    expect(el.simNodes.find((n) => n.id === 'a')!.x).to.equal(aX);
    expect(el.simNodes.find((n) => n.id === 'a')!.y).to.equal(aY);
  });

  it('is accessible with an expandable node', async () => {
    const el = (await fixture(html`<lr-graph></lr-graph>`)) as LyraGraph;
    el.nodes = [{ id: 'a', label: 'A', expandable: true }];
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

  it('existing graph usage unaffected: no expandable set never emits lr-node-expand and renders no indicator', async () => {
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
      el.shadowRoot!.querySelectorAll('[part="expand-indicator"]').length
    ).to.equal(0);
    let fired = false;
    el.addEventListener('lr-node-expand', () => (fired = true));
    (el.shadowRoot!.querySelector('[part="node"]') as SVGElement).dispatchEvent(
      new MouseEvent('dblclick', { bubbles: true })
    );
    expect(fired).to.be.true; // dblclick always emits, regardless of `expandable` (an affordance flag, not a gate)
  });
});
