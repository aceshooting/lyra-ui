import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { sinkTexts } from '../../../../test/announcements.js';
import '../../../translations/ar/data.js';
import '../../../translations/ar/shared.js';
import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-flow-canvas.js';
import '../../lr-empty.js';
import '../../lr-flow-controls.js';
import '../../lr-flow-minimap.js';
import type { LyraFlowCanvas, FlowNode, FlowEdge, FlowStructureSnapshot } from '../../lr-flow-canvas.js';
import { transformCoordinates, nodes, edges, defaultCard } from '../../../../test/flow-canvas-fixtures.js';

function truncatedFlow(): { nodes: FlowNode[]; edges: FlowEdge[] } {
  const nodeCount = 151;
  return {
    nodes: Array.from({ length: nodeCount }, (_, index) => ({ id: `n-${index}` })),
    edges: [
      ...Array.from({ length: nodeCount - 1 }, (_, index) => ({
        id: `chain-${index}`,
        source: `n-${index}`,
        target: `n-${index + 1}`,
      })),
      ...Array.from({ length: nodeCount - 2 }, (_, index) => ({
        id: `span-${index + 2}`,
        source: 'n-0',
        target: `n-${index + 2}`,
      })),
    ],
  };
}

/** Waits for a `nodes`/`edges`-triggered layout pass (and any resulting announcement) to fully
 *  settle, by polling the actual internal signals instead of assuming a fixed frame count
 *  delivers them. `scheduleLayoutPass()` requests exactly one animation frame and clears its
 *  `layoutRaf` handle back to `null` as the very first synchronous step once that frame lands, so
 *  polling that handle (rather than counting three nested `requestAnimationFrame` calls) waits for
 *  precisely the condition that matters. Under CPU contention a sibling test page can suspend
 *  animation-frame delivery for an unpredictable stretch -- a fixed triple-rAF wait either
 *  resolves too early (if the pass needed more frames than assumed) or burns time waiting on
 *  frames the production code never scheduled, and neither failure mode is visible from the
 *  test's own assertions. `Announcer.isPending` (`../../../internal/announcer.ts`) is polled the
 *  same way for the throttled `announce()` flush, which lands on a real `setTimeout` rather than
 *  a frame at all. */
async function settleFlowLayout(el: LyraFlowCanvas): Promise<void> {
  const internals = el as unknown as {
    layoutRaf: unknown;
    announcer: { isPending: boolean };
  };
  // A layout pass measures node-wrapper sizes with getBoundingClientRect()/offsetWidth before a
  // freshly-created default lr-flow-node card's own content has necessarily painted at its final
  // size, so a ResizeObserver-driven second pass (onNodesResized() -> scheduleLayoutPass()) can
  // still be in flight after the first layoutRaf clears and this function's own updateComplete
  // resolves -- that second scheduling happens on the browser's own resize-observation callback,
  // which `el.updateComplete` never waits on. Loop on the actual signal until no further pass gets
  // (re)scheduled, instead of assuming one pass is always the last. Bounded to a handful of
  // rounds -- a real settle needs at most one re-measurement, so more than that indicates a
  // genuine bug rather than a settle still in progress.
  const MAX_LAYOUT_SETTLE_ROUNDS = 5;
  let round = 0;
  for (;;) {
    round += 1;
    await el.updateComplete;
    await waitUntil(() => internals.layoutRaf == null, 'flow-canvas layout pass never completed', {
      timeout: 5000,
      interval: 20,
    });
    // The layout pass's requestUpdate() (and any resulting layoutTruncated state change) still
    // needs its own Lit update cycle to flush before updated()'s announcement decision runs.
    await el.updateComplete;
    // Give a same-frame ResizeObserver callback a turn to schedule another pass before treating
    // this one as final.
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    if (internals.layoutRaf == null) break;
    if (round >= MAX_LAYOUT_SETTLE_ROUNDS) {
      throw new Error(
        `flow-canvas layout never reached quiescence after ${MAX_LAYOUT_SETTLE_ROUNDS} rounds`,
      );
    }
  }
  await waitUntil(() => !internals.announcer.isPending, 'flow-canvas announcement never flushed', {
    timeout: 3000,
    interval: 20,
  });
}

async function settleDirectChildReconciliation(el: LyraFlowCanvas): Promise<void> {
  // MutationObserver delivery and a reconciliation queue can occupy consecutive microtasks.
  await Promise.resolve();
  await Promise.resolve();
  await el.updateComplete;
  await Promise.resolve();
}

describe('direct authored-card leases', () => {
  it('leases and restores forms whose named controls mask DOM methods', async () => {
    const canvas = await fixture<LyraFlowCanvas>(html`
      <lr-flow-canvas .nodes=${[{ id: 'A' }, { id: 'B' }]}>
        <form slot="top-start"><input name="getAttribute" /></form>
        <form node-id="A"><input name="getAttribute" /><input name="removeAttribute" /></form>
        <form node-id="B" slot="original"><input name="setAttribute" /><input name="parentNode" /></form>
      </lr-flow-canvas>
    `);
    const slots = () => [...canvas.children].map(child => child.slot);
    expect(slots()).to.deep.equal(['top-start', 'node-A', 'node-B']);
    canvas.children[2]!.removeAttribute('node-id');
    await settleDirectChildReconciliation(canvas);
    expect(slots()).to.deep.equal(['top-start', 'node-A', 'original']);
    Element.prototype.removeAttribute.call(canvas.children[1]!, 'node-id');
    await settleDirectChildReconciliation(canvas);
    expect(slots()).to.deep.equal(['top-start', '', 'original']);
  });

  // These cards are unmatched on purpose; the warning itself is asserted in flow-canvas.test.ts.
  before(() => expectDevWarning('lyra-flow-canvas-unmatched-authored-card'));

  it('retargets direct cards by live node-id and restores the latest authored slot when a lease releases', async () => {
    const originalWarn = console.warn;
    console.warn = () => {};
    try {
      const el = (await fixture(html`
        <lr-flow-canvas>
          <div node-id="a" slot="author-origin" data-card="leased"></div>
          <span slot="top-end" data-companion="top-end"></span>
        </lr-flow-canvas>
      `)) as LyraFlowCanvas;
      el.nodes = [
        { id: 'a', position: { x: 0, y: 0 } },
        { id: 'b', position: { x: 200, y: 0 } },
      ];
      await el.updateComplete;
      const card = el.querySelector('[data-card="leased"]') as HTMLElement;
      const companion = el.querySelector('[data-companion="top-end"]') as HTMLElement;
      expect(card.getAttribute('slot')).to.equal('node-a');

      card.setAttribute('node-id', 'b');
      await settleDirectChildReconciliation(el);
      expect(card.getAttribute('slot')).to.equal('node-b');

      card.setAttribute('slot', 'author-reclaimed');
      el.nodes = [...el.nodes];
      await el.updateComplete;
      await settleDirectChildReconciliation(el);
      expect(card.getAttribute('slot')).to.equal('author-reclaimed');

      el.nodes = [{ id: 'a', position: { x: 0, y: 0 } }];
      await el.updateComplete;
      await settleDirectChildReconciliation(el);
      expect(card.getAttribute('slot')).to.equal('author-reclaimed');

      el.nodes = [
        { id: 'a', position: { x: 0, y: 0 } },
        { id: 'b', position: { x: 200, y: 0 } },
      ];
      await el.updateComplete;
      await settleDirectChildReconciliation(el);
      expect(card.getAttribute('slot')).to.equal('node-b');

      card.setAttribute('node-id', 'ghost');
      await settleDirectChildReconciliation(el);
      expect(card.getAttribute('slot')).to.equal('author-reclaimed');

      card.setAttribute('node-id', 'a');
      await settleDirectChildReconciliation(el);
      expect(card.getAttribute('slot')).to.equal('node-a');
      expect(companion.assignedSlot?.name).to.equal('top-end');

      card.remove();
      await settleDirectChildReconciliation(el);
      expect(card.getAttribute('slot')).to.equal('author-reclaimed');
    } finally {
      console.warn = originalWarn;
    }
  });

  it('continues after one card setter throws and projects full state to the following direct card', async () => {
    const el = (await fixture(html`<lr-flow-canvas orientation="vertical"></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'broken', type: 'broken-type', inputs: [{ id: 'in' }], outputs: [{ id: 'out' }] },
      { id: 'valid', type: 'valid-type', inputs: [{ id: 'valid-in' }], outputs: [{ id: 'valid-out' }] },
    ];
    el.selectedNodeIds = ['valid'];
    el.decorations = {
      valid: { status: 'running', progress: 0.5, detail: 'Halfway', durationMs: 125 },
    };
    await el.updateComplete;

    const throwing = document.createElement('div');
    throwing.setAttribute('node-id', 'broken');
    Object.defineProperty(throwing, 'inputs', {
      configurable: true,
      set: () => {
        throw new Error('test-only throwing card setter');
      },
    });
    const valid = document.createElement('div');
    valid.setAttribute('node-id', 'valid');
    valid.setAttribute('slot', 'author-valid-slot');
    const values: Record<string, unknown> = {};
    const record = (name: string): PropertyDescriptor => ({
      configurable: true,
      set: (value: unknown) => {
        values[name] = value;
      },
    });
    Object.defineProperties(valid, {
      inputs: record('inputs'),
      outputs: record('outputs'),
      flowType: record('flowType'),
      orientation: record('orientation'),
      selected: record('selected'),
      status: record('status'),
      progress: record('progress'),
      statusDetail: record('statusDetail'),
      durationMs: record('durationMs'),
    });
    el.append(throwing, valid);
    await settleDirectChildReconciliation(el);

    expect(valid.getAttribute('slot')).to.equal('node-valid');
    expect(values['flowType']).to.equal('valid-type');
    expect(values['orientation']).to.equal('vertical');
    expect(values['selected']).to.equal(true);
    expect(values['status']).to.equal('running');
    expect(values['progress']).to.equal(0.5);
    expect(values['statusDetail']).to.equal('Halfway');
    expect(values['durationMs']).to.equal(125);
    expect(values['inputs']).to.deep.equal([{ id: 'valid-in' }]);
    expect(values['outputs']).to.deep.equal([{ id: 'valid-out' }]);
  });

  it('restores explicit-empty and absent authored slots exactly when removed cards release their leases', async () => {
    const el = (await fixture(html`
      <lr-flow-canvas>
        <div node-id="a" slot="" data-card="empty-slot"></div>
        <div node-id="b" data-card="absent-slot"></div>
      </lr-flow-canvas>
    `)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 200, y: 0 } },
    ];
    await el.updateComplete;
    const emptySlot = el.querySelector('[data-card="empty-slot"]') as HTMLElement;
    const absentSlot = el.querySelector('[data-card="absent-slot"]') as HTMLElement;
    expect(emptySlot.getAttribute('slot')).to.equal('node-a');
    expect(absentSlot.getAttribute('slot')).to.equal('node-b');

    emptySlot.remove();
    absentSlot.remove();
    await settleDirectChildReconciliation(el);

    expect(emptySlot.hasAttribute('slot')).to.equal(true);
    expect(emptySlot.getAttribute('slot')).to.equal('');
    expect(absentSlot.hasAttribute('slot')).to.equal(false);
  });

  it('uses the adopted owner realm observer and ignores its stale callback after reconnect', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.remove();
    const iframe = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
    const ownerDocument = iframe.contentDocument!;
    const ownerWindow = iframe.contentWindow!;
    const originalMutationObserver = ownerWindow.MutationObserver;
    const observers: Array<{
      callback: MutationCallback;
      observations: Array<{ target: Node; options: MutationObserverInit }>;
      disconnects: number;
    }> = [];

    class FrameMutationObserver {
      private readonly record: (typeof observers)[number];

      constructor(callback: MutationCallback) {
        this.record = { callback, observations: [], disconnects: 0 };
        observers.push(this.record);
      }

      observe(target: Node, options: MutationObserverInit): void {
        this.record.observations.push({ target, options });
      }

      disconnect(): void {
        this.record.disconnects += 1;
      }

      takeRecords(): MutationRecord[] {
        return [];
      }
    }

    ownerWindow.MutationObserver = FrameMutationObserver as unknown as typeof MutationObserver;
    try {
      ownerDocument.adoptNode(el);
      el.nodes = [{ id: 'a', position: { x: 0, y: 0 } }];
      ownerDocument.body.append(el);
      await el.updateComplete;
      // The authored-card observer watches the host's children; other host observers (such as the
      // host description projection) watch its attributes only.
      const firstFlowObserver = observers.find((observer) =>
        observer.observations.some((observation) => observation.target === el && observation.options.childList === true),
      );
      expect(firstFlowObserver !== undefined).to.equal(true);

      const nested = ownerDocument.createElement('div');
      nested.setAttribute('node-id', 'a');
      nested.setAttribute('slot', 'nested-author-slot');
      const nestedParent = ownerDocument.createElement('div');
      nestedParent.append(nested);
      el.append(nestedParent);
      firstFlowObserver!.callback([
        { type: 'attributes', target: nested } as unknown as MutationRecord,
      ], {} as MutationObserver);
      await settleDirectChildReconciliation(el);
      expect(nested.getAttribute('slot')).to.equal('nested-author-slot');

      const card = ownerDocument.createElement('div');
      card.setAttribute('node-id', 'a');
      card.setAttribute('slot', 'frame-author-slot');
      el.append(card);
      firstFlowObserver!.callback([
        { type: 'childList', target: el } as unknown as MutationRecord,
      ], {} as MutationObserver);
      await settleDirectChildReconciliation(el);
      expect(card.getAttribute('slot')).to.equal('node-a');

      el.remove();
      expect(firstFlowObserver!.disconnects).to.equal(1);
      expect(card.getAttribute('slot')).to.equal('frame-author-slot');
      ownerDocument.body.append(el);
      await el.updateComplete;
      const secondFlowObserver = observers.find(
        (observer) =>
          observer !== firstFlowObserver &&
          observer.observations.some((observation) => observation.target === el && observation.options.childList === true),
      );
      expect(secondFlowObserver !== undefined).to.equal(true);

      card.setAttribute('slot', 'author-after-reconnect');
      firstFlowObserver!.callback([
        { type: 'childList', target: el } as unknown as MutationRecord,
      ], {} as MutationObserver);
      await settleDirectChildReconciliation(el);
      expect(card.getAttribute('slot')).to.equal('author-after-reconnect');
    } finally {
      el.remove();
      ownerWindow.MutationObserver = originalMutationObserver;
      iframe.remove();
    }
  });
});

describe('auto-layout', () => {
  it('leaves an explicitly-positioned node exactly where it was placed', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [{ id: 'a', position: { x: 40, y: 40 } }];
    await el.updateComplete;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const wrapper = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    // Chromium's CSSOM canonicalizes a `translate()` transform's serialized form with a space after
    // each comma regardless of how it was set (Lit's literal `translate(${x}px,${y}px)` attribute
    // string included). Compare coordinates rather than engine-specific CSSOM serialization.
    expect(transformCoordinates(wrapper.style.transform)).to.deep.equal([40, 40]);
  });

  it('assigns a position to every unpositioned node and fires lr-layout-change with exactly those ids', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    let detail: { positions: Record<string, { x: number; y: number }> } | undefined;
    el.addEventListener('lr-layout-change', (e) => (detail = (e as CustomEvent).detail));
    el.nodes = [{ id: 'a' }, { id: 'b', position: { x: 500, y: 500 } }, { id: 'c' }];
    el.edges = [{ id: 'a-c', source: 'a', target: 'c' }];
    await el.updateComplete;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    expect(detail).to.exist;
    expect(Object.keys(detail!.positions).sort()).to.deep.equal(['a', 'c']);
  });

  it('transposes the returned axes for orientation="vertical"', async () => {
    const horizontalEl = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    horizontalEl.nodes = [{ id: 'a' }, { id: 'b' }];
    horizontalEl.edges = [{ id: 'a-b', source: 'a', target: 'b' }];
    await horizontalEl.updateComplete;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

    const verticalEl = (await fixture(html`<lr-flow-canvas orientation="vertical"></lr-flow-canvas>`)) as LyraFlowCanvas;
    verticalEl.nodes = [{ id: 'a' }, { id: 'b' }];
    verticalEl.edges = [{ id: 'a-b', source: 'a', target: 'b' }];
    await verticalEl.updateComplete;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

    // In horizontal orientation the second (downstream) node advances along x; in vertical
    // orientation the same downstream relationship must advance along y instead.
    const hB = horizontalEl.shadowRoot!.querySelector('[data-node-id="b"]') as HTMLElement;
    const vB = verticalEl.shadowRoot!.querySelector('[data-node-id="b"]') as HTMLElement;
    const [hx] = transformCoordinates(hB.style.transform);
    const [, vy] = transformCoordinates(vB.style.transform);
    expect(hx).to.be.greaterThan(0);
    expect(vy).to.be.greaterThan(0);
  });

  it('keeps an explicitly-positioned node fixed during vertical auto-layout of an unpositioned sibling', async () => {
    // orientation="vertical" takes the un-swapped axis path when recording a fixed position for
    // the layout util (unlike the horizontal case exercised by the "assigns a position" test
    // above, which swaps x/y) -- covers that branch explicitly.
    const el = (await fixture(html`<lr-flow-canvas orientation="vertical"></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [{ id: 'a', position: { x: 40, y: 40 } }, { id: 'b' }];
    el.edges = [{ id: 'a-b', source: 'a', target: 'b' }];
    await el.updateComplete;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const wrapperA = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    expect(transformCoordinates(wrapperA.style.transform)).to.deep.equal([40, 40]);
  });

  it('keeps negative fixed coordinates out of the non-negative auto-layout boundary', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'negative', position: { x: -1000, y: -1000 } },
      { id: 'automatic' },
    ];
    el.edges = [{ id: 'negative-automatic', source: 'negative', target: 'automatic' }];
    await el.updateComplete;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

    expect(el.nodes[0]!.position).to.deep.equal({ x: -1000, y: -1000 });
    const wrapper = el.shadowRoot!.querySelector('[data-node-id="automatic"]') as HTMLElement;
    const [x, y] = transformCoordinates(wrapper.style.transform);
    expect(Number.isFinite(x)).to.equal(true);
    expect(Number.isFinite(y)).to.equal(true);
  });

  it('keeps large finite fixed coordinates out of the bounded auto-layout input', async () => {
    for (const coordinate of [Number.MAX_SAFE_INTEGER, 1e300]) {
      const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
      el.nodes = [
        { id: 'large', position: { x: coordinate, y: 0 } },
        { id: 'automatic' },
      ];
      el.edges = [{ id: 'large-automatic', source: 'large', target: 'automatic' }];
      await el.updateComplete;
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

      expect(el.nodes[0]!.position).to.deep.equal({ x: coordinate, y: 0 });
      const wrapper = el.shadowRoot!.querySelector('[data-node-id="automatic"]') as HTMLElement;
      const [x, y] = transformCoordinates(wrapper.style.transform);
      expect(Number.isFinite(x)).to.equal(true);
      expect(Number.isFinite(y)).to.equal(true);
    }
  });

  it('keeps stable node wrapper DOM identity across a nodes reorder (repeat() keying)', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 100, y: 0 } },
    ];
    await el.updateComplete;
    const before = el.shadowRoot!.querySelector('[data-node-id="b"]');
    el.nodes = [
      { id: 'b', position: { x: 100, y: 0 } },
      { id: 'a', position: { x: 0, y: 0 } },
    ];
    await el.updateComplete;
    const after = el.shadowRoot!.querySelector('[data-node-id="b"]');
    expect((before) === (after)).to.equal(true);
  });
});

describe('flow layout truth and parity', () => {
  it('counter-mirrors horizontal RTL edge labels so their final screen transform stays readable', async () => {
    const host = (await fixture(html`
      <div dir="rtl"><lr-flow-canvas style="width:400px;height:300px"></lr-flow-canvas></div>
    `)) as HTMLElement;
    const el = host.querySelector('lr-flow-canvas') as LyraFlowCanvas;
    el.nodes = nodes;
    el.edges = edges;
    await el.updateComplete;
    const label = el.shadowRoot!.querySelector('[part="edge-label"]') as SVGTextElement;
    const matrix = label.getScreenCTM()!;
    expect(label.getAttribute('transform')).to.include('scale(-1 1)');
    expect(matrix.a * matrix.d - matrix.b * matrix.c).to.be.greaterThan(0);
  });

  it('emits one measured layout request before a controlled host makes positions explicit', async () => {
    const el = (await fixture(html`
      <lr-flow-canvas layer-gap="80" style="width:600px;height:300px"></lr-flow-canvas>
    `)) as LyraFlowCanvas;
    const details: Array<{ positions: Record<string, { x: number; y: number }>; truncated: boolean }> = [];
    el.addEventListener('lr-layout-change', (event) => {
      const detail = (event as CustomEvent).detail;
      details.push(detail);
      el.nodes = el.nodes.map((node) => ({ ...node, position: detail.positions[node.id] }));
    });
    el.nodes = [{ id: 'a' }, { id: 'b' }];
    el.edges = [{ id: 'a-b', source: 'a', target: 'b' }];
    await el.updateComplete;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))));

    expect(details).to.have.lengthOf(1);
    expect(details[0]!.truncated).to.be.false;
    const wrapper = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    const width = wrapper.offsetWidth;
    expect(details[0]!.positions['b']!.x - details[0]!.positions['a']!.x - width).to.be.closeTo(80, 2);
  });

  it('reflows and notifies cards/companions when orientation or layout gaps change', async () => {
    const el = (await fixture(html`
      <lr-flow-canvas
        style="width:600px;height:400px"
        .nodes=${[{ id: 'a' }, { id: 'b' }]}
      >
        <lr-flow-node node-id="a"></lr-flow-node>
      </lr-flow-canvas>
    `)) as LyraFlowCanvas;
    el.edges = [{ id: 'a-b', source: 'a', target: 'b' }];
    await el.updateComplete;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const horizontal = transformCoordinates(
      (el.shadowRoot!.querySelector('[data-node-id="b"]') as HTMLElement).style.transform,
    );
    const snapshots: FlowStructureSnapshot[] = [];
    const unsubscribe = el.registerCompanion((snapshot) => snapshots.push(snapshot));

    el.orientation = 'vertical';
    el.layerGap = 91;
    el.nodeGap = 37;
    await el.updateComplete;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    unsubscribe();
    const vertical = transformCoordinates(
      (el.shadowRoot!.querySelector('[data-node-id="b"]') as HTMLElement).style.transform,
    );
    const card = el.querySelector('lr-flow-node') as HTMLElement & { orientation: string };
    expect(vertical[1]).to.be.greaterThan(horizontal[1]);
    expect(card.orientation).to.equal('vertical');
    expect(defaultCard(el, 'b').getAttribute('orientation')).to.equal('vertical');
    expect(snapshots.at(-1)!.orientation).to.equal('vertical');
    expect(snapshots.at(-1)!.layerGap).to.equal(91);
    expect(snapshots.at(-1)!.nodeGap).to.equal(37);
  });

  it('surfaces bounded layered-layout truncation without hiding ordinary positioned output', async () => {
    const el = (await fixture(html`
      <lr-flow-canvas style="width:700px;height:400px"></lr-flow-canvas>
    `)) as LyraFlowCanvas;
    el.strings = { flowCanvasLayoutLimit: 'LAYOUT-LIMIT-MARKER' };
    (el as unknown as { announcer: { throttleMs: number } }).announcer.throttleMs = 0;
    const nodeCount = 151;
    el.nodes = Array.from({ length: nodeCount }, (_, index) => ({ id: `n-${index}` }));
    el.edges = [
      ...Array.from({ length: nodeCount - 1 }, (_, index) => ({
        id: `chain-${index}`,
        source: `n-${index}`,
        target: `n-${index + 1}`,
      })),
      ...Array.from({ length: nodeCount - 2 }, (_, index) => ({
        id: `span-${index + 2}`,
        source: 'n-0',
        target: `n-${index + 2}`,
      })),
    ];
    let lastDetail: { positions: Record<string, { x: number; y: number }>; truncated: boolean } | undefined;
    el.addEventListener('lr-layout-change', (event) => {
      lastDetail = (event as CustomEvent).detail;
    });
    await el.updateComplete;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

    expect(lastDetail?.truncated).to.be.true;
    expect(Object.keys(lastDetail!.positions)).to.have.lengthOf(nodeCount);
    const notice = el.shadowRoot!.querySelector('[part="layout-limit"]')!;
    expect(notice.textContent!.trim()).to.equal(
      'LAYOUT-LIMIT-MARKER',
    );
    expect(notice.hasAttribute('role')).to.be.false;
    expect(sinkTexts()).to.not.include('LAYOUT-LIMIT-MARKER');
  });
});

describe('layout-limit announcement baseline', function () {
  // These two cases each build TWO full 151-node <lr-flow-node> DOM cycles and drive a
  // disconnect/reconnect across four `settleFlowLayout()` round-trips, so their real cost is
  // several seconds of genuine layout work -- not a hang. Mocha's default 6000ms per-test budget
  // is enough in isolation (the file passes 193/193 on all three engines) but not when this file
  // shares a runner with other pointer-heavy suites: a sibling page stealing foreground suspends
  // this page's animation frames, stretching real work past the default. Every wait below is
  // condition-polled via `waitUntil` on the component's own completion signals, and instrumenting
  // each phase individually showed none of them ever stalls -- the cost is cumulative and real, so
  // the budget is what needs to fit the work. Same rationale as `performance.test.ts`'s heavier
  // benchmarks, which carry their own `this.timeout()` for the same reason.
  this.timeout(30000);
  it('keeps a pre-connect truncated first layout silent while retaining its visible localized notice and later transition', async () => {
    const marker = 'FLOW-LAYOUT-LIMIT-MARKER';
    const graph = truncatedFlow();
    const el = document.createElement('lr-flow-canvas') as LyraFlowCanvas;
    el.strings = { flowCanvasLayoutLimit: marker };
    (el as unknown as { announcer: { throttleMs: number } }).announcer.throttleMs = 0;
    const layoutEvents: boolean[] = [];
    el.addEventListener('lr-layout-change', (event) => {
      layoutEvents.push((event as CustomEvent<{ truncated: boolean }>).detail.truncated);
    });
    el.nodes = graph.nodes;
    el.edges = graph.edges;
    document.body.append(el);
    try {
      await settleFlowLayout(el);
      const initialAnnouncements = sinkTexts().filter((text) => text === marker);
      const notice = el.shadowRoot!.querySelector('[part="layout-limit"]') as HTMLElement | null;

      el.nodes = [{ id: 'small' }];
      el.edges = [];
      await settleFlowLayout(el);
      el.nodes = graph.nodes;
      el.edges = graph.edges;
      await settleFlowLayout(el);

      expect(notice?.textContent?.trim()).to.equal(marker);
      expect(layoutEvents.includes(true)).to.equal(true);
      expect(initialAnnouncements).to.deep.equal([]);
      expect(sinkTexts().filter((text) => text === marker)).to.deep.equal([marker]);
    } finally {
      el.remove();
    }
  });

  it('resets the silent first-layout baseline across reconnect before later truncation transitions announce', async () => {
    const marker = 'FLOW-RECONNECT-LAYOUT-MARKER';
    const graph = truncatedFlow();
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.strings = { flowCanvasLayoutLimit: marker };
    (el as unknown as { announcer: { throttleMs: number } }).announcer.throttleMs = 0;
    el.nodes = [{ id: 'small' }];
    await settleFlowLayout(el);
    el.remove();
    document.body.append(el);
    try {
      el.nodes = graph.nodes;
      el.edges = graph.edges;
      await settleFlowLayout(el);
      const reconnectAnnouncements = sinkTexts().filter((text) => text === marker);

      el.nodes = [{ id: 'small-again' }];
      el.edges = [];
      await settleFlowLayout(el);
      el.nodes = graph.nodes;
      el.edges = graph.edges;
      await settleFlowLayout(el);

      expect(reconnectAnnouncements).to.deep.equal([]);
      expect(sinkTexts().filter((text) => text === marker)).to.deep.equal([marker]);
    } finally {
      el.remove();
    }
  });

  it('does not announce a transient truncation that clears before its queued render commits', async () => {
    const marker = 'FLOW-TRANSIENT-LAYOUT-MARKER';
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.strings = { flowCanvasLayoutLimit: marker };
    (el as unknown as { announcer: { throttleMs: number } }).announcer.throttleMs = 0;
    el.nodes = [{ id: 'baseline' }];
    await settleFlowLayout(el);

    const layout = el as unknown as { setLayoutTruncated(truncated: boolean): void };
    layout.setLayoutTruncated(true);
    layout.setLayoutTruncated(false);
    await el.updateComplete;
    await new Promise<void>((resolve) => window.setTimeout(resolve, 0));

    expect(el.shadowRoot!.querySelector('[part="layout-limit"]') === null).to.equal(true);
    expect(sinkTexts().filter((text) => text === marker)).to.deep.equal([]);
  });
});
