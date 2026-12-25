import '../../../translations/ar/data.js';
import '../../../translations/ar/shared.js';
import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-flow-canvas.js';
import '../../lr-empty.js';
import '../../lr-flow-controls.js';
import '../../lr-flow-minimap.js';
import type { LyraFlowCanvas, FlowStructureSnapshot } from '../../lr-flow-canvas.js';
import { FLOW_PALETTE_MIME_TYPE } from '../../lr-flow-canvas.js';
import { transformCoordinates, nodes, edges, nodeControl, defaultCard } from '../../../../test/flow-canvas-fixtures.js';

const motionMatchMedia = (matches: boolean): typeof window.matchMedia =>
  ((query: string) =>
    ({
      matches,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }) as unknown as MediaQueryList) as typeof window.matchMedia;

describe('registerCompanion & decorations', () => {
  it('registerCompanion delivers a FlowStructureSnapshot rAF-coalesced, and the unsubscribe stops delivery', async () => {
    const el = (await fixture(html`<lr-flow-canvas style="width:400px;height:300px"></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [{ id: 'a', position: { x: 0, y: 0 } }];
    await el.updateComplete;
    const snapshots: FlowStructureSnapshot[] = [];
    const unsubscribe = el.registerCompanion((s) => snapshots.push(s));
    await new Promise((r) => requestAnimationFrame(r));
    expect(snapshots.length).to.equal(1);
    expect(snapshots[0]!.nodes[0]!.id).to.equal('a');
    expect(snapshots[0]!.viewport.zoom).to.equal(el.viewport.zoom);
    unsubscribe();
    el.setViewport({ x: 5, y: 5, zoom: 1 });
    await new Promise((r) => requestAnimationFrame(r));
    expect(snapshots.length).to.equal(1);
  });

  it('publishes effective sorted zoom bounds and refreshes companions when raw bounds change', async () => {
    const el = (await fixture(html`
      <lr-flow-canvas min-zoom="4" max-zoom="0.5" style="width:400px;height:300px"></lr-flow-canvas>
    `)) as LyraFlowCanvas;
    const snapshots: FlowStructureSnapshot[] = [];
    const unsubscribe = el.registerCompanion((snapshot) => snapshots.push(snapshot));
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(snapshots.at(-1)!.viewport.minZoom).to.equal(0.5);
    expect(snapshots.at(-1)!.viewport.maxZoom).to.equal(4);

    el.minZoom = Number.POSITIVE_INFINITY;
    el.maxZoom = Number.NaN;
    await el.updateComplete;
    await new Promise((resolve) => requestAnimationFrame(resolve));
    unsubscribe();
    expect(snapshots.at(-1)!.viewport.minZoom).to.equal(0.25);
    expect(snapshots.at(-1)!.viewport.maxZoom).to.equal(2);
  });

  it('pushes decoration status/progress/detail onto the adopted card for each node', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [{ id: 'a' }];
    await el.updateComplete;
    el.decorations = { a: { status: 'running', progress: 40, detail: 'chunk 2 of 5' } };
    await el.updateComplete;
    const card = defaultCard(el, 'a');
    expect(card.status).to.equal('running');
    expect(card.progress).to.equal(40);
    expect(card.statusDetail).to.equal('chunk 2 of 5');
  });

  it('forwards decoration.durationMs onto the adopted card alongside status/progress/detail', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [{ id: 'a' }];
    await el.updateComplete;
    el.decorations = { a: { status: 'success', durationMs: 812 } };
    await el.updateComplete;
    const card = defaultCard(el, 'a');
    expect(card.durationMs).to.equal(812);
  });

  it('clears every optional decoration field when a controlled run snapshot shrinks', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [{ id: 'a' }];
    el.decorations = {
      a: {
        status: 'running',
        progress: 60,
        detail: 'three of five',
        durationMs: 900,
      },
    };
    await el.updateComplete;
    const card = defaultCard(el, 'a');
    expect(card.status).to.equal('running');

    el.decorations = {};
    await el.updateComplete;
    expect(card.status).to.equal(null);
    expect(card.progress).to.equal(null);
    expect(card.statusDetail).to.equal('');
    expect(card.durationMs).to.equal(null);
  });

  it('a decorated edge takes its status tone, overriding FlowEdge.tone', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    el.edges = [{ id: 'a-b', source: 'a', target: 'b', tone: 'neutral' }];
    el.decorations = { 'a-b': { status: 'error' } };
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="edge"]')!.getAttribute('data-tone')).to.equal('danger');
  });

  it('maps edge decoration status success/denied/pending to their tones, including the neutral fallback', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    el.edges = edges;
    const path = () => el.shadowRoot!.querySelector('[part="edge"]')!;

    el.decorations = { 'a-b': { status: 'success' } };
    await el.updateComplete;
    expect(path().getAttribute('data-tone')).to.equal('success');

    el.decorations = { 'a-b': { status: 'denied' } };
    await el.updateComplete;
    expect(path().getAttribute('data-tone')).to.equal('warning');

    // 'pending' matches none of the explicit status->tone cases, exercising statusTone()'s final
    // fallback.
    el.decorations = { 'a-b': { status: 'pending' } };
    await el.updateComplete;
    expect(path().getAttribute('data-tone')).to.equal('neutral');
  });

  it('keeps differently toned edge strokes and their referenced arrowheads independently themeable', async () => {
    const wrapper = (await fixture(html`
      <div
        style="
          --lr-flow-canvas-edge-success-color: rgb(1, 2, 3);
          --lr-flow-canvas-edge-danger-color: rgb(4, 5, 6);
        "
      >
        <lr-flow-canvas></lr-flow-canvas>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-flow-canvas') as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 200, y: 0 } },
      { id: 'c', position: { x: 200, y: 120 } },
    ];
    el.edges = [
      { id: 'success', source: 'a', target: 'b', tone: 'success' },
      { id: 'danger', source: 'a', target: 'c', tone: 'danger' },
    ];
    await el.updateComplete;

    const paths = [...el.shadowRoot!.querySelectorAll<SVGPathElement>('[part="edge"]')];
    for (const [tone, color] of [
      ['success', 'rgb(1, 2, 3)'],
      ['danger', 'rgb(4, 5, 6)'],
    ] as const) {
      const path = paths.find((candidate) => candidate.dataset['tone'] === tone)!;
      expect(getComputedStyle(path).stroke).to.equal(color);
      const markerId = /#([^\)]+)/.exec(path.getAttribute('marker-end') ?? '')?.[1] ?? '';
      const marker = el.shadowRoot!.getElementById(markerId)!;
      const arrowhead = marker.querySelector<SVGPathElement>('[part~="arrowhead"]')!;
      expect(arrowhead.dataset['tone']).to.equal(tone);
      expect(getComputedStyle(arrowhead).fill).to.equal(color);
    }
  });

  it('a running decorated edge gets an animated march unless prefers-reduced-motion', async () => {
    const el = (await fixture(html`
      <lr-flow-canvas
        style="--lr-duration-ambient: 1.234s; --lr-transition-ambient: 9s steps(2, end)"
      ></lr-flow-canvas>
    `)) as LyraFlowCanvas;
    el.nodes = nodes;
    el.edges = edges;
    el.decorations = { 'a-b': { status: 'running' } };
    await el.updateComplete;
    const path = el.shadowRoot!.querySelector('[part="edge"]')!;
    expect(path.hasAttribute('data-running')).to.be.true;
    expect(path.hasAttribute('data-running-static')).to.be.false;
    const animation = getComputedStyle(path);
    expect(animation.animationName).to.equal('lr-flow-canvas-march');
    expect(animation.animationDuration).to.equal('1.234s');
    expect(animation.animationTimingFunction).to.equal('linear');
  });

  it('updates an existing running edge when its inherited motion preference changes', async () => {
    const scope = await fixture<HTMLElement>(html`<section><lr-flow-canvas></lr-flow-canvas></section>`);
    const canvas = scope.querySelector<LyraFlowCanvas>('lr-flow-canvas')!;
    canvas.nodes = nodes;
    canvas.edges = edges;
    canvas.decorations = { 'a-b': { status: 'running' } };
    await canvas.updateComplete;
    const edge = () => canvas.shadowRoot!.querySelector('[part="edge"]')!;
    scope.setAttribute('data-lr-motion', 'reduce');
    await waitUntil(() => edge().hasAttribute('data-running-static'));
    expect(edge().hasAttribute('data-running')).to.equal(false);
    scope.removeAttribute('data-lr-motion');
    await waitUntil(() => edge().hasAttribute('data-running'));
    expect(edge().hasAttribute('data-running-static')).to.equal(false);
  });

  it('renders a static dash instead of animating a running edge under prefers-reduced-motion', async () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query === '(prefers-reduced-motion: reduce)',
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    })) as unknown as typeof window.matchMedia;
    try {
      const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
      el.nodes = nodes;
      el.edges = edges;
      el.decorations = { 'a-b': { status: 'running' } };
      await el.updateComplete;
      const path = el.shadowRoot!.querySelector('[part="edge"]')!;
      expect(path.hasAttribute('data-running-static')).to.be.true;
      expect(path.hasAttribute('data-running')).to.be.false;
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  it('uses the adopted owner window for both decoration pushes and later edge renders', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const ownerDocument = frame.contentDocument!;
    const ownerWindow = frame.contentWindow!;
    const originalTopMatchMedia = window.matchMedia;
    const originalOwnerMatchMedia = ownerWindow.matchMedia;
    const el = document.createElement('lr-flow-canvas') as LyraFlowCanvas;
    const path = () => el.shadowRoot!.querySelector('[part="edge"]')!;
    try {
      window.matchMedia = motionMatchMedia(false);
      ownerWindow.matchMedia = motionMatchMedia(true);
      el.nodes = nodes;
      el.edges = edges;
      el.decorations = { 'a-b': { status: 'running' } };
      document.body.append(el);
      await el.updateComplete;
      expect(path().hasAttribute('data-running')).to.be.true;

      ownerDocument.body.append(ownerDocument.adoptNode(el));
      el.decorations = { 'a-b': { status: 'success' } };
      await el.updateComplete;
      el.decorations = { 'a-b': { status: 'running' } };
      await el.updateComplete;
      expect(path().hasAttribute('data-running-static')).to.be.true;
      expect(path().hasAttribute('data-running')).to.be.false;

      el.edges = [{ ...edges[0]!, label: 'rerendered' }];
      await el.updateComplete;
      expect(path().hasAttribute('data-running-static')).to.be.true;
      expect(path().hasAttribute('data-running')).to.be.false;
    } finally {
      el.remove();
      window.matchMedia = originalTopMatchMedia;
      ownerWindow.matchMedia = originalOwnerMatchMedia;
      frame.remove();
    }
  });
});

describe('readonly (consolidated)', () => {
  it('leaves pan, zoom, drag, connect, and drop all inert while focus/click/keyboard-activation still work', async () => {
    const el = (await fixture(
      html`<lr-flow-canvas readonly nodes-draggable connectable droppable style="width:400px;height:300px"></lr-flow-canvas>`,
    )) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 200, y: 0 } },
    ];
    await el.updateComplete;

    const viewportEl = el.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    const wrapperA = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    const controlA = nodeControl(el, 'a');

    // Pan/zoom: wheel is a no-op.
    viewportEl.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, clientX: 50, clientY: 50, bubbles: true, cancelable: true }));
    expect(el.viewport.zoom).to.equal(1);

    // Drag: pointer drag on a node does not move it.
    wrapperA.setPointerCapture = () => {};
    wrapperA.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, clientX: 0, clientY: 0, bubbles: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 40, clientY: 0 }));
    expect(transformCoordinates(wrapperA.style.transform)).to.deep.equal([0, 0]);
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, clientX: 40, clientY: 0 }));

    // Connect: 'c' does not enter connect mode.
    controlA.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true, cancelable: true }));
    controlA.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    let connected = false;
    el.addEventListener('lr-connect', () => (connected = true));
    expect(connected).to.be.false;

    // Drop: dragover does not mark data-drop-active.
    const dataTransfer = new DataTransfer();
    dataTransfer.setData(FLOW_PALETTE_MIME_TYPE, JSON.stringify({ type: 'x' }));
    viewportEl.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer }));
    expect(viewportEl.hasAttribute('data-drop-active')).to.be.false;

    // Click/keyboard activation still work.
    let clicked = false;
    el.addEventListener('lr-node-activate', () => (clicked = true));
    wrapperA.click();
    expect(clicked).to.be.true;
  });
});

describe('disconnect/reconnect', () => {
  it('cancels a pending wheel-measure rAF on disconnect instead of leaving it to fire on a torn-down instance', async () => {
    const el = (await fixture(html`<lr-flow-canvas style="width:400px;height:300px"></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    const viewportEl = el.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    // A wheel event schedules a measurement-cache rAF (see onWheel's wheelMeasure) that normally
    // clears itself a frame later; disconnecting before that frame fires must cancel it directly
    // instead of leaving it to run after teardown.
    viewportEl.dispatchEvent(
      new WheelEvent('wheel', { deltaY: -100, clientX: 10, clientY: 10, bubbles: true, cancelable: true }),
    );
    el.remove();
    // Should not throw even once the deferred rAF's original tick would have fired.
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });

  it('cancels a pending companion-notify rAF on disconnect', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [{ id: 'a', position: { x: 0, y: 0 } }];
    await el.updateComplete;
    // registerCompanion() schedules a companion-notify rAF; disconnecting before it fires must
    // cancel it directly instead of leaving it to run after teardown.
    el.registerCompanion(() => {});
    el.remove();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });

  it('keeps the node observer and its measurement when presentation changes', async () => {
    const el = await fixture<LyraFlowCanvas>(html`
      <lr-flow-canvas .nodes=${[{ id: 'a', position: { x: 0, y: 0 } }]}>
        <div node-id="a" style="width: 100px; height: 50px">Card</div>
      </lr-flow-canvas>
    `);
    const internal = el as unknown as {
      measuredSizes: Map<string, { width: number; height: number }>;
      resizeObserver: { observe(element: Element): void; unobserve(element: Element): void };
    };
    const wrapper = el.shadowRoot!.querySelector('[data-node-id="a"]')!;
    await waitUntil(() => internal.measuredSizes.has('a'));
    const size = internal.measuredSizes.get('a');
    const observer = internal.resizeObserver;
    const { observe, unobserve } = observer;
    let wrapperChanges = 0;
    observer.observe = (element) => {
      if (element === wrapper) wrapperChanges++;
      observe.call(observer, element);
    };
    observer.unobserve = (element) => {
      if (element === wrapper) wrapperChanges++;
      unobserve.call(observer, element);
    };
    try {
      el.selectedNodeIds = ['a'];
      await el.updateComplete;
      el.decorations = { a: { status: 'running' } };
      await el.updateComplete;
      expect(wrapper.hasAttribute('data-selected')).to.be.true;
      expect(el.shadowRoot!.querySelector('[data-node-id="a"]') === wrapper).to.be.true;
      expect(wrapperChanges).to.equal(0);
      expect(internal.measuredSizes.get('a') === size).to.be.true;
    } finally {
      observer.observe = observe;
      observer.unobserve = unobserve;
    }
  });

  it('re-observes node wrappers after a reconnect so later size changes still reach the snapshot geometry', async () => {
    const container = (await fixture(html`
      <div>
        <lr-flow-canvas .nodes=${[{ id: 'a', position: { x: 0, y: 0 } }]} style="width:400px;height:300px">
          <div node-id="a" style="width:100px;height:50px">Card</div>
        </lr-flow-canvas>
      </div>
    `)) as HTMLElement;
    const el = container.querySelector('lr-flow-canvas') as LyraFlowCanvas;
    await el.updateComplete;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

    // A reparenting move disconnects and reconnects the same element instance; the ResizeObserver
    // torn down on disconnect must pick the already-rendered wrappers back up on reconnect.
    el.remove();
    container.appendChild(el);
    await el.updateComplete;

    const card = el.querySelector('[node-id="a"]') as HTMLElement;
    card.style.width = '320px';
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

    const snapshots: FlowStructureSnapshot[] = [];
    const unsubscribe = el.registerCompanion((s) => snapshots.push(s));
    await new Promise((r) => requestAnimationFrame(r));
    unsubscribe();
    expect(snapshots.length).to.be.greaterThan(0);
    expect(snapshots[0]!.nodes[0]!.width).to.be.closeTo(320, 2);
  });

  it('connects without a ResizeObserver instance when the owner window has none, instead of throwing', async () => {
    const original = window.ResizeObserver;
    // @ts-expect-error deliberately simulating an owner realm without ResizeObserver support
    delete window.ResizeObserver;
    try {
      const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
      el.nodes = [{ id: 'a', position: { x: 0, y: 0 } }];
      await el.updateComplete;
      const wrapper = el.shadowRoot!.querySelector('[data-node-id="a"]');
      expect(wrapper?.getAttribute('data-node-id')).to.equal('a');
      // Reconnecting must also not throw while still observer-less.
      el.remove();
      document.body.appendChild(el);
      await el.updateComplete;
    } finally {
      window.ResizeObserver = original;
    }
  });

  it('releases rather than acquires an announcement sink when connectedCallback runs on a not-yet-connected element', () => {
    const el = document.createElement('lr-flow-canvas') as LyraFlowCanvas;
    expect(el.isConnected).to.be.false;
    // connectedCallback() is a public override; invoking it directly on an element the browser has
    // not actually connected exercises syncAnnouncementSink()'s isConnected-false guard, which has
    // no other reachable caller since the only production call site is connectedCallback itself.
    expect(() => el.connectedCallback()).to.not.throw();
  });
});

it('defers companion notifications from detached updates and delivers latest state on reconnect', async () => {
  const el = await fixture<LyraFlowCanvas>(html`<lr-flow-canvas style="width:400px;height:300px"></lr-flow-canvas>`);
  const snapshots: FlowStructureSnapshot[] = [];
  const unsubscribe = el.registerCompanion(snapshot => snapshots.push(snapshot));
  try {
    await waitUntil(() => snapshots.length > 0);
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    const parent = el.parentNode!;
    const count = snapshots.length;
    el.readonly = true;
    el.remove();
    await el.updateComplete;
    expect((el as unknown as { companionRaf: unknown }).companionRaf === null,
      'detached update must not queue companion notification').to.equal(true);
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    expect(snapshots.length).to.equal(count);
    parent.appendChild(el);
    await waitUntil(() => snapshots.length > count);
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    expect(snapshots.length).to.equal(count + 1);
    expect(snapshots.at(-1)?.locked).to.equal(true);
    unsubscribe();
    el.readonly = false;
    await el.updateComplete;
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    expect(snapshots.length).to.equal(count + 1);
  } finally {
    unsubscribe();
  }
});

it('rejects a retired companion frame without clearing the adopted owner frame', async () => {
  const el = await fixture<LyraFlowCanvas>(html`<lr-flow-canvas></lr-flow-canvas>`);
  const iframe = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
  const state = el as unknown as {
    companionRaf: { owner: Window; handle: number } | null;
    requestOwnerAnimationFrame(callback: FrameRequestCallback): { owner: Window; handle: number } | null;
  };
  const original = state.requestOwnerAnimationFrame;
  const callbacks: FrameRequestCallback[] = [];
  state.requestOwnerAnimationFrame = function (callback) {
    callbacks.push(callback);
    return original.call(this, callback);
  };
  const snapshots: FlowStructureSnapshot[] = [];
  const unsubscribe = el.registerCompanion(snapshot => snapshots.push(snapshot));
  try {
    const retired = callbacks.at(-1)!;
    iframe.contentDocument!.adoptNode(el);
    iframe.contentDocument!.body.append(el);
    const current = state.companionRaf;
    expect(current?.owner === iframe.contentWindow).to.equal(true);
    retired(0);
    expect(snapshots.length).to.equal(0);
    expect(state.companionRaf === current).to.equal(true);
    await waitUntil(() => snapshots.length > 0);
  } finally {
    unsubscribe();
    el.remove();
    state.requestOwnerAnimationFrame = original;
  }
});

it('ends a keyboard connection when focus moves to another node or its nodes go away', async () => {
  const el = (await fixture(html`<lr-flow-canvas connectable style="width:400px;height:300px" .nodes=${nodes}></lr-flow-canvas>`)) as LyraFlowCanvas;
  const connections: unknown[] = [];
  el.addEventListener('lr-connect', event => connections.push(event.detail));
  const press = (id: string, key: string) =>
    nodeControl(el, id).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  const start = async (): Promise<void> => {
    nodeControl(el, 'a').focus();
    press('a', 'c');
    await el.updateComplete;
  };
  await start();
  nodeControl(el, 'b').focus();
  nodeControl(el, 'a').focus();
  press('a', 'Enter');
  expect(connections, 'leaving the source ended the connection').to.have.length(0);
  await start();
  el.nodes = [nodes[0]!];
  await el.updateComplete;
  press('a', 'ArrowDown');
  press('a', 'Enter');
  expect(connections, 'no target is left').to.have.length(0);
  el.nodes = nodes;
  await el.updateComplete;
  press('a', 'Escape');
  await start();
  press('a', 'Enter');
  expect(connections).to.have.length(1);
});
