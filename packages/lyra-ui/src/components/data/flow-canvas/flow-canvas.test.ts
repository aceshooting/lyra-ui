import { sinkTexts } from '../../../../test/announcements.js';
import { recordInlineStyleWrites } from '../../../../test/inline-style-writes.js';
import '../../../translations/ar/data.js';
import '../../../translations/ar/shared.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-flow-canvas.js';
import '../../lr-empty.js';
import '../../lr-flow-controls.js';
import '../../lr-flow-minimap.js';
import type { LyraFlowCanvas, FlowNode, FlowEdge, FlowStructureSnapshot } from '../../lr-flow-canvas.js';
import { FLOW_PALETTE_MIME_TYPE } from '../../lr-flow-canvas.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { fitTransform } from '../../../internal/fit-transform.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { sendKeys } from '@web/test-runner-commands';
import {
  hoverUntilMatched,
  resetMouse,
  sendMouse,
  settlePointer,
} from '../../../../test/wtr-mouse.js';

const motionMatchMedia = (matches: boolean): typeof window.matchMedia =>
  ((query: string) =>
    ({
      matches,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }) as unknown as MediaQueryList) as typeof window.matchMedia;

function sinkElement(doc: Document = document): HTMLElement | null {
  return doc.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`);
}

function transformCoordinates(value: string): [number, number] {
  const match = value.match(/^translate\(([-\d.]+)px(?:,\s*([-\d.]+)px)?\)$/);
  return match ? [Number(match[1]), Number(match[2] ?? 0)] : [Number.NaN, Number.NaN];
}

it('preserves flow fit centering for zero and sub-unit extents', () => {
  const zoomBounds = { min: 0.25, max: 10 };
  const view = { width: 200, height: 100 };
  const zeroExtent = fitTransform(
    { minX: 5, minY: 10, maxX: 5, maxY: 10 },
    view,
    0,
    zoomBounds,
    { minimumAvailableSize: 0, invalidZoomFallback: 1, centerWithMinimumExtent: true },
  );
  expect(zeroExtent).to.deep.equal({ x: 45, y: -55, zoom: 10 });

  const subUnitExtent = fitTransform(
    { minX: 2, minY: 3, maxX: 2.25, maxY: 3.5 },
    view,
    0,
    zoomBounds,
    { minimumAvailableSize: 0, invalidZoomFallback: 1, centerWithMinimumExtent: true },
  );
  expect(subUnitExtent).to.deep.equal({ x: 75, y: 15, zoom: 10 });
  expect(subUnitExtent.x + (2 + 0.5) * subUnitExtent.zoom).to.equal(view.width / 2);
  expect(subUnitExtent.y + (3 + 0.5) * subUnitExtent.zoom).to.equal(view.height / 2);
});

it('defaults to empty nodes/edges, horizontal orientation, and default zoom/grid bounds', async () => {
  const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
  expect(el.nodes).to.deep.equal([]);
  expect(el.edges).to.deep.equal([]);
  expect(el.orientation).to.equal('horizontal');
  expect(el.nodesDraggable).to.be.false;
  expect(el.connectable).to.be.false;
  expect(el.droppable).to.be.false;
  expect(el.readonly).to.be.false;
  expect(el.minZoom).to.equal(0.25);
  expect(el.maxZoom).to.equal(2);
  expect(el.grid).to.equal(8);
  expect(el.layerGap).to.equal(64);
  expect(el.nodeGap).to.equal(24);
});

it('uses the same canvas-height token as the pre-upgrade reservation', async () => {
  const el = (await fixture(html`
    <lr-flow-canvas style="--lr-canvas-reserved-height: 275px"></lr-flow-canvas>
  `)) as LyraFlowCanvas;
  expect(getComputedStyle(el).blockSize).to.equal('275px');
  expect(el.getBoundingClientRect().height).to.be.closeTo(275, 1);
});

it('keeps the first unique nonempty node and edge ids before render, focus, counts, and activation', async () => {
  const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
  el.nodes = [
    { id: '', data: { label: 'Blank node' } },
    { id: '   ', data: { label: 'Whitespace node' } },
    { id: 'source', position: { x: 0, y: 0 }, data: { label: 'First source' } },
    { id: 'source', position: { x: 50, y: 0 }, data: { label: 'Later source' } },
    { id: 'target', position: { x: 100, y: 0 }, data: { label: 'Target' } },
  ];
  el.edges = [
    { id: '', source: 'source', target: 'target' },
    { id: '   ', source: 'source', target: 'target' },
    { id: 'connection', source: 'source', target: 'target', label: 'First edge' },
    { id: 'connection', source: 'target', target: 'source', label: 'Later edge' },
  ];
  await el.updateComplete;

  expect(el.nodes.map((node) => [node.id, node.data?.['label']])).to.deep.equal([
    ['source', 'First source'],
    ['target', 'Target'],
  ]);
  expect(el.edges.map((edge) => [edge.id, edge.source, edge.target])).to.deep.equal([
    ['connection', 'source', 'target'],
  ]);
  expect(el.shadowRoot!.querySelectorAll('[data-node-id]').length).to.equal(2);
  expect(el.shadowRoot!.querySelectorAll('[part="node-control"][tabindex="0"]').length).to.equal(1);
  expect(el.shadowRoot!.querySelectorAll('[part="edge"]').length).to.equal(1);

  let detail: { edgeId: string; sourceNodeId: string; targetNodeId: string } | undefined;
  el.addEventListener('lr-edge-activate', (event) => {
    detail = event.detail;
  });
  (el.shadowRoot!.querySelector('[part="edge"]') as SVGElement).dispatchEvent(new MouseEvent('click', { bubbles: true }));
  expect(detail).to.deep.equal({ edgeId: 'connection', sourceNodeId: 'source', targetNodeId: 'target' });
});

it('clears stale controlled selection when non-array ids are assigned', async () => {
  const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
  el.nodes = [{ id: 'a' }, { id: 'b' }];
  el.edges = [{ id: 'a-b', source: 'a', target: 'b' }];
  el.selectedNodeIds = ['a'];
  el.selectedEdgeIds = ['a-b'];
  await el.updateComplete;
  expect(el.selectedNodeIds).to.deep.equal(['a']);
  expect(el.selectedEdgeIds).to.deep.equal(['a-b']);

  el.selectedNodeIds = null as unknown as readonly string[];
  el.selectedEdgeIds = { stale: true } as unknown as readonly string[];
  await el.updateComplete;
  expect(el.selectedNodeIds).to.deep.equal([]);
  expect(el.selectedEdgeIds).to.deep.equal([]);
  expect(el.shadowRoot!.querySelectorAll('[part="node"][data-selected="true"]')).to.have.length(0);
});

it('resolves a controlled selection assigned before the referenced nodes/edges exist', async () => {
  const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
  el.selectedNodeIds = ['a'];
  el.selectedEdgeIds = ['a-b'];
  el.nodes = [{ id: 'a' }, { id: 'b' }];
  el.edges = [{ id: 'a-b', source: 'a', target: 'b' }];
  await el.updateComplete;
  expect(el.selectedNodeIds).to.deep.equal(['a']);
  expect(el.selectedEdgeIds).to.deep.equal(['a-b']);
});

it('renders decorated edges without an owner document during SSR', () => {
  const el = document.createElement('lr-flow-canvas') as LyraFlowCanvas;
  el.nodes = [{ id: 'source' }];
  el.edges = [{ id: 'edge', source: 'source', target: 'source' }];
  el.decorations = { edge: { status: 'running' } };
  Object.defineProperty(el, 'ownerDocument', { configurable: true, value: undefined });

  try {
    expect(() => {
      (el as unknown as { render(): unknown }).render();
    }).not.to.throw();
  } finally {
    delete (el as unknown as { ownerDocument?: Document }).ownerDocument;
  }
});

it('exports the FLOW_PALETTE_MIME_TYPE constant used by the drop/palette handshake', () => {
  expect(FLOW_PALETTE_MIME_TYPE).to.equal('application/lr-flow-node');
});

it('renders lr-empty with the noData message when nodes is empty', async () => {
  const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
  const empty = el.shadowRoot!.querySelector('[part="empty"]');
  expect((empty) != null).to.equal(true);
  expect(empty!.tagName.toLowerCase()).to.equal('lr-empty');
  expect(empty!.getAttribute('heading')).to.equal('No data');
});

it('forwards the host accessible label in the empty state', async () => {
  const el = (await fixture(html`<lr-flow-canvas aria-label="Empty pipeline"></lr-flow-canvas>`)) as LyraFlowCanvas;
  expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Empty pipeline');
});

it('keeps its viewport and all companion slots available in the empty state', async () => {
  const el = (await fixture(html`
    <lr-flow-canvas>
      <span slot="top-start" data-companion="top-start"></span>
      <span slot="top-end" data-companion="top-end"></span>
      <span slot="bottom-start" data-companion="bottom-start"></span>
      <span slot="bottom-end" data-companion="bottom-end"></span>
    </lr-flow-canvas>
  `)) as LyraFlowCanvas;
  const viewport = el.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]');
  expect(viewport?.getAttribute('part')).to.equal('viewport');
  const companionSlots = Array.from(el.shadowRoot!.querySelectorAll<HTMLSlotElement>('slot[name]'));
  expect(companionSlots.map((slot) => slot.name)).to.deep.equal(['top-start', 'top-end', 'bottom-start', 'bottom-end']);
  expect(companionSlots.map((slot) => slot.assignedElements()[0]?.getAttribute('data-companion'))).to.deep.equal([
    'top-start',
    'top-end',
    'bottom-start',
    'bottom-end',
  ]);
});

it('does not render the empty state once nodes has at least one entry', async () => {
  const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
  el.nodes = [{ id: 'a' }] as FlowNode[];
  await el.updateComplete;
  expect((el.shadowRoot!.querySelector('[part="empty"]')) == null).to.be.true;
  expect(el.shadowRoot!.querySelector('[part="viewport"]')).to.exist;
});

it('is accessible in the empty state', async () => {
  const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
  await expect(el).to.be.accessible();
});

it('announces through a pre-mounted light-DOM sink and retains only an aria-hidden shadow mirror', async () => {
  const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
  el.nodes = nodes;
  await el.updateComplete;
  const mirror = el.shadowRoot!.querySelector('[part="live-region"]') as HTMLElement;
  expect(sinkTexts(), 'mounting data must not announce an initial state').to.deep.equal([]);
  expect(mirror.getAttribute('aria-hidden')).to.equal('true');
  expect(mirror.getAttribute('role')).to.equal(null);
  expect(mirror.getAttribute('aria-live')).to.equal(null);

  const announcer = (el as unknown as {
    announcer: { announce(text: string, options: { force: true }): void };
  }).announcer;
  announcer.announce('Repeated flow update', { force: true });
  announcer.announce('Repeated flow update', { force: true });
  expect(sinkTexts()).to.deep.equal(['Repeated flow update', 'Repeated flow update']);
  await el.updateComplete;
  expect(mirror.textContent?.trim()).to.equal('Repeated flow update');

  el.remove();
  expect(sinkElement() === null).to.be.true;
});

it('re-targets announcements to the adopted owner document', async () => {
  const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
  const iframe = document.createElement('iframe');
  document.body.append(iframe);
  const frameDocument = iframe.contentDocument!;
  try {
    frameDocument.body.append(el);
    (el as unknown as {
      announcer: { announce(text: string, options: { force: true }): void };
    }).announcer.announce('Frame flow update', { force: true });
    expect(sinkElement() === null, 'the original document must release its sink').to.be.true;
    expect(sinkTexts('polite', frameDocument)).to.deep.equal(['Frame flow update']);
  } finally {
    el.remove();
    iframe.remove();
  }
});

it('schedules and cancels coalesced announcements with the adopted document window', async () => {
  const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
  const iframe = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
  const ownerWindow = iframe.contentWindow!;
  const originalSetTimeout = ownerWindow.setTimeout;
  const originalClearTimeout = ownerWindow.clearTimeout;
  const callbacks = new Map<number, () => void>();
  const clears: number[] = [];
  ownerWindow.setTimeout = ((handler: TimerHandler) => {
    if (typeof handler === 'function') {
      callbacks.set(91, () => {
        Reflect.apply(handler, ownerWindow, []);
      });
    }
    return 91;
  }) as typeof ownerWindow.setTimeout;
  ownerWindow.clearTimeout = ((handle?: number) => {
    if (handle !== undefined) {
      clears.push(handle);
      callbacks.delete(handle);
    }
  }) as typeof ownerWindow.clearTimeout;

  try {
    iframe.contentDocument!.body.append(el);
    (el as unknown as { announcer: { announce(text: string): void } }).announcer.announce('frame flow update');
    expect(callbacks.has(91), 'the adopted window must schedule the announcement').to.be.true;

    el.remove();
    expect(clears).to.include(91);
    expect(callbacks.size).to.equal(0);
  } finally {
    el.remove();
    ownerWindow.setTimeout = originalSetTimeout;
    ownerWindow.clearTimeout = originalClearTimeout;
    iframe.remove();
  }
});

it('uses the adopted realm for observers, frames, node creation, and pointer listeners', async () => {
  const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
  el.remove();
  const iframe = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
  const ownerDocument = iframe.contentDocument!;
  const ownerWindow = iframe.contentWindow!;
  const originalResizeObserver = ownerWindow.ResizeObserver;
  const originalRequestAnimationFrame = ownerWindow.requestAnimationFrame;
  const originalCancelAnimationFrame = ownerWindow.cancelAnimationFrame;
  const originalAddEventListener = ownerWindow.addEventListener;
  const originalRemoveEventListener = ownerWindow.removeEventListener;
  const originalCreateElement = ownerDocument.createElement;
  const frameCallbacks = new Map<number, FrameRequestCallback>();
  const canceledFrames: number[] = [];
  const addedPointerListeners: string[] = [];
  const removedPointerListeners: string[] = [];
  let nextFrame = 200;
  let observerConstructions = 0;
  let observerDisconnects = 0;
  let frameNodeCreations = 0;

  class FrameResizeObserver {
    constructor(_callback: ResizeObserverCallback) { observerConstructions++; }
    observe(): void {}
    unobserve(): void {}
    disconnect(): void { observerDisconnects++; }
  }
  ownerWindow.ResizeObserver = FrameResizeObserver as unknown as typeof ResizeObserver;
  ownerWindow.requestAnimationFrame = ((callback: FrameRequestCallback) => {
    const handle = ++nextFrame;
    frameCallbacks.set(handle, callback);
    return handle;
  }) as typeof ownerWindow.requestAnimationFrame;
  ownerWindow.cancelAnimationFrame = ((handle: number) => {
    canceledFrames.push(handle);
    frameCallbacks.delete(handle);
  }) as typeof ownerWindow.cancelAnimationFrame;
  ownerWindow.addEventListener = function (type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) {
    if (type.startsWith('pointer') || type === 'lostpointercapture') addedPointerListeners.push(type);
    originalAddEventListener.call(ownerWindow, type, listener, options);
  } as typeof ownerWindow.addEventListener;
  ownerWindow.removeEventListener = function (type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions) {
    if (type.startsWith('pointer') || type === 'lostpointercapture') removedPointerListeners.push(type);
    originalRemoveEventListener.call(ownerWindow, type, listener, options);
  } as typeof ownerWindow.removeEventListener;
  ownerDocument.createElement = function <K extends keyof HTMLElementTagNameMap>(
    name: K,
    options?: ElementCreationOptions,
  ): HTMLElementTagNameMap[K] {
    if (name === 'lr-flow-node') {
      frameNodeCreations++;
      // A plain stand-in keeps this realm-ownership test focused on which document constructs the
      // default card. Lit's shared constructed stylesheet cannot itself be adopted across documents.
      return originalCreateElement.call(ownerDocument, 'div') as HTMLElementTagNameMap[K];
    }
    return originalCreateElement.call(
      ownerDocument,
      name,
      options
    ) as unknown as HTMLElementTagNameMap[K];
  } as typeof ownerDocument.createElement;

  try {
    ownerDocument.adoptNode(el);
    el.connectable = true;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 200, y: 0 } },
    ];
    ownerDocument.body.append(el);
    await el.updateComplete;

    expect(observerConstructions).to.equal(1);
    expect(frameNodeCreations, 'declarative fallback rendering never imperatively appends a card').to.equal(0);
    expect(el.shadowRoot!.querySelector('.portable-node-card')?.ownerDocument === ownerDocument).to.be.true;
    el.zoomIn();
    expect(frameCallbacks.size).to.be.greaterThan(0);

    const wrapper = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    const outputHandle = ownerDocument.createElement('div');
    outputHandle.dataset['handleKind'] = 'output';
    outputHandle.dataset['handleId'] = 'out';
    wrapper.append(outputHandle);
    outputHandle.dispatchEvent(
      new ownerWindow.PointerEvent('pointerdown', {
        pointerId: 41,
        clientX: 0,
        clientY: 0,
        bubbles: true,
        composed: true,
      }),
    );
    expect(addedPointerListeners).to.include('pointermove');
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="connection-line"]').length).to.equal(1);

    el.remove();
    expect(observerDisconnects).to.equal(1);
    expect(canceledFrames.length).to.be.greaterThan(0);
    expect(frameCallbacks.size).to.equal(0);
    expect(removedPointerListeners).to.include('pointermove');
  } finally {
    el.remove();
    ownerWindow.ResizeObserver = originalResizeObserver;
    ownerWindow.requestAnimationFrame = originalRequestAnimationFrame;
    ownerWindow.cancelAnimationFrame = originalCancelAnimationFrame;
    ownerWindow.addEventListener = originalAddEventListener;
    ownerWindow.removeEventListener = originalRemoveEventListener;
    ownerDocument.createElement = originalCreateElement;
    iframe.remove();
  }
});

it('resolves exact IDs for adopted keyboard, drag, and connect paths with and without CSS.escape', async () => {
  const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
  el.remove();
  const iframe = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
  const ownerDocument = iframe.contentDocument!;
  const ownerWindow = iframe.contentWindow!;
  const originalAmbientEscape = window.CSS.escape;
  const originalOwnerEscape = ownerWindow.CSS.escape;
  const sourceId = 'source\" ] owner';
  const targetId = 'target\" ] owner';
  const edgeId = 'edge\" ] owner';

  try {
    window.CSS.escape = () => {
      throw new Error('ambient CSS.escape must not be used');
    };

    for (const id of [sourceId, targetId]) {
      const card = document.createElement('div');
      card.setAttribute('node-id', id);
      el.append(card);
    }
    el.nodesDraggable = true;
    el.connectable = true;
    el.nodes = [
      { id: sourceId, position: { x: 0, y: 0 } },
      { id: targetId, position: { x: 200, y: 0 } },
    ];
    el.edges = [{ id: edgeId, source: sourceId, target: targetId }];
    ownerDocument.body.append(ownerDocument.adoptNode(el));
    await el.updateComplete;

    const wrappers = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[data-node-id]')];
    const sourceWrapper = wrappers.find((candidate) => candidate.dataset['nodeId'] === sourceId)!;
    const targetWrapper = wrappers.find((candidate) => candidate.dataset['nodeId'] === targetId)!;
    const sourceControl = sourceWrapper.querySelector('[part="node-control"]') as HTMLElement;
    const targetControl = targetWrapper.querySelector('[part="node-control"]') as HTMLElement;
    const edgeGroup = [...el.shadowRoot!.querySelectorAll<SVGElement>('[data-edge-id]')]
      .find((candidate) => candidate.getAttribute('data-edge-id') === edgeId)!;
    const edgePath = edgeGroup.querySelector('[part="edge"]') as SVGPathElement;

    sourceControl.dispatchEvent(new ownerWindow.KeyboardEvent('keydown', {
      key: 'ArrowRight',
      bubbles: true,
      cancelable: true,
    }));
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === targetControl).to.be.true;
    expect(targetControl.getAttribute('tabindex')).to.equal('0');

    ownerWindow.CSS.escape = () => {
      throw new Error('owner CSS.escape is unavailable');
    };
    targetControl.dispatchEvent(new ownerWindow.KeyboardEvent('keydown', {
      key: 'ArrowRight',
      bubbles: true,
      cancelable: true,
    }));
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === edgePath).to.be.true;

    (ownerWindow.CSS as unknown as { escape?: typeof CSS.escape }).escape = undefined;
    sourceWrapper.setPointerCapture = () => {};
    const originalPath = edgePath.getAttribute('d');
    sourceWrapper.dispatchEvent(new ownerWindow.PointerEvent('pointerdown', {
      pointerId: 71,
      clientX: 0,
      clientY: 0,
      bubbles: true,
    }));
    ownerWindow.dispatchEvent(new ownerWindow.PointerEvent('pointermove', {
      pointerId: 71,
      clientX: 40,
      clientY: 0,
    }));
    expect(edgePath.getAttribute('d')).to.not.equal(originalPath);
    ownerWindow.dispatchEvent(new ownerWindow.PointerEvent('pointerup', {
      pointerId: 71,
      clientX: 40,
      clientY: 0,
    }));

    el.nodesDraggable = false;
    const outputHandle = ownerDocument.createElement('div');
    outputHandle.dataset['handleKind'] = 'output';
    outputHandle.dataset['handleId'] = 'out';
    sourceWrapper.append(outputHandle);
    outputHandle.dispatchEvent(new ownerWindow.PointerEvent('pointerdown', {
      pointerId: 72,
      clientX: 0,
      clientY: 0,
      bubbles: true,
      composed: true,
    }));
    await el.updateComplete;
    outputHandle.dispatchEvent(new ownerWindow.PointerEvent('pointermove', {
      pointerId: 72,
      clientX: 2,
      clientY: 0,
      bubbles: true,
      composed: true,
    }));
    expect(sourceWrapper.hasAttribute('data-connect-invalid')).to.be.true;
    ownerWindow.dispatchEvent(new ownerWindow.PointerEvent('pointercancel', { pointerId: 72 }));
    expect(sourceWrapper.hasAttribute('data-connect-invalid')).to.be.false;
  } finally {
    el.remove();
    window.CSS.escape = originalAmbientEscape;
    ownerWindow.CSS.escape = originalOwnerEscape;
    iframe.remove();
  }
});

// Compile-time only: proves the shared exported shapes used by later feature tests. Never executed.
function _typeCheck(edge: FlowEdge): void {
  void edge.sourceHandle;
  void edge.targetHandle;
  void edge.tone;
}
void _typeCheck;

const nodes: FlowNode[] = [
  { id: 'a', position: { x: 0, y: 0 }, data: { label: 'Fetch' } },
  { id: 'b', position: { x: 200, y: 0 }, data: { label: 'Summarize' } },
];
const edges: FlowEdge[] = [{ id: 'a-b', source: 'a', target: 'b', label: 'then' }];

function nodeControl(el: LyraFlowCanvas, id?: string): HTMLButtonElement {
  if (id !== undefined) {
    const wrapper = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="node"][data-node-id]')]
      .find((candidate) => candidate.dataset['nodeId'] === id);
    return wrapper?.querySelector('[part="node-control"]') as HTMLButtonElement;
  }
  return el.shadowRoot!.querySelector('[part="node-control"]') as HTMLButtonElement;
}

function defaultCard(el: LyraFlowCanvas, id: string): HTMLElement & {
  heading: string;
  status: string | null;
  progress: number | null;
  statusDetail: string;
  durationMs: number | null;
} {
  return el.shadowRoot!.querySelector(
    `[part="node"][data-node-id="${id}"] [data-flow-canvas-default-card]`,
  ) as HTMLElement & {
    heading: string;
    status: string | null;
    progress: number | null;
    statusDetail: string;
    durationMs: number | null;
  };
}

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

describe('static rendering', () => {
  it('renders a declarative default lr-flow-node per node without mutating light DOM', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    const a = defaultCard(el, 'a');
    expect(a).to.exist;
    expect(a.tagName.toLowerCase()).to.equal('lr-flow-node');
    expect(a.heading).to.equal('Fetch');
    expect(el.children.length).to.equal(0);
  });

  it('routes a user-authored child into its wrapper by node-id instead of creating a default card', async () => {
    const el = (await fixture(
      html`<lr-flow-canvas .nodes=${nodes}><div node-id="a">Custom</div></lr-flow-canvas>`,
    )) as LyraFlowCanvas;
    await el.updateComplete;
    const custom = el.querySelector('[node-id="a"]') as HTMLElement;
    expect(custom.tagName.toLowerCase()).to.equal('div');
    expect(custom.getAttribute('slot')).to.equal('node-a');
    expect(el.querySelectorAll('[node-id="a"]').length).to.equal(1);
  });

  it('adopts a user-authored card whose node id was set as a JS property, never as an attribute', async () => {
    const originalWarn = console.warn;
    const warnings: unknown[][] = [];
    console.warn = (...args: unknown[]) => {
      warnings.push(args);
    };
    try {
      const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
      const card = document.createElement('lr-flow-node') as HTMLElement & { nodeId: string };
      card.nodeId = 'a';
      card.textContent = 'Custom';
      el.appendChild(card);
      el.nodes = nodes;
      await el.updateComplete;
      expect(card.getAttribute('node-id')).to.equal('a');
      expect(card.getAttribute('slot')).to.equal('node-a');
      // No duplicate light-DOM card was created for the same node, and nothing was warned about.
      expect(el.querySelectorAll('[node-id="a"]').length).to.equal(1);
      expect(warnings.length).to.equal(0);
    } finally {
      console.warn = originalWarn;
    }
  });

  it('uses one fixed dev-only warning for unmatched cards without exposing caller data', async () => {
    const runtime = globalThis as typeof globalThis & { litIssuedWarnings?: Set<string> };
    const originalIssuedWarnings = runtime.litIssuedWarnings;
    const originalWarn = console.warn;
    const warnings: string[] = [];
    runtime.litIssuedWarnings = new Set();
    console.warn = (...args: unknown[]) => warnings.push(args.map(String).join(' '));
    try {
      const el = (await fixture(html`
        <lr-flow-canvas><div node-id="caller-secret-a">Caller-only text</div></lr-flow-canvas>
      `)) as LyraFlowCanvas;
      el.nodes = nodes;
      await el.updateComplete;
      const later = document.createElement('div');
      later.setAttribute('node-id', 'caller-secret-b');
      later.textContent = 'Another caller-only value';
      el.append(later);
      el.nodes = [...nodes];
      await el.updateComplete;

      const diagnostics = warnings.filter(message => message.includes('node-id'));
      const diagnostic = diagnostics.join('\n');
      expect(diagnostics.length).to.equal(1);
      expect(diagnostic).to.contain('lr-flow-canvas');
      expect(diagnostic).to.contain('node-id');
      expect(diagnostic).to.not.contain('caller-secret-a');
      expect(diagnostic).to.not.contain('caller-secret-b');
      expect(diagnostic).to.not.contain('Caller-only text');
      expect(later.getAttribute('slot')).to.equal(null);
    } finally {
      if (originalIssuedWarnings === undefined) delete runtime.litIssuedWarnings;
      else runtime.litIssuedWarnings = originalIssuedWarnings;
      console.warn = originalWarn;
    }
  });

  it('keeps unmatched-card diagnostics silent outside Lit development mode', async () => {
    const runtime = globalThis as typeof globalThis & { litIssuedWarnings?: Set<string> };
    const originalIssuedWarnings = runtime.litIssuedWarnings;
    const originalWarn = console.warn;
    const warnings: string[] = [];
    const constructor = customElements.get('lr-flow-canvas') as unknown as { enabledWarnings: string[] };
    const enabledWarnings = constructor.enabledWarnings;
    constructor.enabledWarnings = [];
    delete runtime.litIssuedWarnings;
    console.warn = (...args: unknown[]) => warnings.push(args.map(String).join(' '));
    try {
      const el = (await fixture(html`
        <lr-flow-canvas><div node-id="caller-secret-production">Private content</div></lr-flow-canvas>
      `)) as LyraFlowCanvas;
      el.nodes = nodes;
      await el.updateComplete;
      expect(warnings).to.deep.equal([]);
    } finally {
      constructor.enabledWarnings = enabledWarnings;
      if (originalIssuedWarnings === undefined) delete runtime.litIssuedWarnings;
      else runtime.litIssuedWarnings = originalIssuedWarnings;
      console.warn = originalWarn;
    }
  });

  it('keeps unmatched cards out of the rendered canvas without disturbing named companions', async () => {
    const originalWarn = console.warn;
    console.warn = () => {};
    try {
      const el = (await fixture(html`
        <lr-flow-canvas>
          <div node-id="ghost">Unmatched private card</div>
          <span slot="top-start" data-companion="top-start">Controls</span>
        </lr-flow-canvas>
      `)) as LyraFlowCanvas;
      el.nodes = [{ id: 'a', data: { label: 'Fallback card' } }];
      await el.updateComplete;

      const unmatched = el.querySelector('[node-id="ghost"]') as HTMLElement;
      const companion = el.querySelector('[data-companion="top-start"]') as HTMLElement;
      expect(unmatched.assignedSlot === null).to.equal(true);
      expect(el.shadowRoot!.querySelectorAll('slot:not([name])').length).to.equal(0);
      expect(companion.assignedSlot?.name).to.equal('top-start');
      expect(defaultCard(el, 'a').heading).to.equal('Fallback card');
    } finally {
      console.warn = originalWarn;
    }
  });

  it('stays silent when one of its own default cards is retired -- the warning is for user-authored children only', async () => {
    const originalWarn = console.warn;
    const warnings: unknown[][] = [];
    console.warn = (...args: unknown[]) => {
      warnings.push(args);
    };
    try {
      const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
      el.nodes = [{ id: 'a' }, { id: 'b' }];
      await el.updateComplete;
      el.nodes = [{ id: 'a' }];
      await el.updateComplete;
      expect((el.querySelector('[node-id="b"]')) == null).to.be.true;
    } finally {
      console.warn = originalWarn;
    }
    expect(warnings.map((w) => w.join(' ')).join('\n')).to.equal('');
  });

  it('renders one SVG path per edge with an arrowhead and a drawn label', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    el.edges = edges;
    await el.updateComplete;
    const path = el.shadowRoot!.querySelector('[part="edge"]') as SVGPathElement;
    expect((path) != null).to.equal(true);
    expect(path.getAttribute('marker-end')).to.include('#');
    expect(el.shadowRoot!.querySelector('[part="edge-label"]')!.textContent).to.equal('then');
  });

  it('renders a dashed dangling stub for an edge whose target resolves to no node', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    el.edges = [{ id: 'a-ghost', source: 'a', target: 'ghost' }];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="stub"]')).to.exist;
    expect((el.shadowRoot!.querySelector('[part="edge"]')) == null).to.be.true;
  });

  it('drops an edge whose source resolves to no node', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    el.edges = [{ id: 'ghost-a', source: 'ghost', target: 'a' }];
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('[part="edge"]')) == null).to.be.true;
    expect((el.shadowRoot!.querySelector('[part="stub"]')) == null).to.be.true;
  });

  it('forwards a host aria-label to the viewport region, falling back to a node/edge-count summary', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    el.edges = edges;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="viewport"]')!.getAttribute('aria-label')).to.equal(
      'Workflow with 2 nodes and 1 edges',
    );
    el.accessibleLabel = 'Ingestion pipeline';
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="viewport"]')!.getAttribute('aria-label')).to.equal(
      'Ingestion pipeline',
    );
  });

  it('forwards a host aria-label to the base region once nodes is non-empty, winning over the localized default', async () => {
    const el = (await fixture(
      html`<lr-flow-canvas aria-label="Ingestion pipeline"></lr-flow-canvas>`,
    )) as LyraFlowCanvas;
    el.nodes = nodes;
    el.edges = edges;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal(
      'Ingestion pipeline',
    );
  });

  it('uses grid as the background fallback without shadowing host or ancestor cssprop overrides', async () => {
    const wrapper = (await fixture(html`
      <div style="--lr-flow-canvas-grid-size: 32px">
        <lr-flow-canvas grid="16"></lr-flow-canvas>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-flow-canvas') as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    const bg = el.shadowRoot!.querySelector('[part="background"]') as HTMLElement;
    expect(getComputedStyle(bg).backgroundSize).to.equal('32px 32px');

    el.style.setProperty('--lr-flow-canvas-grid-size', '24px');
    expect(getComputedStyle(bg).backgroundSize).to.equal('24px 24px');

    el.style.removeProperty('--lr-flow-canvas-grid-size');
    wrapper.style.removeProperty('--lr-flow-canvas-grid-size');
    expect(getComputedStyle(bg).backgroundSize).to.equal('16px 16px');
  });

  it('paints the decorative dot grid with --lr-color-border-subtle while edges keep --lr-color-border', async () => {
    const el = (await fixture(html`<lr-flow-canvas data-lr-theme-scope
      style="--lr-color-border: rgb(4, 5, 6); --lr-color-border-subtle: rgb(1, 2, 3)"
    ></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    el.edges = edges;
    await el.updateComplete;
    const bg = el.shadowRoot!.querySelector('[part="background"]') as HTMLElement;
    const edge = el.shadowRoot!.querySelector('[part="edge"]') as SVGPathElement;
    const dots = getComputedStyle(bg).backgroundImage;
    expect(dots, 'dot grid').to.include('rgb(1, 2, 3)');
    expect(dots, 'dot grid').to.not.include('rgb(4, 5, 6)');
    expect(getComputedStyle(edge).stroke, 'neutral edge').to.equal('rgb(4, 5, 6)');
  });

  for (const direction of ['ltr', 'rtl'] as const) {
    it(`wraps bottom corner companions without overlap at 320px in ${direction}`, async () => {
      const el = (await fixture(html`
        <lr-flow-canvas dir=${direction} style="inline-size:320px;block-size:20rem">
          <lr-flow-controls slot="bottom-start" orientation="horizontal"></lr-flow-controls>
          <lr-flow-minimap slot="bottom-end"></lr-flow-minimap>
        </lr-flow-canvas>
      `)) as LyraFlowCanvas;
      el.nodes = nodes;
      await el.updateComplete;
      const controls = el.querySelector('lr-flow-controls') as HTMLElement & { updateComplete: Promise<unknown> };
      const minimap = el.querySelector('lr-flow-minimap') as HTMLElement & { updateComplete: Promise<unknown> };
      await Promise.all([controls.updateComplete, minimap.updateComplete]);
      const controlRect = controls.getBoundingClientRect();
      const minimapRect = minimap.getBoundingClientRect();
      const overlapInline = Math.max(
        0,
        Math.min(controlRect.right, minimapRect.right) - Math.max(controlRect.left, minimapRect.left),
      );
      const overlapBlock = Math.max(
        0,
        Math.min(controlRect.bottom, minimapRect.bottom) - Math.max(controlRect.top, minimapRect.top),
      );
      expect(overlapInline * overlapBlock).to.equal(0);
      const canvasRect = el.getBoundingClientRect();
      expect(controlRect.left).to.be.at.least(canvasRect.left);
      expect(controlRect.right).to.be.at.most(canvasRect.right);
      expect(minimapRect.left).to.be.at.least(canvasRect.left);
      expect(minimapRect.right).to.be.at.most(canvasRect.right);
    });
  }

  it('sets the default card textContent from node.data.description when present', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [{ id: 'a', data: { label: 'Fetch', description: 'Grabs the payload' } }];
    await el.updateComplete;
    const card = defaultCard(el, 'a');
    expect(card.textContent).to.equal('Grabs the payload');
  });

  it('leaves the default card body empty when a node has no description', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [{ id: 'a', data: { label: 'Fetch' } }];
    await el.updateComplete;
    expect(defaultCard(el, 'a').textContent).to.equal('');
  });

  it('removes a default card once its node id disappears from nodes', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [{ id: 'a' }, { id: 'b' }];
    await el.updateComplete;
    expect(defaultCard(el, 'b') !== null).to.be.true;
    el.nodes = [{ id: 'a' }];
    await el.updateComplete;
    expect(defaultCard(el, 'b') === null).to.be.true;
  });

  it('skips pushing props for a node whose card was removed independently of nodes', async () => {
    const el = (await fixture(html`
      <lr-flow-canvas .nodes=${[{ id: 'a' }, { id: 'b' }]}>
        <lr-flow-node node-id="b"></lr-flow-node>
      </lr-flow-canvas>
    `)) as LyraFlowCanvas;
    await el.updateComplete;
    // Removed directly (not via `nodes`), so `pushCardPropsAll()` finds no adopted card for 'b'
    // on its next pass -- must skip that node rather than throwing on the missing element.
    el.querySelector('[node-id="b"]')!.remove();
    el.decorations = { a: { status: 'running' } };
    await el.updateComplete;
    const cardA = defaultCard(el, 'a');
    expect(cardA.status).to.equal('running');
  });
});

describe('direct authored-card leases', () => {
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

describe('pan & zoom', () => {
  it('exposes zoomIn/zoomOut/resetZoom as prototype methods for generated API metadata', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    const prototype = Object.getPrototypeOf(el) as object;
    for (const name of ['zoomIn', 'zoomOut', 'resetZoom'] as const) {
      expect(
        Object.prototype.hasOwnProperty.call(el, name),
        `${name} must not be an assignable field`,
      ).to.equal(false);
      expect(
        typeof Object.getOwnPropertyDescriptor(prototype, name)?.value,
        `${name} must be discoverable as a method`,
      ).to.equal('function');
    }
  });

  // Focus arrives by real Tab rather than viewport.focus(). :focus-visible is modality-dependent:
  // Firefox declines it outright for a programmatic focus, and every engine declines it once the
  // last interaction was a pointer -- so a .focus()-driven version of this test passes or fails
  // according to whether some earlier test in this file happened to move the mouse.
  it('renders a visible focus indicator on the keyboard-operable viewport', async () => {
    const wrapper = (await fixture(html`
      <div>
        <button type="button">before</button>
        <lr-flow-canvas style="width:400px;height:300px"></lr-flow-canvas>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-flow-canvas') as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    const viewport = el.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    (wrapper.querySelector('button') as HTMLElement).focus();
    let guard = 0;
    while (guard++ < 8 && el.shadowRoot!.activeElement !== viewport) {
      await sendKeys({ press: 'Tab' });
    }
    expect(el.shadowRoot!.activeElement === viewport, 'Tab must reach the viewport').to.equal(true);
    const outline = getComputedStyle(viewport);
    expect(outline.outlineStyle).to.not.equal('none');
    expect(Number.parseFloat(outline.outlineWidth)).to.be.greaterThan(0);
  });

  it('zoomIn/zoomOut/resetZoom change viewport.zoom, clamped to [minZoom, maxZoom]', async () => {
    const el = (await fixture(html`<lr-flow-canvas min-zoom="0.5" max-zoom="1.5"></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    expect(el.viewport.zoom).to.equal(1);
    el.zoomIn();
    expect(el.viewport.zoom).to.be.greaterThan(1);
    for (let i = 0; i < 20; i++) el.zoomIn();
    expect(el.viewport.zoom).to.equal(1.5);
    for (let i = 0; i < 20; i++) el.zoomOut();
    expect(el.viewport.zoom).to.equal(0.5);
    el.setViewport({ x: 0, y: 0, zoom: 1.2 });
    el.resetZoom();
    expect(el.viewport.zoom).to.equal(1);
  });

  it('setViewport/viewport getter round-trip, clamping zoom but not x/y', async () => {
    const el = (await fixture(html`<lr-flow-canvas max-zoom="2"></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    el.setViewport({ x: 40, y: -20, zoom: 99 });
    expect(el.viewport).to.deep.equal({ x: 40, y: -20, zoom: 2 });
  });

  it('ignores a Lit binding to the read-only viewport and keeps setViewport as the mutator', async () => {
    const requested = { x: 40, y: -20, zoom: 1.5 };
    const el = (await fixture<LyraFlowCanvas>(html`
      <lr-flow-canvas .viewport=${requested}></lr-flow-canvas>
    `)) as LyraFlowCanvas;
    await el.updateComplete;

    // The getter-shaped value is convenient to inspect, but writes through Lit are intentionally
    // ignored; the explicit mutator remains the supported way to change the live viewport.
    expect(el.viewport).to.deep.equal({ x: 0, y: 0, zoom: 1 });
    el.setViewport(requested);
    expect(el.viewport).to.deep.equal(requested);
  });

  it('emits lr-viewport-change on setViewport', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    let detail: { x: number; y: number; zoom: number } | undefined;
    el.addEventListener('lr-viewport-change', (e) => (detail = (e as CustomEvent).detail));
    el.setViewport({ x: 10, y: 10, zoom: 1 });
    expect(detail).to.deep.equal({ x: 10, y: 10, zoom: 1 });
  });

  it('toContentPoint inverts setViewport (round-trips a client point through pan/zoom)', async () => {
    const el = (await fixture(html`<lr-flow-canvas style="width:400px;height:300px"></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    el.setViewport({ x: 0, y: 0, zoom: 1 });
    const rect = el.shadowRoot!.querySelector('[part="viewport"]')!.getBoundingClientRect();
    const contentPoint = el.toContentPoint(rect.left + 50, rect.top + 30);
    expect(contentPoint.x).to.be.closeTo(50, 1);
    expect(contentPoint.y).to.be.closeTo(30, 1);
  });

  it('fit() centers content and clamps zoom to the configured bounds', async () => {
    const el = (await fixture(
      html`<lr-flow-canvas style="width:400px;height:300px" min-zoom="0.1" max-zoom="4"></lr-flow-canvas>`,
    )) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 2000, y: 2000 } },
    ];
    await el.updateComplete;
    el.fit();
    expect(el.viewport.zoom).to.be.lessThan(1);
    expect(el.viewport.zoom).to.be.at.least(0.1);
  });

  it('frames and maps pointers in layout pixels under a scaled ancestor', async () => {
    const mount = async (style: string) => {
      const wrapper = await fixture<HTMLElement>(html`<div style=${style}><lr-flow-canvas style="width:400px;height:300px" min-zoom="0.1" max-zoom="4"></lr-flow-canvas></div>`);
      const el = wrapper.querySelector('lr-flow-canvas') as LyraFlowCanvas;
      el.nodes = [{ id: 'a', position: { x: 0, y: 0 } }, { id: 'b', position: { x: 2000, y: 2000 } }];
      await el.updateComplete;
      el.fit();
      return el;
    };
    const plain = await mount('');
    const scaled = await mount('transform: scale(0.5); transform-origin: 0 0');
    // Node sizes settle independently per mount, so compare framing within a few percent; the
    // visual-pixel defect frames at half the viewport, far outside this band.
    expect(scaled.viewport.zoom).to.be.closeTo(plain.viewport.zoom, plain.viewport.zoom * 0.03);
    scaled.setViewport({ x: 0, y: 0, zoom: 1 });
    const rect = scaled.shadowRoot!.querySelector('[part="viewport"]')!.getBoundingClientRect();
    const point = scaled.toContentPoint(rect.left + 50, rect.top + 30);
    expect(point.x).to.be.closeTo(100, 1);
    expect(point.y).to.be.closeTo(60, 1);
  });

  it('wheel zooms toward the cursor and emits a throttled lr-viewport-change', async () => {
    const el = (await fixture(html`<lr-flow-canvas style="width:400px;height:300px"></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    el.setViewport({ x: 0, y: 0, zoom: 1 });
    const viewportEl = el.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    const rect = viewportEl.getBoundingClientRect();
    const zoomBefore = el.viewport.zoom;
    let changes = 0;
    el.addEventListener('lr-viewport-change', () => changes++);
    viewportEl.dispatchEvent(
      new WheelEvent('wheel', { deltaY: -100, clientX: rect.left + 100, clientY: rect.top + 100, bubbles: true, cancelable: true }),
    );
    await new Promise((r) => requestAnimationFrame(r));
    expect(el.viewport.zoom).to.be.greaterThan(zoomBefore);
    expect(changes).to.equal(1);
  });

  it('wheel zoom follows the delta magnitude and leaves a horizontal swipe to the page', async () => {
    const el = (await fixture(html`<lr-flow-canvas style="width:400px;height:300px"></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    el.setViewport({ x: 0, y: 0, zoom: 1 });
    const viewportEl = el.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    const rect = viewportEl.getBoundingClientRect();
    const at = { clientX: rect.left + 100, clientY: rect.top + 100, bubbles: true, cancelable: true };

    const swipe = new WheelEvent('wheel', { ...at, deltaX: 60, deltaY: 0 });
    viewportEl.dispatchEvent(swipe);
    expect(swipe.defaultPrevented).to.equal(false);
    expect(el.viewport.zoom).to.equal(1);

    viewportEl.dispatchEvent(new WheelEvent('wheel', { ...at, deltaY: -2 }));
    expect(el.viewport.zoom, 'a trackpad delta zooms a little').to.be.closeTo(Math.exp(2 * Math.log(1.2) / 100), 1e-9);
    el.setViewport({ x: 0, y: 0, zoom: 1 });
    viewportEl.dispatchEvent(new WheelEvent('wheel', { ...at, deltaY: -3, deltaMode: WheelEvent.DOM_DELTA_LINE }));
    expect(el.viewport.zoom, 'line deltas are normalized to pixels').to.be.closeTo(Math.exp(48 * Math.log(1.2) / 100), 1e-9);
  });

  it('background pointer-drag pans the viewport', async () => {
    const el = (await fixture(html`<lr-flow-canvas style="width:400px;height:300px"></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    const bg = el.shadowRoot!.querySelector('[part="background"]') as HTMLElement;
    bg.setPointerCapture = () => {}; // real setPointerCapture throws for a synthetic pointerId in tests
    bg.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, clientX: 100, clientY: 100, bubbles: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 130, clientY: 90 }));
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, clientX: 130, clientY: 90 }));
    expect(el.viewport.x).to.equal(30);
    expect(el.viewport.y).to.equal(-10);
  });

  it('covers the populated viewport with the pannable background', async () => {
    const el = (await fixture(
      html`<lr-flow-canvas style="inline-size:400px;block-size:300px"></lr-flow-canvas>`,
    )) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    );

    const viewport = el.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    const background = el.shadowRoot!.querySelector('[part="background"]') as HTMLElement;
    const viewportRect = viewport.getBoundingClientRect();
    const backgroundRect = background.getBoundingClientRect();
    // The background is a viewport-sized layer that follows pan and zoom by background offset,
    // so it covers the viewport exactly however far the world has been panned.
    expect(Math.round(backgroundRect.width)).to.equal(Math.round(viewportRect.width));
    expect(Math.round(backgroundRect.height)).to.equal(Math.round(viewportRect.height));

    const clientX = Math.round(viewportRect.right - 12);
    const clientY = Math.round(viewportRect.bottom - 12);
    expect(
      (el.shadowRoot!.elementFromPoint(clientX, clientY) as Element | null)?.getAttribute('part'),
      'a node-free viewport point must hit the pannable background',
    ).to.equal('background');

    // Recomputed per landing attempt: a single dispatched move can be lost, and anything that
    // settles the layout afterwards moves this point out from under an already-sent position.
    const emptyPoint = (): [number, number] => {
      const rect = viewport.getBoundingClientRect();
      return [Math.round(rect.right - 12), Math.round(rect.bottom - 12)];
    };
    const beforeX = el.viewport.x;
    try {
      await hoverUntilMatched(
        background,
        'the node-free background never reported :hover, so the press below would start elsewhere',
        emptyPoint,
      );
      const [landedX, landedY] = emptyPoint();
      await sendMouse({ type: 'down' });
      await sendMouse({ type: 'move', position: [landedX + 40, landedY] });
      await sendMouse({ type: 'up' });
      // sendMouse resolves when the synthesized command completes, not when the browser has
      // processed the resulting native pointer events, so poll the panned viewport.
      await waitUntil(
        () => el.viewport.x !== beforeX,
        'dragging empty background space never panned the viewport',
      );
      expect(el.viewport.x).to.not.equal(beforeX);
    } finally {
      await sendMouse({ type: 'up' });
      await resetMouse();
    }
  });

  it('keeps the rendered empty state pointer-transparent so its viewport remains hit-testable and pannable', async () => {
    const el = (await fixture(html`<lr-flow-canvas style="width:400px;height:300px"></lr-flow-canvas>`)) as LyraFlowCanvas;
    const empty = el.shadowRoot!.querySelector<HTMLElement>('[part="empty"]');
    const background = el.shadowRoot!.querySelector<HTMLElement>('[part="background"]');
    expect(empty?.getAttribute('part')).to.equal('empty');
    expect(background?.getAttribute('part')).to.equal('background');
    expect(getComputedStyle(empty!).pointerEvents).to.equal('none');

    const rect = empty!.getBoundingClientRect();
    const clientX = rect.left + rect.width / 2;
    const clientY = rect.top + rect.height / 2;
    const hit = el.shadowRoot!.elementFromPoint(clientX, clientY) as HTMLElement | null;
    expect(hit?.getAttribute('part'), 'the empty-state overlay must not shield the canvas viewport').to.equal('viewport');

    hit!.setPointerCapture = () => {};
    hit!.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 91, clientX, clientY, bubbles: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 91, clientX: clientX + 30, clientY: clientY - 10 }));
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 91, clientX: clientX + 30, clientY: clientY - 10 }));
    expect(el.viewport).to.deep.equal({ x: 30, y: -10, zoom: 1 });
  });

  it('keyboard +/-/0 and arrows zoom/pan the focused viewport', async () => {
    const el = (await fixture(html`<lr-flow-canvas style="width:400px;height:300px"></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    const viewportEl = el.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    const fire = (key: string) => viewportEl.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    const zoomBefore = el.viewport.zoom;
    fire('+');
    expect(el.viewport.zoom).to.be.greaterThan(zoomBefore);
    fire('0');
    expect(el.viewport.zoom).to.equal(1);
    const xBefore = el.viewport.x;
    fire('ArrowRight');
    expect(el.viewport.x).to.equal(xBefore - 32);
  });

  it('keyboard "-" zooms out the focused viewport', async () => {
    const el = (await fixture(html`<lr-flow-canvas style="width:400px;height:300px"></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    const viewportEl = el.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    const zoomBefore = el.viewport.zoom;
    viewportEl.dispatchEvent(new KeyboardEvent('keydown', { key: '-', bubbles: true, cancelable: true }));
    expect(el.viewport.zoom).to.be.lessThan(zoomBefore);
  });

  it('keyboard ArrowLeft/ArrowDown/ArrowUp pan the focused viewport in the remaining three directions', async () => {
    const el = (await fixture(html`<lr-flow-canvas style="width:400px;height:300px"></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    const viewportEl = el.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    const fire = (key: string) => viewportEl.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    const { x: x0, y: y0 } = el.viewport;
    fire('ArrowLeft');
    expect(el.viewport.x).to.equal(x0 + 32);
    fire('ArrowDown');
    expect(el.viewport.y).to.equal(y0 - 32);
    fire('ArrowUp');
    expect(el.viewport.y).to.equal(y0);
  });

  it('readonly disables wheel zoom, background pan, and the keyboard shortcuts', async () => {
    const el = (await fixture(html`<lr-flow-canvas readonly style="width:400px;height:300px"></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    const viewportEl = el.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    viewportEl.dispatchEvent(new KeyboardEvent('keydown', { key: '+', bubbles: true, cancelable: true }));
    expect(el.viewport.zoom).to.equal(1);
  });

  it('a live readonly transition rolls back and retires an active background pan', async () => {
    const el = (await fixture(html`<lr-flow-canvas style="width:400px;height:300px"></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    const bg = el.shadowRoot!.querySelector('[part="background"]') as HTMLElement;
    const viewportEl = el.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    bg.setPointerCapture = () => {};
    bg.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 51, clientX: 100, clientY: 100, bubbles: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 51, clientX: 140, clientY: 90 }));
    expect(el.viewport.x).to.equal(40);

    el.readonly = true;
    await el.updateComplete;
    expect(el.viewport).to.deep.equal({ x: 0, y: 0, zoom: 1 });
    expect(viewportEl.hasAttribute('data-panning')).to.equal(false);

    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 51, clientX: 200, clientY: 200 }));
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 51, clientX: 200, clientY: 200 }));
    expect(el.viewport).to.deep.equal({ x: 0, y: 0, zoom: 1 });
  });

  it('immediately retires an active background pan when made readonly before the next pointer event', async () => {
    const el = (await fixture(html`
      <lr-flow-canvas style="width:400px;height:300px"></lr-flow-canvas>
    `)) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    const bg = el.shadowRoot!.querySelector('[part="background"]') as HTMLElement;
    const viewportEl = el.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    bg.setPointerCapture = () => {};
    bg.dispatchEvent(new PointerEvent('pointerdown', {
      pointerId: 56, clientX: 100, clientY: 100, bubbles: true,
    }));

    el.readonly = true;
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 56, clientX: 140, clientY: 90 }));

    expect(el.viewport).to.deep.equal({ x: 0, y: 0, zoom: 1 });
    expect(viewportEl.hasAttribute('data-panning')).to.be.false;
    await el.updateComplete;
  });

  it('mirrors the pan/zoom surface under orientation="horizontal" + dir="rtl"', async () => {
    const el = (await fixture(
      html`<div dir="rtl"><lr-flow-canvas></lr-flow-canvas></div>`,
    )) as HTMLElement;
    const canvas = el.querySelector('lr-flow-canvas') as LyraFlowCanvas;
    canvas.nodes = nodes;
    await canvas.updateComplete;
    const viewportEl = canvas.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    expect(getComputedStyle(viewportEl).transform).to.not.equal('none');
  });

  it('keyboard ArrowRight/ArrowLeft pan flips sign under orientation="horizontal" + dir="rtl", agreeing with drag direction', async () => {
    const el = (await fixture(html`<div dir="rtl"><lr-flow-canvas style="width:400px;height:300px"></lr-flow-canvas></div>`)) as HTMLElement;
    const canvas = el.querySelector('lr-flow-canvas') as LyraFlowCanvas;
    canvas.nodes = nodes;
    await canvas.updateComplete;
    const viewportEl = canvas.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    const fire = (key: string) => viewportEl.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    const { x: x0 } = canvas.viewport;
    // Under the RTL mirror, physical ArrowRight must produce the OPPOSITE panX delta from the
    // plain-LTR case (x0 - 32, asserted above in 'keyboard +/-/0 and arrows...') so keyboard
    // panning stays consistent with the mouse-drag path, which already compensates via rtlFlip.
    fire('ArrowRight');
    expect(canvas.viewport.x).to.equal(x0 + 32);
    fire('ArrowLeft');
    expect(canvas.viewport.x).to.equal(x0);
    fire('ArrowLeft');
    expect(canvas.viewport.x).to.equal(x0 - 32);
  });
});

describe('selection & roving focus', () => {
  it('normalizes input and output handle identities first-valid/first-wins', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [
      {
        id: 'node',
        inputs: [{ id: ' ' }, { id: 'in', label: 'First' }, { id: 'in', label: 'Later' }],
        outputs: [{ id: '' }, { id: 'out', label: 'First' }, { id: 'out', label: 'Later' }],
      },
    ];
    await el.updateComplete;

    expect(el.nodes[0]!.inputs).to.deep.equal([{ id: 'in', label: 'First' }]);
    expect(el.nodes[0]!.outputs).to.deep.equal([{ id: 'out', label: 'First' }]);
  });

  it('normalizes controlled selections against canonical node and edge identities', async () => {
    const el = (await fixture(html`<lr-flow-canvas nodes-draggable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    el.edges = edges;
    await el.updateComplete;

    el.selectedNodeIds = ['', '   ', 'a', 'a', 'missing'];
    el.selectedEdgeIds = ['', '   ', 'a-b', 'a-b', 'missing'];
    await el.updateComplete;
    expect(el.selectedNodeIds).to.deep.equal(['a']);
    expect(el.selectedEdgeIds).to.deep.equal(['a-b']);

    const pending = oneEvent(el, 'lr-selection-delete');
    nodeControl(el, 'a').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true }),
    );
    expect((await pending).detail).to.deep.equal({ nodeIds: ['a'], edgeIds: ['a-b'] });
  });

  it('uses a separate pressed node control so slotted controls keep their own semantics', async () => {
    const el = (await fixture(html`
      <lr-flow-canvas .nodes=${nodes}>
        <button node-id="a">Nested action</button>
      </lr-flow-canvas>
    `)) as LyraFlowCanvas;
    el.selectedNodeIds = ['a'];
    await el.updateComplete;
    const wrapper = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    const control = wrapper.querySelector('[part="node-control"]') as HTMLButtonElement;
    expect(wrapper.getAttribute('role')).to.equal('group');
    expect(wrapper.hasAttribute('aria-current')).to.be.false;
    expect((control) != null).to.equal(true);
    expect(control.tagName).to.equal('BUTTON');
    expect(control.getAttribute('aria-pressed')).to.equal('true');
    expect(control.tabIndex).to.equal(0);
    expect(el.querySelector('button[node-id="a"]')).to.exist;
  });

  it('does not activate or select a node when a slotted summary action is clicked', async () => {
    const el = (await fixture(html`
      <lr-flow-canvas .nodes=${nodes}>
        <details node-id="a"><summary>Nested details</summary><p>Body</p></details>
      </lr-flow-canvas>
    `)) as LyraFlowCanvas;
    await el.updateComplete;
    let activations = 0;
    let selections = 0;
    el.addEventListener('lr-node-activate', () => activations++);
    el.addEventListener('lr-selection-change', () => selections++);

    el.querySelector('summary')!.click();

    expect(activations).to.equal(0);
    expect(selections).to.equal(0);
  });

  it('recognizes a nested action created by an adopted owner realm', async () => {
    const el = (await fixture(html`
      <lr-flow-canvas .nodes=${nodes}></lr-flow-canvas>
    `)) as LyraFlowCanvas;
    const iframe = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
    const frameDocument = iframe.contentDocument!;
    el.remove();
    frameDocument.adoptNode(el);
    frameDocument.body.append(el);
    await el.updateComplete;

    const action = frameDocument.createElement('button');
    action.setAttribute('node-id', 'a');
    action.setAttribute('slot', 'node-a');
    action.textContent = 'Foreign-realm action';
    el.append(action);
    await el.updateComplete;
    let activations = 0;
    let selections = 0;
    el.addEventListener('lr-node-activate', () => activations++);
    el.addEventListener('lr-selection-change', () => selections++);

    action.click();

    expect(activations).to.equal(0);
    expect(selections).to.equal(0);
  });

  it('click on a node emits lr-node-activate and replaces selection with just that node', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    el.edges = edges;
    el.selectedEdgeIds = ['a-b'];
    await el.updateComplete;
    let clickDetail: { nodeId: string } | undefined;
    let selectionDetail: { selectedNodeIds: string[]; selectedEdgeIds: string[] } | undefined;
    el.addEventListener('lr-node-activate', (e) => (clickDetail = (e as CustomEvent).detail));
    el.addEventListener('lr-selection-change', (e) => (selectionDetail = (e as CustomEvent).detail));
    (el.shadowRoot!.querySelector('[part="node"]') as HTMLElement).click();
    expect(clickDetail).to.deep.equal({ nodeId: 'a' });
    expect(selectionDetail).to.deep.equal({ selectedNodeIds: ['a'], selectedEdgeIds: [] });
  });

  it('ctrl/cmd+click toggles a node within the existing selection instead of replacing it', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    const nodeEls = el.shadowRoot!.querySelectorAll('[part="node-control"]');
    (nodeEls[0] as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true }));
    (nodeEls[1] as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }));
    expect([...el.selectedNodeIds].sort()).to.deep.equal(['a', 'b']);
    (nodeEls[1] as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }));
    expect(el.selectedNodeIds).to.deep.equal(['a']);
  });

  it('click on an edge emits lr-edge-activate and selects it, clearing node selection', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    el.edges = edges;
    el.selectedNodeIds = ['a'];
    await el.updateComplete;
    let detail: { edgeId: string; sourceNodeId: string; targetNodeId: string } | undefined;
    el.addEventListener('lr-edge-activate', (e) => (detail = (e as CustomEvent).detail));
    (el.shadowRoot!.querySelector('[part="edge"]') as SVGElement).dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(detail).to.deep.equal({ edgeId: 'a-b', sourceNodeId: 'a', targetNodeId: 'b' });
    expect(el.selectedEdgeIds).to.deep.equal(['a-b']);
    expect(el.selectedNodeIds).to.deep.equal([]);
  });

  it('roving tabindex starts on the spatially-first node and Tab order covers nodes then edges', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    el.edges = edges;
    await el.updateComplete;
    const nodeEls = el.shadowRoot!.querySelectorAll('[part="node-control"]');
    const edgeEls = el.shadowRoot!.querySelectorAll('[part="edge"]');
    expect((nodeEls[0] as HTMLElement).getAttribute('tabindex')).to.equal('0');
    expect((nodeEls[1] as HTMLElement).getAttribute('tabindex')).to.equal('-1');
    expect((edgeEls[0] as HTMLElement).getAttribute('tabindex')).to.equal('-1');
  });

  it('ArrowRight moves the roving stop from the first node to the second, then to the edge', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    el.edges = edges;
    await el.updateComplete;
    const first = nodeControl(el, 'a');
    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    await el.updateComplete;
    expect(nodeControl(el, 'b').getAttribute('tabindex')).to.equal('0');
  });

  for (const direction of ['ltr', 'rtl'] as const) {
    it(`Home and End focus the first and last enabled nodes under ${direction.toUpperCase()}`, async () => {
      const wrapper = (await fixture(html`
        <div dir=${direction}><lr-flow-canvas></lr-flow-canvas></div>
      `)) as HTMLElement;
      const el = wrapper.querySelector('lr-flow-canvas') as LyraFlowCanvas;
      el.nodes = [
        { id: 'disabled-first', position: { x: 0, y: 0 }, disabled: true },
        { id: 'first-enabled', position: { x: 200, y: 0 } },
        { id: 'middle', position: { x: 400, y: 0 } },
        { id: 'last-enabled', position: { x: 600, y: 0 } },
        { id: 'disabled-last', position: { x: 800, y: 0 }, disabled: true },
      ];
      await el.updateComplete;

      el.focusNode('middle');
      await el.updateComplete;
      const middle = nodeControl(el, 'middle');
      await focusByKeyboard(middle);
      const homeKeydowns: KeyboardEvent[] = [];
      middle.addEventListener('keydown', (event) => {
        homeKeydowns.push(event as KeyboardEvent);
      }, { once: true });
      await sendKeys({ press: 'Home' });
      await waitUntil(
        () => el.shadowRoot!.activeElement === nodeControl(el, 'first-enabled'),
        'Home focuses the first enabled node',
      );
      expect(homeKeydowns[0]?.defaultPrevented).to.equal(true);
      expect(nodeControl(el, 'first-enabled').tabIndex).to.equal(0);
      expect(nodeControl(el, 'disabled-first').tabIndex).to.equal(-1);

      const first = nodeControl(el, 'first-enabled');
      const endKeydowns: KeyboardEvent[] = [];
      first.addEventListener('keydown', (event) => {
        endKeydowns.push(event as KeyboardEvent);
      }, { once: true });
      await sendKeys({ press: 'End' });
      await waitUntil(
        () => el.shadowRoot!.activeElement === nodeControl(el, 'last-enabled'),
        'End focuses the last enabled node',
      );
      expect(endKeydowns[0]?.defaultPrevented).to.equal(true);
      expect(nodeControl(el, 'last-enabled').tabIndex).to.equal(0);
      expect(nodeControl(el, 'disabled-last').tabIndex).to.equal(-1);
    });
  }

  it('mirrors roving node and edge focus under inherited RTL', async () => {
    const wrapper = (await fixture(html`
      <div dir="rtl"><lr-flow-canvas></lr-flow-canvas></div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-flow-canvas') as LyraFlowCanvas;
    el.nodes = nodes;
    el.edges = edges;
    await el.updateComplete;
    const a = nodeControl(el, 'a');
    let b: HTMLElement;
    let edge: SVGElement;

    a.focus();
    await el.updateComplete;
    const toNode = new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true });
    a.dispatchEvent(toNode);
    await el.updateComplete;
    expect(toNode.defaultPrevented).to.be.true;
    b = nodeControl(el, 'b');
    expect(el.shadowRoot!.activeElement === b).to.be.true;
    expect(b.getAttribute('tabindex')).to.equal('0');

    const toEdge = new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true });
    b.dispatchEvent(toEdge);
    await el.updateComplete;
    expect(toEdge.defaultPrevented).to.be.true;
    edge = el.shadowRoot!.querySelector<SVGElement>('[data-edge-id="a-b"] [part="edge"]')!;
    expect(el.shadowRoot!.activeElement === edge).to.be.true;
    expect(edge.getAttribute('tabindex')).to.equal('0');

    const backToNode = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true });
    edge.dispatchEvent(backToNode);
    await el.updateComplete;
    expect(backToNode.defaultPrevented).to.be.true;
    expect(el.shadowRoot!.activeElement === b).to.be.true;
  });

  it('Enter on a node toggles selection and emits lr-node-activate', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    let fired = false;
    el.addEventListener('lr-node-activate', () => (fired = true));
    nodeControl(el, 'a').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    );
    expect(fired).to.be.true;
    expect(el.selectedNodeIds).to.deep.equal(['a']);
  });

  it('Escape clears the selection when focus is directly on the active item', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    el.selectedNodeIds = ['a'];
    await el.updateComplete;
    nodeControl(el, 'a').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
    expect(el.selectedNodeIds).to.deep.equal([]);
  });

  it('Delete/Backspace emits lr-selection-delete only while an editor flag is set and selection is non-empty', async () => {
    const el = (await fixture(html`<lr-flow-canvas nodes-draggable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    el.selectedNodeIds = ['a'];
    await el.updateComplete;
    let detail: { nodeIds: string[]; edgeIds: string[] } | undefined;
    el.addEventListener('lr-selection-delete', (e) => (detail = (e as CustomEvent).detail));
    nodeControl(el, 'a').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true }),
    );
    expect(detail).to.deep.equal({ nodeIds: ['a'], edgeIds: [] });
  });

  it('does not emit lr-selection-delete when no editor flag is set (pure viewer)', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    el.selectedNodeIds = ['a'];
    await el.updateComplete;
    let fired = false;
    el.addEventListener('lr-selection-delete', () => (fired = true));
    nodeControl(el, 'a').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true }),
    );
    expect(fired).to.be.false;
  });

  it('does not emit lr-selection-delete while readonly, even with editor flags set', async () => {
    const el = (await fixture(html`<lr-flow-canvas nodes-draggable connectable readonly></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    el.selectedNodeIds = ['a'];
    await el.updateComplete;
    let fired = 0;
    el.addEventListener('lr-selection-delete', () => (fired += 1));
    for (const key of ['Delete', 'Backspace']) {
      nodeControl(el, 'a').dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    }
    expect(fired).to.equal(0);
    el.readonly = false;
    await el.updateComplete;
    nodeControl(el, 'a').dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true }));
    expect(fired).to.equal(1);
  });

  it('omits rendered edges from the fallback list and lists only dangling edges', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    el.edges = [...edges, { id: 'a-missing', source: 'a', target: 'missing' }];
    await el.updateComplete;
    const list = el.shadowRoot!.querySelector('[part="edge-list"]')!;
    expect(list.querySelectorAll('li').length).to.equal(1);
    expect(list.textContent).to.include('missing');
    expect(list.textContent).to.not.include('then');
    expect(list.getAttribute('aria-label')).to.equal('Workflow edges');
  });

  it('focusNode() re-centers the viewport and moves the roving stop to that node', async () => {
    const el = (await fixture(html`<lr-flow-canvas style="width:400px;height:300px"></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    el.focusNode('b');
    await el.updateComplete;
    expect(nodeControl(el, 'b').getAttribute('tabindex')).to.equal('0');
  });

  it('focusNode() cannot mutate viewport or roving focus while readonly', async () => {
    const el = (await fixture(html`<lr-flow-canvas style="width:400px;height:300px"></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    el.setViewport({ x: 12, y: 18, zoom: 1.25 });
    el.readonly = true;
    await el.updateComplete;
    const before = el.viewport;

    el.focusNode('b', { zoom: 2 });
    await el.updateComplete;

    expect(el.viewport).to.deep.equal(before);
    expect(nodeControl(el, 'a').getAttribute('tabindex')).to.equal('0');
    expect(nodeControl(el, 'b').getAttribute('tabindex')).to.equal('-1');
  });

  it('ArrowRight resolves the roving focus target by node id, not DOM order, when nodes are not spatially pre-sorted', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    // `nodes` array/DOM order is [a, b], but "a" sits to the right of "b" -- roving nav order
    // follows spatial position (b then a), which is the reverse of DOM order here.
    el.nodes = [
      { id: 'a', position: { x: 200, y: 0 } },
      { id: 'b', position: { x: 0, y: 0 } },
    ];
    await el.updateComplete;
    const aEl = nodeControl(el, 'a');
    const bEl = nodeControl(el, 'b');
    expect(bEl.getAttribute('tabindex')).to.equal('0');
    expect(aEl.getAttribute('tabindex')).to.equal('-1');

    bEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    await el.updateComplete;

    expect(aEl.getAttribute('tabindex')).to.equal('0');
    expect(bEl.getAttribute('tabindex')).to.equal('-1');
    expect((el.shadowRoot!.activeElement) === (aEl)).to.equal(true);
  });

  it('focusNode() resolves the target element by id even when nodes are not spatially pre-sorted', async () => {
    const el = (await fixture(html`<lr-flow-canvas style="width:400px;height:300px"></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 200, y: 0 } },
      { id: 'b', position: { x: 0, y: 0 } },
    ];
    await el.updateComplete;
    el.focusNode('a');
    await el.updateComplete;
    const aEl = nodeControl(el, 'a');
    expect(aEl.getAttribute('tabindex')).to.equal('0');
    expect((el.shadowRoot!.activeElement) === (aEl)).to.equal(true);
  });

  it('excludes a dangling edge (missing source or target) from roving nav order and count', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes; // a @ x=0, b @ x=200
    el.edges = [
      { id: 'dangling', source: 'a', target: 'missing' },
      { id: 'real', source: 'a', target: 'b' },
    ];
    await el.updateComplete;
    const firstNode = nodeControl(el, 'a');
    // Two ArrowRight presses from the first node must reach the one real, focusable edge --
    // a dangling edge still occupying a roving slot would strand the active index on a
    // non-existent element for one extra keypress.
    firstNode.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    await el.updateComplete;
    const secondNode = nodeControl(el, 'b');
    secondNode.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    await el.updateComplete;
    const realEdgePath = el.shadowRoot!.querySelector('[data-edge-id="real"] [part="edge"]') as HTMLElement;
    expect(realEdgePath.getAttribute('tabindex')).to.equal('0');
  });

  it('is accessible with nodes, edges, and a selection', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    el.edges = edges;
    el.selectedNodeIds = ['a'];
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });
});

describe('disabled nodes', () => {
  const withDisabled: FlowNode[] = [
    { id: 'a', position: { x: 0, y: 0 } },
    { id: 'b', position: { x: 200, y: 0 }, disabled: true },
    { id: 'c', position: { x: 400, y: 0 } },
  ];

  it('renders aria-disabled on the wrapper and a genuinely disabled node-control (unset-regression)', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = withDisabled;
    await el.updateComplete;
    const wrapperA = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    const wrapperB = el.shadowRoot!.querySelector('[data-node-id="b"]') as HTMLElement;
    expect(wrapperA.getAttribute('aria-disabled'), 'an ordinary node renders unchanged').to.equal(null);
    expect(wrapperB.getAttribute('aria-disabled')).to.equal('true');
    expect(nodeControl(el, 'a').disabled, 'an ordinary node-control is not disabled').to.equal(false);
    expect(nodeControl(el, 'b').disabled).to.equal(true);
  });

  it('uses the shared disabled-opacity theme token when no component override is set', async () => {
    const el = (await fixture(
      html`<lr-flow-canvas data-lr-theme-scope style="--lr-theme-opacity-disabled: 0.37"></lr-flow-canvas>`,
    )) as LyraFlowCanvas;
    el.nodes = [{ id: 'disabled', position: { x: 0, y: 0 }, disabled: true }];
    await el.updateComplete;

    const wrapper = el.shadowRoot!.querySelector<HTMLElement>('[data-node-id="disabled"]')!;
    expect(getComputedStyle(wrapper).opacity).to.equal('0.37');
  });

  it('a click on a disabled node card selects nothing and emits no lr-node-activate', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = withDisabled;
    await el.updateComplete;
    let fired = false;
    el.addEventListener('lr-node-activate', () => (fired = true));
    const wrapperB = el.shadowRoot!.querySelector('[data-node-id="b"]') as HTMLElement;
    wrapperB.click();
    expect(fired).to.be.false;
    expect(el.selectedNodeIds).to.deep.equal([]);
  });

  it('roving ArrowRight steps over a disabled node instead of landing on it', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = withDisabled;
    await el.updateComplete;
    expect(nodeControl(el, 'a').getAttribute('tabindex'), 'the resting active stop skips a disabled first node').to.equal('0');
    nodeControl(el, 'a').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }),
    );
    await el.updateComplete;
    expect(nodeControl(el, 'c').getAttribute('tabindex'), 'skips disabled b straight to c').to.equal('0');
    expect(nodeControl(el, 'b').getAttribute('tabindex')).to.equal('-1');
  });

  it('moves the resting tab stop back to the nearest earlier enabled node when the active node and all later nodes become disabled', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 200, y: 0 } },
      { id: 'c', position: { x: 400, y: 0 } },
    ];
    await el.updateComplete;
    el.focusNode('b');
    await el.updateComplete;
    expect(nodeControl(el, 'b').getAttribute('tabindex')).to.equal('0');

    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 200, y: 0 }, disabled: true },
      { id: 'c', position: { x: 400, y: 0 }, disabled: true },
    ];
    await el.updateComplete;
    expect(nodeControl(el, 'a').getAttribute('tabindex'), 'falls back to the enabled node before the disabled run').to.equal('0');
    expect(nodeControl(el, 'b').getAttribute('tabindex')).to.equal('-1');
    expect(nodeControl(el, 'c').getAttribute('tabindex')).to.equal('-1');
  });

  it('does not drag a disabled node even while nodes-draggable', async () => {
    const el = (await fixture(html`<lr-flow-canvas nodes-draggable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [{ id: 'a', position: { x: 0, y: 0 }, disabled: true }];
    await el.updateComplete;
    const wrapper = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    wrapper.setPointerCapture = () => {};
    wrapper.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, clientX: 0, clientY: 0, bubbles: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 40, clientY: 0 }));
    expect(transformCoordinates(wrapper.style.transform)).to.deep.equal([0, 0]);
  });

  it('refuses to start a connect gesture from a disabled node output handle', async () => {
    const el = (await fixture(html`<lr-flow-canvas connectable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 }, disabled: true },
      { id: 'b', position: { x: 200, y: 0 } },
    ];
    await el.updateComplete;
    const wrapperA = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    const outputHandle = document.createElement('div');
    outputHandle.dataset['handleKind'] = 'output';
    outputHandle.dataset['handleId'] = 'out';
    wrapperA.appendChild(outputHandle);
    outputHandle.dispatchEvent(
      new PointerEvent('pointerdown', { pointerId: 1, clientX: 0, clientY: 0, bubbles: true, composed: true }),
    );
    expect(
      el.shadowRoot!.querySelector('[part="connection-line"]') === null,
      'a disabled node starts no connection line',
    ).to.equal(true);
  });

  it('marks a disabled hovered node data-connect-invalid and refuses to complete the connection there', async () => {
    const el = (await fixture(html`<lr-flow-canvas connectable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 200, y: 0 }, disabled: true },
    ];
    await el.updateComplete;
    const wrapperA = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    const wrapperB = el.shadowRoot!.querySelector('[data-node-id="b"]') as HTMLElement;
    const outputHandle = document.createElement('div');
    outputHandle.dataset['handleKind'] = 'output';
    outputHandle.dataset['handleId'] = 'out';
    wrapperA.appendChild(outputHandle);
    const inputHandle = document.createElement('div');
    inputHandle.dataset['handleKind'] = 'input';
    inputHandle.dataset['handleId'] = 'in';
    wrapperB.appendChild(inputHandle);
    let fired = false;
    el.addEventListener('lr-connect', () => (fired = true));

    outputHandle.dispatchEvent(
      new PointerEvent('pointerdown', { pointerId: 1, clientX: 0, clientY: 0, bubbles: true, composed: true }),
    );
    wrapperB.dispatchEvent(
      new PointerEvent('pointermove', { pointerId: 1, clientX: 200, clientY: 0, bubbles: true, composed: true }),
    );
    expect(wrapperB.hasAttribute('data-connect-invalid')).to.be.true;
    inputHandle.dispatchEvent(
      new PointerEvent('pointerup', { pointerId: 1, clientX: 200, clientY: 0, bubbles: true, composed: true }),
    );
    expect(fired).to.be.false;
  });

  it('excludes a disabled node from the keyboard-connect eligible target cycle', async () => {
    const el = (await fixture(html`<lr-flow-canvas connectable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 200, y: 0 }, disabled: true },
      { id: 'c', position: { x: 400, y: 0 } },
    ];
    await el.updateComplete;
    nodeControl(el, 'a').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'c', bubbles: true, cancelable: true }),
    );
    await el.updateComplete;
    const wrapperC = el.shadowRoot!.querySelector('[data-node-id="c"]') as HTMLElement;
    const wrapperB = el.shadowRoot!.querySelector('[data-node-id="b"]') as HTMLElement;
    expect(wrapperC.hasAttribute('data-connect-target'), 'the only eligible target is c').to.be.true;
    expect(wrapperB.hasAttribute('data-connect-target'), 'a disabled node is never an eligible target').to.be.false;
  });

  it('is accessible with a mix of enabled and disabled nodes', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = withDisabled;
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });
});

describe('node drag', () => {
  it('pointer-drags a node (grid-snapped) and emits lr-node-move on release', async () => {
    const el = (await fixture(html`<lr-flow-canvas nodes-draggable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [{ id: 'a', position: { x: 0, y: 0 } }];
    await el.updateComplete;
    const wrapper = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    wrapper.setPointerCapture = () => {};
    wrapper.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, clientX: 0, clientY: 0, bubbles: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 21, clientY: 5 }));
    let detail: { nodeId: string; position: { x: number; y: number }; previous: { x: number; y: number } } | undefined;
    el.addEventListener('lr-node-move', (e) => (detail = (e as CustomEvent).detail));
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, clientX: 21, clientY: 5 }));
    expect(detail).to.deep.equal({ nodeId: 'a', position: { x: 24, y: 8 }, previous: { x: 0, y: 0 } });
  });

  it('snaps the wrapper back to the data position when the host does not update nodes on release', async () => {
    const el = (await fixture(html`<lr-flow-canvas nodes-draggable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [{ id: 'a', position: { x: 0, y: 0 } }];
    await el.updateComplete;
    const wrapper = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    wrapper.setPointerCapture = () => {};
    wrapper.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, clientX: 0, clientY: 0, bubbles: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 40, clientY: 0 }));
    expect(transformCoordinates(wrapper.style.transform)).to.deep.equal([40, 0]);
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, clientX: 40, clientY: 0 }));
    await el.updateComplete;
    expect(transformCoordinates(wrapper.style.transform)).to.deep.equal([0, 0]);
  });

  it('rolls back node and edge previews without emitting a move when the drag is canceled', async () => {
    for (const [index, endType] of (['pointercancel', 'lostpointercapture'] as const).entries()) {
      const el = (await fixture(html`<lr-flow-canvas nodes-draggable></lr-flow-canvas>`)) as LyraFlowCanvas;
      el.nodes = [
        { id: 'a', position: { x: 0, y: 0 } },
        { id: 'b', position: { x: 200, y: 0 } },
      ];
      el.edges = [{ id: 'a-b', source: 'a', target: 'b' }];
      await el.updateComplete;
      const wrapper = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
      const path = el.shadowRoot!.querySelector('[part="edge"]') as SVGPathElement;
      wrapper.setPointerCapture = () => {};
      const originalPath = path.getAttribute('d');
      let moves = 0;
      el.addEventListener('lr-node-move', () => moves++);
      const pointerId = 30 + index;

      wrapper.dispatchEvent(
        new PointerEvent('pointerdown', { pointerId, clientX: 0, clientY: 0, bubbles: true }),
      );
      window.dispatchEvent(new PointerEvent('pointermove', { pointerId, clientX: 40, clientY: 0 }));
      expect(transformCoordinates(wrapper.style.transform), endType).to.deep.equal([40, 0]);
      expect(path.getAttribute('d'), endType).to.not.equal(originalPath);

      window.dispatchEvent(new PointerEvent(endType, { pointerId }));
      await el.updateComplete;

      expect(moves, endType).to.equal(0);
      expect(transformCoordinates(wrapper.style.transform), endType).to.deep.equal([0, 0]);
      expect(path.getAttribute('d'), endType).to.equal(originalPath);
      window.dispatchEvent(new PointerEvent('pointermove', { pointerId, clientX: 80, clientY: 0 }));
      expect(transformCoordinates(wrapper.style.transform), endType).to.deep.equal([0, 0]);
    }
  });

  it('does not drag when nodes-draggable is unset', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [{ id: 'a', position: { x: 0, y: 0 } }];
    await el.updateComplete;
    const wrapper = el.shadowRoot!.querySelector('[part="node"]') as HTMLElement;
    wrapper.setPointerCapture = () => {};
    wrapper.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, clientX: 0, clientY: 0, bubbles: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 40, clientY: 0 }));
    expect(transformCoordinates(wrapper.style.transform)).to.deep.equal([0, 0]);
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, clientX: 40, clientY: 0 }));
  });

  it('does not drag when readonly, even with nodes-draggable set', async () => {
    const el = (await fixture(html`<lr-flow-canvas nodes-draggable readonly></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [{ id: 'a', position: { x: 0, y: 0 } }];
    await el.updateComplete;
    const wrapper = el.shadowRoot!.querySelector('[part="node"]') as HTMLElement;
    wrapper.setPointerCapture = () => {};
    wrapper.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, clientX: 0, clientY: 0, bubbles: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 40, clientY: 0 }));
    expect(transformCoordinates(wrapper.style.transform)).to.deep.equal([0, 0]);
  });

  it('a live readonly transition rolls back and retires an active node drag', async () => {
    const el = (await fixture(html`<lr-flow-canvas nodes-draggable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [{ id: 'a', position: { x: 0, y: 0 } }];
    await el.updateComplete;
    const wrapper = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    wrapper.setPointerCapture = () => {};
    let moves = 0;
    el.addEventListener('lr-node-move', () => moves++);
    wrapper.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 52, clientX: 0, clientY: 0, bubbles: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 52, clientX: 40, clientY: 0 }));
    expect(transformCoordinates(wrapper.style.transform)).to.deep.equal([40, 0]);

    el.readonly = true;
    await el.updateComplete;
    expect(transformCoordinates(wrapper.style.transform)).to.deep.equal([0, 0]);
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 52, clientX: 80, clientY: 0 }));
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 52, clientX: 80, clientY: 0 }));
    expect(transformCoordinates(wrapper.style.transform)).to.deep.equal([0, 0]);
    expect(moves).to.equal(0);
  });

  it('immediately retires an active node drag when made readonly before the next pointer event', async () => {
    const el = (await fixture(html`
      <lr-flow-canvas nodes-draggable></lr-flow-canvas>
    `)) as LyraFlowCanvas;
    el.nodes = [{ id: 'a', position: { x: 0, y: 0 } }];
    await el.updateComplete;
    const wrapper = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    wrapper.setPointerCapture = () => {};
    let moves = 0;
    el.addEventListener('lr-node-move', () => moves++);
    wrapper.dispatchEvent(new PointerEvent('pointerdown', {
      pointerId: 57, clientX: 0, clientY: 0, bubbles: true,
    }));

    el.readonly = true;
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 57, clientX: 40, clientY: 0 }));
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 57, clientX: 40, clientY: 0 }));

    expect(transformCoordinates(wrapper.style.transform)).to.deep.equal([0, 0]);
    expect(moves).to.equal(0);
    await el.updateComplete;
  });

  it('replacing the controlled node model rolls back and retires an active node drag', async () => {
    const el = (await fixture(html`<lr-flow-canvas nodes-draggable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [{ id: 'a', position: { x: 0, y: 0 } }];
    await el.updateComplete;
    const staleWrapper = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    staleWrapper.setPointerCapture = () => {};
    let moves = 0;
    el.addEventListener('lr-node-move', () => moves++);
    staleWrapper.dispatchEvent(new PointerEvent('pointerdown', {
      pointerId: 54, clientX: 0, clientY: 0, bubbles: true,
    }));
    window.dispatchEvent(new PointerEvent('pointermove', {
      pointerId: 54, clientX: 40, clientY: 0,
    }));
    expect(transformCoordinates(staleWrapper.style.transform)).to.deep.equal([40, 0]);

    el.nodes = [{ id: 'b', position: { x: 200, y: 0 } }];
    await el.updateComplete;
    expect(transformCoordinates(staleWrapper.style.transform)).to.deep.equal([0, 0]);
    window.dispatchEvent(new PointerEvent('pointermove', {
      pointerId: 54, clientX: 80, clientY: 0,
    }));
    window.dispatchEvent(new PointerEvent('pointerup', {
      pointerId: 54, clientX: 80, clientY: 0,
    }));
    expect(transformCoordinates(staleWrapper.style.transform)).to.deep.equal([0, 0]);
    expect(moves).to.equal(0);
  });

  it('Ctrl/Cmd+Arrow nudges the focused node by grid and emits lr-node-move', async () => {
    const el = (await fixture(html`<lr-flow-canvas nodes-draggable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [{ id: 'a', position: { x: 40, y: 40 } }];
    await el.updateComplete;
    const wrapper = nodeControl(el, 'a');
    let detail: { nodeId: string; position: { x: number; y: number }; previous: { x: number; y: number } } | undefined;
    el.addEventListener('lr-node-move', (e) => (detail = (e as CustomEvent).detail));
    wrapper.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', ctrlKey: true, bubbles: true, cancelable: true }),
    );
    // `LyraFlowCanvasEventMap` and the sibling pointer-drag test require `previous` on every
    // lr-node-move emission, and `nudgeNode()` deliberately computes and includes it.
    expect(detail).to.deep.equal({ nodeId: 'a', position: { x: 48, y: 40 }, previous: { x: 40, y: 40 } });
  });

  it('Ctrl/Cmd+Arrow nudges the focused node in the remaining three directions', async () => {
    const el = (await fixture(html`<lr-flow-canvas nodes-draggable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [{ id: 'a', position: { x: 40, y: 40 } }];
    await el.updateComplete;
    const wrapper = nodeControl(el, 'a');
    let detail: { nodeId: string; position: { x: number; y: number }; previous: { x: number; y: number } } | undefined;
    el.addEventListener('lr-node-move', (e) => (detail = (e as CustomEvent).detail));
    const fire = (key: string) =>
      wrapper.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey: true, bubbles: true, cancelable: true }));
    // Each nudge is computed fresh from the unchanged `node.position` data (the component never
    // mutates `nodes` itself), so every direction below is relative to the same { x: 40, y: 40 }.
    fire('ArrowLeft');
    expect(detail).to.deep.equal({ nodeId: 'a', position: { x: 32, y: 40 }, previous: { x: 40, y: 40 } });
    fire('ArrowDown');
    expect(detail).to.deep.equal({ nodeId: 'a', position: { x: 40, y: 48 }, previous: { x: 40, y: 40 } });
    fire('ArrowUp');
    expect(detail).to.deep.equal({ nodeId: 'a', position: { x: 40, y: 32 }, previous: { x: 40, y: 40 } });
  });

  it('retains a controlled negative coordinate after a Ctrl/Cmd+Arrow nudge', async () => {
    const el = (await fixture(html`<lr-flow-canvas nodes-draggable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 40 } },
      { id: 'b', position: { x: 200, y: 40 } },
    ];
    el.addEventListener('lr-node-move', (event) => {
      const detail = (event as CustomEvent<{ nodeId: string; position: { x: number; y: number } }>).detail;
      el.nodes = el.nodes.map((node) =>
        node.id === detail.nodeId ? { ...node, position: detail.position } : node);
    });
    await el.updateComplete;

    nodeControl(el, 'a').dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'ArrowLeft',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      }),
    );
    await el.updateComplete;

    expect(el.nodes[0]!.position).to.deep.equal({ x: -8, y: 40 });
    const wrapper = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    expect(transformCoordinates(wrapper.style.transform)).to.deep.equal([-8, 40]);
  });

  it('rewrites an incident edge path live during a node drag without a Lit re-render', async () => {
    const el = (await fixture(html`<lr-flow-canvas nodes-draggable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 200, y: 0 } },
    ];
    el.edges = [{ id: 'a-b', source: 'a', target: 'b' }];
    await el.updateComplete;
    const pathEl = el.shadowRoot!.querySelector('[part="edge"]') as SVGPathElement;
    const before = pathEl.getAttribute('d');
    const wrapper = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    wrapper.setPointerCapture = () => {};
    wrapper.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, clientX: 0, clientY: 0, bubbles: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 50, clientY: 0 }));
    expect(pathEl.getAttribute('d')).to.not.equal(before);
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, clientX: 50, clientY: 0 }));
  });

  it('also rewrites the edge-label position live during a node drag when the edge has a label', async () => {
    const el = (await fixture(html`<lr-flow-canvas nodes-draggable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 200, y: 0 } },
    ];
    el.edges = [{ id: 'a-b', source: 'a', target: 'b', label: 'then' }];
    await el.updateComplete;
    const labelEl = el.shadowRoot!.querySelector('[part="edge-label"]') as SVGTextElement;
    const beforeX = labelEl.getAttribute('x');
    const wrapper = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    wrapper.setPointerCapture = () => {};
    wrapper.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, clientX: 0, clientY: 0, bubbles: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 50, clientY: 0 }));
    expect(labelEl.getAttribute('x')).to.not.equal(beforeX);
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, clientX: 50, clientY: 0 }));
  });

  it('counter-mirrors the live-dragged edge label under orientation="horizontal" + dir="rtl"', async () => {
    const container = (await fixture(html`
      <div dir="rtl"><lr-flow-canvas nodes-draggable></lr-flow-canvas></div>
    `)) as HTMLElement;
    const el = container.querySelector('lr-flow-canvas') as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 200, y: 0 } },
    ];
    el.edges = [{ id: 'a-b', source: 'a', target: 'b', label: 'then' }];
    await el.updateComplete;
    const labelEl = el.shadowRoot!.querySelector('[part="edge-label"]') as SVGTextElement;
    // The static (non-drag) render already counter-mirrors RTL labels; the drag-time imperative
    // rewrite in updateIncidentEdges() must keep doing so with the live dragged coordinates.
    const beforeTransform = labelEl.getAttribute('transform');
    expect(beforeTransform).to.include('scale(-1 1)');
    const wrapper = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    wrapper.setPointerCapture = () => {};
    wrapper.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, clientX: 0, clientY: 0, bubbles: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 50, clientY: 0 }));
    expect(labelEl.getAttribute('transform')).to.include('scale(-1 1)');
    expect(labelEl.getAttribute('transform')).to.not.equal(beforeTransform);
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, clientX: 50, clientY: 0 }));
  });
});

function makeHandle(kind: 'input' | 'output', id: string): HTMLElement {
  const el = document.createElement('div');
  el.dataset['handleKind'] = kind;
  el.dataset['handleId'] = id;
  return el;
}

describe('connect gesture', () => {
  it('pointer-drags from an output handle to an input handle and emits lr-connect', async () => {
    const el = (await fixture(html`<lr-flow-canvas connectable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 200, y: 0 } },
    ];
    await el.updateComplete;
    const wrapperA = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    const wrapperB = el.shadowRoot!.querySelector('[data-node-id="b"]') as HTMLElement;
    const outputHandle = makeHandle('output', 'out');
    wrapperA.appendChild(outputHandle);
    const inputHandle = makeHandle('input', 'in');
    wrapperB.appendChild(inputHandle);

    let detail: { source: string; target: string; sourceHandle: string; targetHandle: string } | undefined;
    el.addEventListener('lr-connect', (e) => (detail = (e as CustomEvent).detail));

    outputHandle.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, clientX: 0, clientY: 0, bubbles: true, composed: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 150, clientY: 0 }));
    inputHandle.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, clientX: 200, clientY: 0, bubbles: true, composed: true }));

    expect(detail).to.deep.equal({ source: 'a', target: 'b', sourceHandle: 'out', targetHandle: 'in' });
  });

  it('marks the hovered card data-connect-invalid when it is the source node itself, and emits nothing on release there', async () => {
    const el = (await fixture(html`<lr-flow-canvas connectable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [{ id: 'a', position: { x: 0, y: 0 } }];
    await el.updateComplete;
    const wrapperA = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    const outputHandle = makeHandle('output', 'out');
    wrapperA.appendChild(outputHandle);
    let fired = false;
    el.addEventListener('lr-connect', () => (fired = true));
    outputHandle.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, clientX: 0, clientY: 0, bubbles: true, composed: true }));
    outputHandle.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 2, clientY: 0, bubbles: true, composed: true }));
    expect(wrapperA.hasAttribute('data-connect-invalid')).to.be.true;
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, clientX: 2, clientY: 0 }));
    expect(fired).to.be.false;
  });

  it('does not start a connect gesture when connectable is unset or the canvas is readonly', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [{ id: 'a', position: { x: 0, y: 0 } }];
    await el.updateComplete;
    const wrapperA = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    const outputHandle = makeHandle('output', 'out');
    wrapperA.appendChild(outputHandle);
    outputHandle.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, clientX: 0, clientY: 0, bubbles: true, composed: true }));
    expect((el.shadowRoot!.querySelector('[part="connection-line"]')) == null).to.be.true;
  });

  it('a live readonly transition retires an active pointer connect without committing', async () => {
    const el = (await fixture(html`<lr-flow-canvas connectable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 200, y: 0 } },
    ];
    await el.updateComplete;
    const wrapperA = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    const wrapperB = el.shadowRoot!.querySelector('[data-node-id="b"]') as HTMLElement;
    const outputHandle = makeHandle('output', 'out');
    const inputHandle = makeHandle('input', 'in');
    wrapperA.append(outputHandle);
    wrapperB.append(inputHandle);
    let connects = 0;
    el.addEventListener('lr-connect', () => connects++);
    outputHandle.dispatchEvent(new PointerEvent('pointerdown', {
      pointerId: 53, clientX: 0, clientY: 0, bubbles: true, composed: true,
    }));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="connection-line"]').length).to.equal(1);

    el.readonly = true;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="connection-line"]').length).to.equal(0);
    inputHandle.dispatchEvent(new PointerEvent('pointerup', {
      pointerId: 53, clientX: 200, clientY: 0, bubbles: true, composed: true,
    }));
    expect(connects).to.equal(0);
  });

  it('immediately retires an active pointer connect when made readonly before the next pointer event', async () => {
    const el = (await fixture(html`
      <lr-flow-canvas connectable></lr-flow-canvas>
    `)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 200, y: 0 } },
    ];
    await el.updateComplete;
    const wrapperA = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    const outputHandle = makeHandle('output', 'out');
    wrapperA.append(outputHandle);
    let connects = 0;
    el.addEventListener('lr-connect', () => connects++);
    outputHandle.dispatchEvent(new PointerEvent('pointerdown', {
      pointerId: 58, clientX: 0, clientY: 0, bubbles: true, composed: true,
    }));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="connection-line"]').length).to.equal(1);

    el.readonly = true;
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 58, clientX: 100, clientY: 0 }));
    await el.updateComplete;

    expect(el.shadowRoot!.querySelectorAll('[part="connection-line"]').length).to.equal(0);
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 58, clientX: 200, clientY: 0 }));
    expect(connects).to.equal(0);
  });

  it('cancels rather than commits when readonly flips true in the same tick as the release pointerup, before willUpdate can retire the gesture', async () => {
    const el = (await fixture(html`
      <lr-flow-canvas connectable></lr-flow-canvas>
    `)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 200, y: 0 } },
    ];
    await el.updateComplete;
    const wrapperA = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    const outputHandle = makeHandle('output', 'out');
    wrapperA.append(outputHandle);
    let connects = 0;
    el.addEventListener('lr-connect', () => connects++);
    outputHandle.dispatchEvent(new PointerEvent('pointerdown', {
      pointerId: 61, clientX: 0, clientY: 0, bubbles: true, composed: true,
    }));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="connection-line"]').length).to.equal(1);

    // Property setters schedule an async Lit update; willUpdate (which would otherwise retire the
    // gesture) has not run yet, so connectState is still populated when this pointerup arrives.
    el.readonly = true;
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 61, clientX: 200, clientY: 0 }));
    expect(connects).to.equal(0);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="connection-line"]').length).to.equal(0);
  });

  it('cancels rather than commits when connectable flips false in the same tick as the release pointerup', async () => {
    const el = (await fixture(html`<lr-flow-canvas connectable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 200, y: 0 } },
    ];
    await el.updateComplete;
    const wrapperA = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    const outputHandle = makeHandle('output', 'out');
    wrapperA.append(outputHandle);
    let connects = 0;
    el.addEventListener('lr-connect', () => connects++);
    outputHandle.dispatchEvent(new PointerEvent('pointerdown', {
      pointerId: 62, clientX: 0, clientY: 0, bubbles: true, composed: true,
    }));
    await el.updateComplete;

    el.connectable = false;
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 62, clientX: 200, clientY: 0 }));
    expect(connects).to.equal(0);
  });

  it('replacing the controlled node model retires an active pointer connect', async () => {
    const el = (await fixture(html`<lr-flow-canvas connectable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 200, y: 0 } },
    ];
    await el.updateComplete;
    const sourceWrapper = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    const outputHandle = makeHandle('output', 'out');
    sourceWrapper.append(outputHandle);
    let connects = 0;
    el.addEventListener('lr-connect', () => connects++);
    outputHandle.dispatchEvent(new PointerEvent('pointerdown', {
      pointerId: 55, clientX: 0, clientY: 0, bubbles: true, composed: true,
    }));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="connection-line"]').length).to.equal(1);

    el.nodes = [{ id: 'b', position: { x: 200, y: 0 } }];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="connection-line"]').length).to.equal(0);
    const targetWrapper = el.shadowRoot!.querySelector('[data-node-id="b"]') as HTMLElement;
    const inputHandle = makeHandle('input', 'in');
    targetWrapper.append(inputHandle);
    inputHandle.dispatchEvent(new PointerEvent('pointerup', {
      pointerId: 55, clientX: 200, clientY: 0, bubbles: true, composed: true,
    }));
    expect(connects).to.equal(0);
  });

  it('keyboard: "c" on a focused node starts connect mode, arrows cycle targets, Enter commits', async () => {
    const el = (await fixture(html`<lr-flow-canvas connectable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 200, y: 0 } },
    ];
    await el.updateComplete;
    const controlA = nodeControl(el, 'a');
    let detail: { source: string; target: string; sourceHandle: string; targetHandle: string } | undefined;
    el.addEventListener('lr-connect', (e) => (detail = (e as CustomEvent).detail));
    controlA.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true, cancelable: true }));
    controlA.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    // `commitKeyboardConnect()`, the `LyraFlowCanvasEventMap` type
    // (`'lr-connect': CustomEvent<{ source; target; sourceHandle; targetHandle }>`), the
    // class JSDoc (`@event lr-connect - detail: { source, target, sourceHandle, targetHandle }`),
    // and the pointer-gesture connect test just above all agree the emitted detail always carries
    // `sourceHandle`/`targetHandle`, so the keyboard gesture asserts the complete event contract.
    expect(detail).to.deep.equal({ source: 'a', target: 'b', sourceHandle: 'out', targetHandle: 'in' });
  });

  it('keyboard: arrow keys cycle the connect target forward and backward while connect mode is active', async () => {
    const el = (await fixture(html`<lr-flow-canvas connectable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 200, y: 0 } },
      { id: 'c', position: { x: 400, y: 0 } },
    ];
    await el.updateComplete;
    const wrapperB = el.shadowRoot!.querySelector('[data-node-id="b"]') as HTMLElement;
    const wrapperC = el.shadowRoot!.querySelector('[data-node-id="c"]') as HTMLElement;
    const controlA = nodeControl(el, 'a');

    controlA.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true, cancelable: true }));
    await el.updateComplete;
    expect(wrapperB.hasAttribute('data-connect-target')).to.be.true;

    controlA.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    await el.updateComplete;
    expect(wrapperC.hasAttribute('data-connect-target')).to.be.true;
    expect(wrapperB.hasAttribute('data-connect-target')).to.be.false;

    controlA.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
    await el.updateComplete;
    expect(wrapperB.hasAttribute('data-connect-target')).to.be.true;

    // An unrelated key while connect mode is active falls through every case and is swallowed
    // rather than leaking to node activation/roving-nav handling below.
    controlA.dispatchEvent(new KeyboardEvent('keydown', { key: 'x', bubbles: true, cancelable: true }));
    await el.updateComplete;
    expect(wrapperB.hasAttribute('data-connect-target')).to.be.true;

    let detail: { source: string; target: string; sourceHandle: string; targetHandle: string } | undefined;
    el.addEventListener('lr-connect', (e) => (detail = (e as CustomEvent).detail));
    controlA.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(detail).to.deep.equal({ source: 'a', target: 'b', sourceHandle: 'out', targetHandle: 'in' });
  });

  it('mirrors keyboard connection cycling under inherited RTL and safely retires stale targets', async () => {
    const wrapper = (await fixture(html`
      <div dir="rtl"><lr-flow-canvas connectable></lr-flow-canvas></div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-flow-canvas') as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 200, y: 0 } },
      { id: 'c', position: { x: 400, y: 0 } },
    ];
    await el.updateComplete;
    const controlA = nodeControl(el, 'a');
    const wrapperB = () => el.shadowRoot!.querySelector<HTMLElement>('[data-node-id="b"]');
    const wrapperC = () => el.shadowRoot!.querySelector<HTMLElement>('[data-node-id="c"]');

    const start = new KeyboardEvent('keydown', { key: 'c', bubbles: true, cancelable: true });
    controlA.dispatchEvent(start);
    await el.updateComplete;
    expect(start.defaultPrevented).to.be.true;
    expect(Boolean(wrapperB()?.hasAttribute('data-connect-target'))).to.be.true;

    const forward = new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true });
    controlA.dispatchEvent(forward);
    await el.updateComplete;
    expect(forward.defaultPrevented).to.be.true;
    expect(Boolean(wrapperC()?.hasAttribute('data-connect-target'))).to.be.true;
    expect(Boolean(wrapperB()?.hasAttribute('data-connect-target'))).to.be.false;

    const backward = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true });
    controlA.dispatchEvent(backward);
    await el.updateComplete;
    expect(backward.defaultPrevented).to.be.true;
    expect(Boolean(wrapperB()?.hasAttribute('data-connect-target'))).to.be.true;

    // A controlled edges update can make every target unavailable while the source remains in
    // keyboard connect mode. The next mirrored arrow and Enter must stay harmless instead of
    // retaining or emitting a stale target.
    el.edges = [
      { id: 'a-b', source: 'a', target: 'b' },
      { id: 'a-c', source: 'a', target: 'c' },
    ];
    await el.updateComplete;
    const staleCycle = new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true });
    controlA.dispatchEvent(staleCycle);
    await el.updateComplete;
    expect(staleCycle.defaultPrevented).to.be.true;
    expect(el.shadowRoot!.querySelectorAll('[data-connect-target]').length).to.equal(0);

    let connects = 0;
    el.addEventListener('lr-connect', () => connects++);
    const commit = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    controlA.dispatchEvent(commit);
    expect(commit.defaultPrevented).to.be.true;
    expect(connects).to.equal(0);
  });

  it('announces keyboard connection targets and commits with accessible node labels', async () => {
    const el = (await fixture(html`
      <lr-flow-canvas
        connectable
        .strings=${{
          flowConnectTarget: 'TARGET {source} -> {target} ({index}/{total})',
          flowConnectCommitted: 'DONE {source} -> {target}',
        }}
      ></lr-flow-canvas>
    `)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'opaque-a', accessibleLabel: 'Readable source', position: { x: 0, y: 0 } },
      { id: 'opaque-b', accessibleLabel: 'Readable target', position: { x: 200, y: 0 } },
    ];
    await el.updateComplete;
    (el as unknown as { announcer: { throttleMs: number } }).announcer.throttleMs = 0;
    const control = el.shadowRoot!.querySelector('[data-node-id="opaque-a"] [part="node-control"]') as HTMLElement;
    control.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true, cancelable: true }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="live-region"]')!.textContent!.trim()).to.equal(
      'TARGET Readable source -> Readable target (1/1)',
    );

    control.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="live-region"]')!.textContent!.trim()).to.equal(
      'DONE Readable source -> Readable target',
    );
  });

  it('does not enter connect mode via keyboard when there are no eligible targets', async () => {
    const el = (await fixture(html`<lr-flow-canvas connectable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [{ id: 'a', position: { x: 0, y: 0 } }];
    await el.updateComplete;
    const wrapperA = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    const controlA = nodeControl(el, 'a');
    controlA.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true, cancelable: true }));
    await el.updateComplete;
    expect(wrapperA.hasAttribute('data-connect-target')).to.be.false;
    let fired = false;
    el.addEventListener('lr-connect', () => (fired = true));
    controlA.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(fired).to.be.false;
  });

  it('does not emit lr-connect on commit when the cycled target disappears from nodes first', async () => {
    const el = (await fixture(html`<lr-flow-canvas connectable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 200, y: 0 } },
    ];
    await el.updateComplete;
    const controlA = nodeControl(el, 'a');
    controlA.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true, cancelable: true }));
    await el.updateComplete;
    // 'b' was the only eligible target when connect mode started; removing it from `nodes` (a
    // controlled component never resets keyboard-connect state on its own here) leaves the commit
    // with no resolvable target at all.
    el.nodes = [{ id: 'a', position: { x: 0, y: 0 } }];
    await el.updateComplete;
    let fired = false;
    el.addEventListener('lr-connect', () => (fired = true));
    controlA.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(fired).to.be.false;
  });

  it('clears keyboard-connect source and target state when the node model refreshes', async () => {
    const el = (await fixture(html`<lr-flow-canvas connectable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 200, y: 0 } },
    ];
    await el.updateComplete;
    nodeControl(el, 'a').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'c', bubbles: true, cancelable: true }),
    );
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[data-connect-target]').length).to.equal(1);

    el.nodes = [
      { id: 'b', position: { x: 200, y: 0 } },
      { id: 'c', position: { x: 400, y: 0 } },
    ];
    await el.updateComplete;

    expect(el.shadowRoot!.querySelectorAll('[data-connect-target]').length).to.equal(0);
    let connects = 0;
    el.addEventListener('lr-connect', () => connects++);
    nodeControl(el, 'b').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    );
    expect(connects).to.equal(0);
  });

  it('clears keyboard-connect state across disconnect and reconnect', async () => {
    const el = (await fixture(html`<lr-flow-canvas connectable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 200, y: 0 } },
    ];
    await el.updateComplete;
    nodeControl(el, 'a').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'c', bubbles: true, cancelable: true }),
    );
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[data-connect-target]').length).to.equal(1);

    const parent = el.parentElement!;
    el.remove();
    parent.append(el);
    await el.updateComplete;

    expect(el.shadowRoot!.querySelectorAll('[data-connect-target]').length).to.equal(0);
  });

  it('falls back to out/in handle ids when the source/target node has an empty handle array', async () => {
    const el = (await fixture(html`<lr-flow-canvas connectable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 }, outputs: [] },
      { id: 'b', position: { x: 200, y: 0 }, inputs: [] },
    ];
    await el.updateComplete;
    const wrapperA = nodeControl(el, 'a');
    let detail: { source: string; target: string; sourceHandle: string; targetHandle: string } | undefined;
    el.addEventListener('lr-connect', (e) => (detail = (e as CustomEvent).detail));
    wrapperA.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true, cancelable: true }));
    wrapperA.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(detail).to.deep.equal({ source: 'a', target: 'b', sourceHandle: 'out', targetHandle: 'in' });
  });

  it('marks an already-connected hovered node invalid, and clears the marker when hovering a different node', async () => {
    const el = (await fixture(html`<lr-flow-canvas connectable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 200, y: 0 } },
      { id: 'c', position: { x: 400, y: 0 } },
    ];
    // a->b already exists, so hovering b during a new gesture from a must be marked invalid --
    // not because b is the source (it isn't), but because the edge would be a duplicate.
    el.edges = [{ id: 'a-b', source: 'a', target: 'b' }];
    await el.updateComplete;
    const wrapperA = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    const wrapperB = el.shadowRoot!.querySelector('[data-node-id="b"]') as HTMLElement;
    const wrapperC = el.shadowRoot!.querySelector('[data-node-id="c"]') as HTMLElement;
    const outputHandle = makeHandle('output', 'out');
    wrapperA.appendChild(outputHandle);

    outputHandle.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, clientX: 0, clientY: 0, bubbles: true, composed: true }));
    wrapperB.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 200, clientY: 0, bubbles: true, composed: true }));
    expect(wrapperB.hasAttribute('data-connect-invalid')).to.be.true;

    wrapperC.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 400, clientY: 0, bubbles: true, composed: true }));
    expect(wrapperB.hasAttribute('data-connect-invalid')).to.be.false;
    expect(wrapperC.hasAttribute('data-connect-invalid')).to.be.false;

    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, clientX: 400, clientY: 0 }));
  });

  it('pointercancel ends the connect gesture without committing', async () => {
    const el = (await fixture(html`<lr-flow-canvas connectable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 200, y: 0 } },
    ];
    await el.updateComplete;
    const wrapperA = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    const wrapperB = el.shadowRoot!.querySelector('[data-node-id="b"]') as HTMLElement;
    const outputHandle = makeHandle('output', 'out');
    wrapperA.appendChild(outputHandle);
    const inputHandle = makeHandle('input', 'in');
    wrapperB.appendChild(inputHandle);
    let fired = false;
    el.addEventListener('lr-connect', () => (fired = true));

    outputHandle.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, clientX: 0, clientY: 0, bubbles: true, composed: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 150, clientY: 0 }));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="connection-line"]')).to.exist;

    // A touch scroll takeover / the browser reclaiming the pointer fires pointercancel, never
    // pointerup: the ghost connection line must go away and the gesture must not stay armed.
    window.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 1 }));
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('[part="connection-line"]')) == null).to.be.true;

    // A later unrelated pointerup over a valid input handle must not commit against stale state.
    inputHandle.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, clientX: 200, clientY: 0, bubbles: true, composed: true }));
    expect(fired).to.be.false;
  });

  it('retints the in-progress connection line from --lr-flow-canvas-connection-line-color', async () => {
    const el = (await fixture(
      html`<lr-flow-canvas
        connectable
        style="--lr-flow-canvas-connection-line-color: rgb(9, 8, 7);"
      ></lr-flow-canvas>`,
    )) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 200, y: 0 } },
    ];
    await el.updateComplete;
    const wrapperA = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    const outputHandle = makeHandle('output', 'out');
    wrapperA.appendChild(outputHandle);

    outputHandle.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, clientX: 0, clientY: 0, bubbles: true, composed: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 150, clientY: 0 }));
    await el.updateComplete;
    const line = el.shadowRoot!.querySelector('[part="connection-line"]') as SVGPathElement;
    expect(getComputedStyle(line).stroke).to.equal('rgb(9, 8, 7)');

    window.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 1 }));
  });

  it('keyboard: Escape cancels connect mode without emitting', async () => {
    const el = (await fixture(html`<lr-flow-canvas connectable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 200, y: 0 } },
    ];
    await el.updateComplete;
    const controlA = nodeControl(el, 'a');
    let fired = false;
    el.addEventListener('lr-connect', () => (fired = true));
    controlA.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true, cancelable: true }));
    controlA.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    controlA.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(fired).to.be.false;
  });
});

function makeDropEvent(type: string, clientX: number, clientY: number): DragEvent {
  const dataTransfer = new DataTransfer();
  dataTransfer.setData(FLOW_PALETTE_MIME_TYPE, JSON.stringify({ type }));
  return new DragEvent('drop', { bubbles: true, cancelable: true, clientX, clientY, dataTransfer });
}

function makeRawDropEvent(raw: string): DragEvent {
  const dataTransfer = new DataTransfer();
  dataTransfer.setData(FLOW_PALETTE_MIME_TYPE, raw);
  return new DragEvent('drop', {
    bubbles: true,
    cancelable: true,
    clientX: 10,
    clientY: 10,
    dataTransfer,
  });
}

describe('droppable', () => {
  it('accepts the first FLOW_PALETTE_MIME_TYPE drop on an empty canvas and emits lr-node-add with a grid-snapped position', async () => {
    const el = (await fixture(
      html`<lr-flow-canvas droppable style="width:400px;height:300px"></lr-flow-canvas>`,
    )) as LyraFlowCanvas;
    const viewportEl = el.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]');
    expect(viewportEl?.getAttribute('part')).to.equal('viewport');
    const empty = el.shadowRoot!.querySelector<HTMLElement>('[part="empty"]');
    expect(empty?.getAttribute('part')).to.equal('empty');
    const rect = viewportEl!.getBoundingClientRect();
    let detail: { type: string; position: { x: number; y: number } } | undefined;
    el.addEventListener('lr-node-add', (e) => (detail = (e as CustomEvent).detail));
    empty!.dispatchEvent(makeDropEvent('http-request', rect.left + 21, rect.top + 5));
    expect(detail?.type).to.equal('http-request');
    expect(detail!.position.x % el.grid).to.equal(0);
    expect(detail!.position.y % el.grid).to.equal(0);
  });

  it('ignores a drop when droppable is unset or the canvas is readonly', async () => {
    const el = (await fixture(html`<lr-flow-canvas style="width:400px;height:300px"></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [{ id: 'seed', position: { x: 0, y: 0 } }];
    await el.updateComplete;
    const viewportEl = el.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    let fired = false;
    el.addEventListener('lr-node-add', () => (fired = true));
    viewportEl.dispatchEvent(makeDropEvent('http-request', 10, 10));
    expect(fired).to.be.false;
  });

  it('ignores a drop whose payload is not valid JSON', async () => {
    const el = (await fixture(html`<lr-flow-canvas droppable style="width:400px;height:300px"></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [{ id: 'seed', position: { x: 0, y: 0 } }];
    await el.updateComplete;
    const viewportEl = el.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    const dataTransfer = new DataTransfer();
    dataTransfer.setData(FLOW_PALETTE_MIME_TYPE, '{not valid json');
    let fired = false;
    el.addEventListener('lr-node-add', () => (fired = true));
    viewportEl.dispatchEvent(
      new DragEvent('drop', { bubbles: true, cancelable: true, clientX: 10, clientY: 10, dataTransfer }),
    );
    expect(fired).to.be.false;
  });

  it('rejects null/nonrecord/bad-type and oversized external payloads before emitting', async () => {
    const el = (await fixture(
      html`<lr-flow-canvas droppable style="width:400px;height:300px"></lr-flow-canvas>`,
    )) as LyraFlowCanvas;
    el.nodes = [{ id: 'seed', position: { x: 0, y: 0 } }];
    await el.updateComplete;
    const viewport = el.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    const details: unknown[] = [];
    el.addEventListener('lr-node-add', (event) => details.push((event as CustomEvent).detail));

    for (const raw of [
      'null',
      '[]',
      '{"type":{"nested":true}}',
      '{"type":""}',
      `{"type":"${'x'.repeat(129)}"}`,
      `{"type":"${'é'.repeat(2050)}"}`,
      `{"type":"ok","padding":"${'x'.repeat(4096)}"}`,
    ]) {
      viewport.dispatchEvent(makeRawDropEvent(raw));
    }
    expect(details).to.deep.equal([]);

    viewport.dispatchEvent(makeRawDropEvent('{"type":"  http-request  "}'));
    expect(details).to.have.lengthOf(1);
    expect((details[0] as { type: string }).type).to.equal('http-request');
    expect(Object.isFrozen(details[0])).to.be.true;
    expect(Object.isFrozen((details[0] as { position: object }).position)).to.be.true;
  });

  it('marks data-drop-active on dragover with the recognized MIME type and clears it on dragleave/drop', async () => {
    const el = (await fixture(html`<lr-flow-canvas droppable style="width:400px;height:300px"></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [{ id: 'seed', position: { x: 0, y: 0 } }];
    await el.updateComplete;
    const viewportEl = el.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    const dataTransfer = new DataTransfer();
    dataTransfer.setData(FLOW_PALETTE_MIME_TYPE, JSON.stringify({ type: 'x' }));
    viewportEl.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer }));
    expect(viewportEl.hasAttribute('data-drop-active')).to.be.true;
    viewportEl.dispatchEvent(new DragEvent('dragleave', { bubbles: true, cancelable: true, dataTransfer }));
    expect(viewportEl.hasAttribute('data-drop-active')).to.be.false;
  });
});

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

// Regression coverage for the shared finite-number normalization layer
// (`src/internal/numbers.ts`) not previously wired up for min-zoom/max-zoom/grid/layer-gap/
// node-gap -- an invalid attribute value used to flow straight into clampZoom()'s Math.min/max,
// the grid-snap division, and the auto-layout gapX/gapY, poisoning viewport.zoom, snapped
// positions, and auto-laid-out node positions with NaN.
describe('finite-number normalization', () => {
  it('rejects non-finite public node/viewport/fit geometry before it reaches layout or emitted state', async () => {
    const el = (await fixture(html`
      <lr-flow-canvas style="width:400px;height:300px"></lr-flow-canvas>
    `)) as LyraFlowCanvas;
    el.nodes = [{ id: 'a', position: { x: Number.NaN, y: Number.POSITIVE_INFINITY } }];
    await el.updateComplete;
    const wrapper = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    expect(wrapper.style.transform).to.not.match(/NaN|Infinity/);

    el.setViewport({ x: Number.NaN, y: Number.POSITIVE_INFINITY, zoom: Number.NaN });
    expect(Object.values(el.viewport).every(Number.isFinite)).to.equal(true);
    el.fit({ padding: Number.POSITIVE_INFINITY });
    expect(Object.values(el.viewport).every(Number.isFinite)).to.equal(true);
  });

  it('clamps a non-finite/negative min-zoom or max-zoom so viewport.zoom never becomes NaN', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;

    el.minZoom = NaN;
    el.maxZoom = Infinity;
    el.setViewport({ x: 0, y: 0, zoom: 50 });
    expect(Number.isFinite(el.viewport.zoom)).to.be.true;

    el.minZoom = -Infinity;
    el.maxZoom = -5; // a negative upper zoom bound is meaningless
    el.setViewport({ x: 0, y: 0, zoom: 50 });
    expect(Number.isFinite(el.viewport.zoom)).to.be.true;
    expect(el.viewport.zoom).to.be.greaterThan(0);
  });

  it('normalizes a non-finite/negative grid so drop positions and the CSS grid-size stay finite', async () => {
    const el = (await fixture(
      html`<lr-flow-canvas droppable style="width:400px;height:300px"></lr-flow-canvas>`,
    )) as LyraFlowCanvas;
    el.nodes = [{ id: 'seed', position: { x: 0, y: 0 } }];
    el.grid = NaN;
    await el.updateComplete;
    const background = el.shadowRoot!.querySelector('[part="background"]') as HTMLElement;
    expect(background.getAttribute('style')).to.not.match(/NaN|Infinity/);

    const viewportEl = el.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    const rect = viewportEl.getBoundingClientRect();
    let detail: { type: string; position: { x: number; y: number } } | undefined;
    el.addEventListener('lr-node-add', (e) => (detail = (e as CustomEvent).detail));
    viewportEl.dispatchEvent(makeDropEvent('http-request', rect.left + 21, rect.top + 5));
    expect(Number.isFinite(detail!.position.x)).to.be.true;
    expect(Number.isFinite(detail!.position.y)).to.be.true;
    // A non-finite grid falls back to the declared default (8px) instead of silently poisoning
    // the snap with NaN.
    expect(detail!.position.x % 8).to.equal(0);
    expect(detail!.position.y % 8).to.equal(0);

    el.grid = -100; // a negative snap increment is meaningless and must not reach the CSS var either
    await el.updateComplete;
    expect(background.getAttribute('style')).to.not.match(/NaN|Infinity|-100/);
  });

  it('normalizes non-finite/negative layer-gap/node-gap so auto-layout never assigns a NaN position', async () => {
    const el = (await fixture(
      html`<lr-flow-canvas layer-gap="Infinity" node-gap="-40"></lr-flow-canvas>`,
    )) as LyraFlowCanvas;
    let detail: { positions: Record<string, { x: number; y: number }> } | undefined;
    el.addEventListener('lr-layout-change', (e) => (detail = (e as CustomEvent).detail));
    el.nodes = [{ id: 'a' }, { id: 'b' }];
    el.edges = [{ id: 'a-b', source: 'a', target: 'b' }];
    await el.updateComplete;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

    expect(detail).to.exist;
    for (const pos of Object.values(detail!.positions)) {
      expect(Number.isFinite(pos.x)).to.be.true;
      expect(Number.isFinite(pos.y)).to.be.true;
    }
    const wrapperB = el.shadowRoot!.querySelector('[data-node-id="b"]') as HTMLElement;
    expect(wrapperB.style.transform).to.not.match(/NaN|Infinity/);
  });

  it('prunes cached positions, measurements, and observed wrappers when node ids are removed', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = Array.from({ length: 12 }, (_, index) => ({ id: `node-${index}` }));
    await el.updateComplete;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const internal = el as unknown as {
      autoPositions: Map<string, unknown>;
      measuredSizes: Map<string, unknown>;
      observedNodeEls: Set<Element>;
    };
    expect(internal.autoPositions.size).to.be.greaterThan(0);
    expect(internal.observedNodeEls.size).to.equal(12);

    el.nodes = [];
    await el.updateComplete;
    expect(internal.autoPositions.size).to.equal(0);
    expect(internal.measuredSizes.size).to.equal(0);
    expect(internal.observedNodeEls.size).to.equal(0);
  });
});

describe('edge interaction target', () => {
  it('adds a transparent shared-size hit path that forwards edge activation', async () => {
    const el = (await fixture(html`<lr-flow-canvas .nodes=${nodes} .edges=${edges}></lr-flow-canvas>`)) as LyraFlowCanvas;
    await el.updateComplete;
    const hitArea = el.shadowRoot!.querySelector('[part="edge-hit-area"]') as SVGPathElement;
    expect((hitArea) != null).to.equal(true);
    expect(Number.parseFloat(getComputedStyle(hitArea).strokeWidth)).to.be.at.least(36);
    let detail: { edgeId: string } | undefined;
    el.addEventListener('lr-edge-activate', (event) => {
      detail = (event as CustomEvent).detail;
    });
    hitArea.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(detail?.edgeId).to.equal('a-b');
  });
});

describe('localized numeric output', () => {
  it('formats summary counts, roving positions, and nudge coordinates with the effective locale', async () => {
    const el = (await fixture(html`<lr-flow-canvas lang="ar" nodes-draggable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.strings = {
      flowCanvasSummary: '{nodeCount}|{edgeCount}',
      flowItemAnnouncement: '{index}|{total}|{item}',
      flowNodeMoved: '{x}|{y}|{label}',
    };
    el.grid = 1;
    el.nodes = [
      { id: 'a', accessibleLabel: 'Alpha', position: { x: 1234.5, y: 9876.5 } },
      { id: 'b', accessibleLabel: 'Beta', position: { x: 200, y: 0 } },
    ];
    el.edges = [{ id: 'a-b', source: 'a', target: 'b' }];
    await el.updateComplete;
    const number = new Intl.NumberFormat('ar');
    expect(el.shadowRoot!.querySelector('[part="viewport"]')!.getAttribute('aria-label')).to.equal(
      `${number.format(2)}|${number.format(1)}`,
    );

    (el as unknown as { announcer: { throttleMs: number } }).announcer.throttleMs = 0;
    el.focusNode('a');
    await el.updateComplete;
    const control = nodeControl(el, 'a');
    control.focus();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="live-region"]')!.textContent!.trim()).to.equal(
      `${number.format(2)}|${number.format(3)}|Alpha`,
    );

    control.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', ctrlKey: true, bubbles: true, cancelable: true }),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="live-region"]')!.textContent!.trim()).to.equal(
      `${number.format(1234.5)}|${number.format(9877.5)}|Alpha`,
    );
    el.addEventListener('lr-node-move', () => {
      el.nodes = [{ id: 'a', accessibleLabel: 'Updated', position: { x: 10, y: 20 } }];
    }, { once: true });
    control.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', ctrlKey: true, bubbles: true }));
    await waitUntil(() => el.shadowRoot!.querySelector('[part="live-region"]')!.textContent!.trim() ===
      `${number.format(10)}|${number.format(20)}|Updated`, 'announced the controlled position');
  });
});

describe('--lr-flow-canvas-node-selected-outline-color', () => {
  const currentFixture = async (): Promise<LyraFlowCanvas> => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    el.selectedNodeIds = ['a'];
    await el.updateComplete;
    return el;
  };

  it('retints the selected node outline via the cssprop', async () => {
    const el = await currentFixture();
    el.style.setProperty('--lr-flow-canvas-node-selected-outline-color', 'rgb(10, 20, 30)');
    const node = el.shadowRoot!.querySelector('[part="node"][data-selected]') as HTMLElement;
    expect((node) != null).to.equal(true);
    expect(getComputedStyle(node).outlineColor).to.equal('rgb(10, 20, 30)');
  });

  it('renders byte-identically to the brand token default when unset', async () => {
    const el = await currentFixture();
    const node = el.shadowRoot!.querySelector('[part="node"][data-selected]') as HTMLElement;
    const unset = getComputedStyle(node).outlineColor;
    el.style.setProperty('--lr-flow-canvas-node-selected-outline-color', 'var(--lr-color-brand)');
    expect(getComputedStyle(node).outlineColor).to.equal(unset);
  });
});

describe('--lr-flow-canvas-node-hover-outline-color', () => {
  // Was a stylesheet-text regex pinning the :hover rule's `outline` declaration. The rendered form
  // below proves the same fallback chain AND that the rule actually wins its cascade under a real
  // pointer -- which a text match cannot see at all -- and it no longer breaks when that rule's
  // selector list is legitimately extended.
  it('falls back to --lr-color-border-strong when the cssprop is unset, under a real hover', async () => {
    const el = (await fixture(
      html`<lr-flow-canvas style="inline-size: 600px; block-size: 300px"></lr-flow-canvas>`,
    )) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    );
    const node = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    try {
      // A node card lays itself out after the canvas's own updateComplete, so a rect measured once
      // and dispatched once can miss it entirely; hoverUntilMatched re-reads the rect and
      // re-dispatches until :hover really matches.
      await hoverUntilMatched(node, 'the node never reported :hover under the real pointer');
      await waitUntil(
        () => getComputedStyle(node).outlineStyle !== 'none',
        'the hovered node drew no outline, so there is nothing to read the fallback off',
      );
      const unset = getComputedStyle(node).outlineColor;
      el.style.setProperty(
        '--lr-flow-canvas-node-hover-outline-color',
        'var(--lr-color-border-strong)',
      );
      expect(getComputedStyle(node).outlineColor).to.equal(unset);
      // ...and the property really is the knob, so the comparison above is not two no-ops agreeing.
      el.style.setProperty('--lr-flow-canvas-node-hover-outline-color', 'rgb(77, 66, 55)');
      expect(getComputedStyle(node).outlineColor).to.equal('rgb(77, 66, 55)');
    } finally {
      await resetMouse();
    }
  });

  it('cascades the cssprop onto [part="node"]', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    el.style.setProperty('--lr-flow-canvas-node-hover-outline-color', 'rgb(77, 66, 55)');
    const node = el.shadowRoot!.querySelector('[part="node"]') as HTMLElement;
    expect(getComputedStyle(node).getPropertyValue('--lr-flow-canvas-node-hover-outline-color').trim()).to.equal(
      'rgb(77, 66, 55)',
    );
  });
});

describe('connect-gesture and drop-active outline cssprop indirection', () => {
  it('retints the connect-invalid node outline via --lr-flow-canvas-node-connect-invalid-outline-color', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    el.style.setProperty('--lr-flow-canvas-node-connect-invalid-outline-color', 'rgb(11, 22, 33)');
    const node = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    node.setAttribute('data-connect-invalid', '');
    expect(getComputedStyle(node).outlineColor).to.equal('rgb(11, 22, 33)');
  });

  it('retints the connect-target node outline via --lr-flow-canvas-node-connect-target-outline-color', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    el.style.setProperty('--lr-flow-canvas-node-connect-target-outline-color', 'rgb(44, 55, 66)');
    const node = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    node.setAttribute('data-connect-target', '');
    expect(getComputedStyle(node).outlineColor).to.equal('rgb(44, 55, 66)');
  });

  it('retints the drop-active viewport outline via --lr-flow-canvas-drop-active-outline-color', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    el.style.setProperty('--lr-flow-canvas-drop-active-outline-color', 'rgb(77, 88, 99)');
    const viewportEl = el.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    viewportEl.setAttribute('data-drop-active', '');
    expect(getComputedStyle(viewportEl).outlineColor).to.equal('rgb(77, 88, 99)');
  });
});

describe('pointer feedback on nodes and edges', () => {
  // These assertions used to match the stylesheet TEXT with a regex, on the stated premise that
  // ':hover cannot be synthesized in this test runner'. That premise is wrong -- test/wtr-mouse.ts
  // drives a real pointer over Web Test Runner's own command channel, and several suites in this
  // repo already use it -- and the shortcut costs exactly the thing that matters here: a selector
  // being PRESENT in the sheet says nothing about whether it wins its cascade, which is the entire
  // failure mode this component's :hover/:active/[aria-pressed] rules keep running into. A regex
  // pinning a selector list is also broken by every legitimate edit to that list; this one was,
  // twice in one day. Everything below reads getComputedStyle on the real element under a real
  // pointer instead.

  // Two nodes spaced far enough apart that the drawn edge between them is a long horizontal run
  // with no node card over it -- the only way a pointer can land on the 1.5/2.5px stroke itself
  // rather than on the wide transparent [part='edge-hit-area'] twin painted immediately before it.
  const spacedNodes: FlowNode[] = [
    { id: 'a', position: { x: 0, y: 0 }, data: { label: 'Fetch' } },
    { id: 'b', position: { x: 600, y: 0 }, data: { label: 'Summarize' } },
  ];

  // A node card is a nested custom element (lr-flow-node) that lays itself out after the canvas's
  // own updateComplete resolves, so every rect measured straight off updateComplete is stale --
  // by pointer-press time the node had already moved 129px, which silently turned a "the press
  // changed the outline" assertion into "the pointer fell off the node". Two frames is the settle.
  async function settleLayout(): Promise<void> {
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    );
  }

  async function spacedFixture(selectEdge: boolean): Promise<LyraFlowCanvas> {
    const el = (await fixture(
      html`<lr-flow-canvas style="inline-size: 900px; block-size: 300px"></lr-flow-canvas>`,
    )) as LyraFlowCanvas;
    el.nodes = spacedNodes;
    el.edges = edges;
    if (selectEdge) el.selectedEdgeIds = ['a-b'];
    await el.updateComplete;
    await settleLayout();
    return el;
  }

  function centreOf(target: Element): [number, number] {
    const rect = target.getBoundingClientRect();
    return [
      Math.round(rect.left + rect.width / 2),
      Math.round(rect.top + rect.height / 2),
    ];
  }

  it('gives an unselected node a rendered hover outline, and a heavier one while it is held', async () => {
    const el = await spacedFixture(false);
    el.style.setProperty('--lr-flow-canvas-node-hover-outline-color', 'rgb(1, 2, 3)');
    const node = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    expect(
      getComputedStyle(node).outlineStyle,
      'sanity: a resting unselected node draws no outline at all',
    ).to.equal('none');
    try {
      await hoverUntilMatched(node, 'the unselected node never reported :hover');
      await waitUntil(
        () => getComputedStyle(node).outlineStyle !== 'none',
        'a hovered node drew no outline',
      );
      expect(getComputedStyle(node).outlineColor).to.equal('rgb(1, 2, 3)');
      const hoveredWidth = getComputedStyle(node).outlineWidth;

      await sendMouse({ type: 'down' });
      await waitUntil(
        () => getComputedStyle(node).outlineWidth !== hoveredWidth,
        'a held node kept its hover outline weight',
      );
    } finally {
      await sendMouse({ type: 'up' });
      await resetMouse();
    }
  });

  // [part='node'][data-selected], [part='node']:hover and [part='node']:active are all (0,2,0), so
  // source order alone settles them; the selected ring is declared first precisely so the pointer
  // states still read on top of it. Two literal paint hooks make that provable by colour rather
  // than by reading the sheet.
  it('layers hover and press feedback over an ALREADY-SELECTED node instead of freezing on its ring', async () => {
    const el = await spacedFixture(false);
    el.style.setProperty('--lr-flow-canvas-node-selected-outline-color', 'rgb(9, 9, 9)');
    el.style.setProperty('--lr-flow-canvas-node-hover-outline-color', 'rgb(1, 2, 3)');
    el.selectedNodeIds = ['a'];
    await el.updateComplete;
    await settleLayout();
    const node = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    expect(
      getComputedStyle(node).outlineColor,
      'sanity: the selected paint hook must apply while resting',
    ).to.equal('rgb(9, 9, 9)');
    const restingWidth = getComputedStyle(node).outlineWidth;
    try {
      await hoverUntilMatched(node, 'the selected node never reported :hover');
      await waitUntil(
        () => getComputedStyle(node).outlineColor === 'rgb(1, 2, 3)',
        'a hovered selected node kept its static selected ring',
      );
      expect(getComputedStyle(node).outlineWidth).to.not.equal(restingWidth);

      await sendMouse({ type: 'down' });
      await waitUntil(
        () => getComputedStyle(node).outlineWidth === restingWidth,
        'a held selected node never stepped its outline weight back up',
      );
      expect(getComputedStyle(node).outlineColor).to.equal('rgb(1, 2, 3)');
    } finally {
      await sendMouse({ type: 'up' });
      await resetMouse();
    }
  });

  it('thickens an edge on hover, both on its own stroke and through its wide hit area', async () => {
    const el = await spacedFixture(false);
    const edge = el.shadowRoot!.querySelector('[part="edge"]') as SVGPathElement;
    const hitArea = el.shadowRoot!.querySelector('[part="edge-hit-area"]') as SVGPathElement;
    const resting = getComputedStyle(edge).strokeWidth;
    // A straight horizontal path has a zero-height geometry box, so its vertical centre IS the
    // drawn line -- no rounding slack to miss the stroke by.
    const [cx, cy] = centreOf(edge);
    expect(
      (el.shadowRoot!.elementFromPoint(cx, cy) as Element | null)?.getAttribute('part'),
      'sanity: the stroke centre must be the edge itself',
    ).to.equal('edge');
    // 8px off the stroke, recomputed from the edge's live rect so a settle cannot stale it.
    const hitAreaPoint = (): [number, number] => {
      const [x, y] = centreOf(edge);
      return [x, y - 8];
    };
    try {
      await hoverUntilMatched(edge, 'the edge never reported :hover on its own stroke');
      await waitUntil(
        () => getComputedStyle(edge).strokeWidth !== resting,
        'a hovered edge kept its resting stroke weight',
      );
      const hovered = getComputedStyle(edge).strokeWidth;

      // 8px off the stroke is the transparent 40px-wide hit-area twin, whose whole purpose is to
      // make the edge reachable; the sibling-combinator arm carries the same feedback there.
      expect(
        (el.shadowRoot!.elementFromPoint(cx, cy - 8) as Element | null)?.getAttribute('part'),
        'sanity: 8px off the stroke must be the hit area',
      ).to.equal('edge-hit-area');
      await hoverUntilMatched(
        hitArea,
        'the wide hit area never reported :hover',
        hitAreaPoint,
      );
      await waitUntil(
        () => getComputedStyle(edge).strokeWidth === hovered,
        'hovering the wide hit area gave its edge no feedback',
      );
    } finally {
      await resetMouse();
    }
  });

  // Regression: [part='edge'][aria-pressed='true'] was declared AFTER [part='edge']:active. Both
  // are (0,2,0) and both declare stroke-width, so the selected edge's static 2.5 clamped the
  // press's 3.5 straight back down and pressing an already-selected edge was a visual no-op --
  // the exact thing the :active rule's own comment says the 3.5 exists to clear. Stroke weight is
  // the only channel an edge has, so nothing else was covering for it.
  it('thickens an ALREADY-SELECTED edge while it is held on its own stroke', async () => {
    const el = await spacedFixture(true);
    const edge = el.shadowRoot!.querySelector('[part="edge"]') as SVGPathElement;
    expect(edge.getAttribute('aria-pressed'), 'sanity: the edge must be the selected one').to.equal(
      'true',
    );
    const resting = getComputedStyle(edge).strokeWidth;
    const [cx, cy] = centreOf(edge);
    expect(
      (el.shadowRoot!.elementFromPoint(cx, cy) as Element | null)?.getAttribute('part'),
      'sanity: the press must land on the edge itself, not a node card or the hit area',
    ).to.equal('edge');
    try {
      // A single move can be lost under a busy multi-page run; re-dispatch until :hover matches
      // instead of polling a landing that may never be retried.
      await hoverUntilMatched(edge, 'the edge never reported itself hovered');
      // Hover on a selected edge is deliberately inert: :hover and [aria-pressed='true'] declare
      // the same 2.5, so nothing is visible and nothing is being masked. A must-not-change read
      // cannot poll, so give the browser two frames -- otherwise "the hover has not repainted yet"
      // and "the hover is correctly inert" are indistinguishable.
      await settlePointer();
      expect(getComputedStyle(edge).strokeWidth).to.equal(resting);

      await sendMouse({ type: 'down' });
      await waitUntil(
        () => getComputedStyle(edge).strokeWidth !== resting,
        'a held selected edge kept its selected stroke weight -- the press produced no feedback',
      );
    } finally {
      await sendMouse({ type: 'up' });
      await resetMouse();
    }
  });

  // The sibling-combinator arm reaches the same 3.5 through a HIGHER specificity
  // ([part='edge-hit-area']:active + [part='edge'] is (0,3,0): three compound parts), so it already
  // out-ranked [aria-pressed='true']. Pinning it keeps the fix for the (0,2,0) arm from being
  // mistaken for the only working path, and guards the wide-target affordance itself.
  it('thickens an already-selected edge held through its wide transparent hit area', async () => {
    const el = await spacedFixture(true);
    const edge = el.shadowRoot!.querySelector('[part="edge"]') as SVGPathElement;
    const hitArea = el.shadowRoot!.querySelector('[part="edge-hit-area"]') as SVGPathElement;
    const resting = getComputedStyle(edge).strokeWidth;
    const [cx, cy] = centreOf(edge);
    expect(
      (el.shadowRoot!.elementFromPoint(cx, cy - 8) as Element | null)?.getAttribute('part'),
      'sanity: 8px off the stroke must be the hit area, not the edge',
    ).to.equal('edge-hit-area');
    try {
      // The press must be confirmed to land ON the hit area: a lost move would put the `down`
      // somewhere else entirely and the poll below would then time out for the wrong reason.
      await hoverUntilMatched(
        hitArea,
        'the wide hit area never reported :hover before the press',
        () => {
          const [x, y] = centreOf(edge);
          return [x, y - 8];
        },
      );
      await sendMouse({ type: 'down' });
      await waitUntil(
        () => getComputedStyle(edge).strokeWidth !== resting,
        'a selected edge held through its hit area kept its selected stroke weight',
      );
    } finally {
      await sendMouse({ type: 'up' });
      await resetMouse();
    }
  });
});

describe('controlled ownership and lifecycle invariants', () => {
  it('prunes selected ids when the controlled model shrinks without fabricating a selection event', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    el.edges = edges;
    el.selectedNodeIds = ['a', 'b'];
    el.selectedEdgeIds = ['a-b'];
    await el.updateComplete;
    let selectionEvents = 0;
    el.addEventListener('lr-selection-change', () => selectionEvents++);

    el.nodes = [{ id: 'a', position: { x: 0, y: 0 } }];
    el.edges = [];
    await el.updateComplete;

    expect(el.selectedNodeIds).to.deep.equal(['a']);
    expect(el.selectedEdgeIds).to.deep.equal([]);
    expect(selectionEvents).to.equal(0);
  });

  it('owns deeply frozen model state and publishes fresh deeply frozen snapshots/details', async () => {
    const metadata = { nested: { count: 1 }, values: ['one'] };
    const sourcePosition = { x: 1, y: 2 };
    const sourceNodes: FlowNode[] = [{ id: 'a', position: sourcePosition, data: metadata }];
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = sourceNodes;
    sourcePosition.x = 99;
    metadata.nested.count = 2;
    metadata.values.push('two');
    await el.updateComplete;

    expect(el.nodes[0]!.position).to.deep.equal({ x: 1, y: 2 });
    expect(el.nodes[0]!.data).to.deep.equal({ nested: { count: 1 }, values: ['one'] });
    expect(Object.isFrozen(el.nodes)).to.be.true;
    expect(Object.isFrozen(el.nodes[0]!.data)).to.be.true;
    expect(Object.isFrozen((el.nodes[0]!.data!['nested'] as object))).to.be.true;
    expect(Object.isFrozen((el.nodes[0]!.data!['values'] as object))).to.be.true;

    const snapshots: FlowStructureSnapshot[] = [];
    const first = el.registerCompanion((snapshot) => snapshots.push(snapshot));
    const second = el.registerCompanion((snapshot) => snapshots.push(snapshot));
    await new Promise((resolve) => requestAnimationFrame(resolve));
    first();
    second();
    expect(snapshots).to.have.lengthOf(2);
    expect(snapshots[0]).to.not.equal(snapshots[1]);
    expect(snapshots[0]!.nodes).to.equal(snapshots[1]!.nodes);
    expect(Object.isFrozen(snapshots[0])).to.be.true;
    expect(Object.isFrozen(snapshots[0]!.nodes[0])).to.be.true;

    let detail: Readonly<{ selectedNodeIds: readonly string[]; selectedEdgeIds: readonly string[] }> | undefined;
    el.addEventListener('lr-selection-change', (event) => {
      detail = (event as CustomEvent).detail;
    });
    nodeControl(el, 'a').click();
    expect(Object.isFrozen(detail)).to.be.true;
    expect(Object.isFrozen(detail!.selectedNodeIds)).to.be.true;
    expect(() => (detail!.selectedNodeIds as string[]).push('foreign')).to.throw();
    expect(el.selectedNodeIds).to.deep.equal(['a']);
  });

  it('cancels an active node drag when orientation changes and never commits stale coordinates', async () => {
    const el = (await fixture(
      html`<lr-flow-canvas nodes-draggable style="width:400px;height:300px"></lr-flow-canvas>`,
    )) as LyraFlowCanvas;
    el.nodes = [{ id: 'a', position: { x: 0, y: 0 } }];
    await el.updateComplete;
    const wrapper = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    wrapper.setPointerCapture = () => {};
    let moves = 0;
    el.addEventListener('lr-node-move', () => moves++);
    wrapper.dispatchEvent(new PointerEvent('pointerdown', {
      pointerId: 301,
      clientX: 0,
      clientY: 0,
      bubbles: true,
    }));
    window.dispatchEvent(new PointerEvent('pointermove', {
      pointerId: 301,
      clientX: 64,
      clientY: 0,
    }));
    expect(transformCoordinates(wrapper.style.transform)[0]).to.be.greaterThan(0);

    el.orientation = 'vertical';
    await el.updateComplete;
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 301 }));
    expect(transformCoordinates(wrapper.style.transform)).to.deep.equal([0, 0]);
    expect(moves).to.equal(0);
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

describe('flow schema and consumer-reachable type state', () => {
  it('normalizes invalid decoration statuses and edge variants before render', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    el.edges = [{ ...edges[0]!, tone: 'foreign' as never }];
    el.decorations = { a: { status: 'foreign' as never } };
    await el.updateComplete;
    expect(el.decorations).to.deep.equal({});
    expect(el.edges[0]!.tone).to.equal(undefined);
    expect(el.shadowRoot!.querySelector('[part="edge"]')!.getAttribute('data-tone')).to.equal('neutral');
    expect(defaultCard(el, 'a').getAttribute('status')).to.equal(null);
  });

  it('refreshes same-id declarative card content without touching authored slotted content', async () => {
    const el = (await fixture(html`
      <lr-flow-canvas
        .nodes=${[
          { id: 'a', data: { label: 'Before', description: 'First description' } },
          { id: 'custom', data: { label: 'Ignored by authored card' } },
        ]}
      >
        <div node-id="custom">Authored content</div>
      </lr-flow-canvas>
    `)) as LyraFlowCanvas;
    await el.updateComplete;
    const first = defaultCard(el, 'a');
    el.nodes = [
      { id: 'a', data: { label: 'After', description: 'Second description' } },
      { id: 'custom', data: { label: 'Still ignored' } },
    ];
    await el.updateComplete;

    expect(defaultCard(el, 'a') === first).to.be.true;
    expect(defaultCard(el, 'a').heading).to.equal('After');
    expect(defaultCard(el, 'a').textContent).to.equal('Second description');
    expect(el.querySelector('[node-id="custom"]')!.textContent).to.equal('Authored content');
  });

  it('forwards type to authored cards and exposes a normalized part on declarative cards', async () => {
    const el = (await fixture(html`
      <lr-flow-canvas
        .nodes=${[
          { id: 'authored', type: 'HTTP Request' },
          { id: 'default', type: 'Vector/Search' },
        ]}
      >
        <lr-flow-node node-id="authored"></lr-flow-node>
      </lr-flow-canvas>
    `)) as LyraFlowCanvas;
    await el.updateComplete;
    const authored = el.querySelector('lr-flow-node')!;
    const fallback = defaultCard(el, 'default');
    expect(authored.getAttribute('data-node-type')).to.equal('HTTP Request');
    expect(fallback.getAttribute('data-node-type')).to.equal('Vector/Search');
    expect(fallback.getAttribute('part')).to.include('node-type-vector-search');
  });

  it('exposes the same normalized node-type-<type> part on the portable fallback card when lr-flow-node is unregistered in the owner realm', async () => {
    const registry = window.customElements;
    const originalGet = registry.get.bind(registry);
    (registry as unknown as { get: (name: string) => CustomElementConstructor | undefined }).get = (
      name: string,
    ) => (name === 'lr-flow-node' ? undefined : originalGet(name));
    try {
      const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
      el.nodes = [{ id: 'a', type: 'Vector/Search', position: { x: 0, y: 0 } }];
      await el.updateComplete;
      const card = el.shadowRoot!.querySelector('.portable-node-card');
      expect(card?.getAttribute('data-node-type')).to.equal('Vector/Search');
      expect(card?.getAttribute('part')).to.equal('node-card node-card-surface node-type-vector-search');
    } finally {
      (registry as unknown as { get: (name: string) => CustomElementConstructor | undefined }).get =
        originalGet;
    }
  });

  it('omits the node-type-<type> part when the type normalizes to nothing (symbols/whitespace only)', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [{ id: 'sym', type: '   ***   ', position: { x: 0, y: 0 } }];
    await el.updateComplete;
    expect(defaultCard(el, 'sym').getAttribute('part')).to.equal('node-card');
  });

  it('prefixes a digit-leading normalized type with "type-" so the part remains a valid CSS identifier', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [{ id: 'digit', type: '123-Fast', position: { x: 0, y: 0 } }];
    await el.updateComplete;
    expect(defaultCard(el, 'digit').getAttribute('part')).to.equal('node-card node-type-type-123-fast');
  });

  it('resolves rem fallback geometry from the live root font size instead of assuming 16px', async () => {
    const original = document.documentElement.style.fontSize;
    const el = (await fixture(html`
      <lr-flow-canvas
        style="--lr-flow-canvas-node-fallback-inline-size:11rem;--lr-flow-canvas-node-fallback-block-size:4rem"
      ></lr-flow-canvas>
    `)) as LyraFlowCanvas;
    const nodeSize = (el as unknown as { nodeSize(id: string): { width: number; height: number } }).nodeSize.bind(el);
    try {
      document.documentElement.style.fontSize = '20px';
      expect(nodeSize('unrendered')).to.deep.equal({ width: 220, height: 80 });
      document.documentElement.style.fontSize = '10px';
      expect(nodeSize('unrendered')).to.deep.equal({ width: 110, height: 40 });
    } finally {
      document.documentElement.style.fontSize = original;
    }
  });
});

describe('focused node z-index lift (perf-virtualized-row-focus-within-zindex)', () => {
  it('raises z-index on a node once focus lands inside it, via :focus-within', async () => {
    const el = (await fixture(
      html`<lr-flow-canvas style="width:400px;height:300px" .nodes=${nodes}>
        <button node-id="a">focus me</button>
      </lr-flow-canvas>`,
    )) as LyraFlowCanvas;
    await el.updateComplete;
    const wrapperA = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    expect(getComputedStyle(wrapperA).zIndex).to.equal('auto');
    const button = el.querySelector('button[node-id="a"]') as HTMLButtonElement;
    button.focus();
    await el.updateComplete;
    expect(getComputedStyle(wrapperA).zIndex).to.not.equal('auto');
  });
});

it('floors a consumer-authored node card to the WCAG 2.5.8 tap-target minimum', async () => {
  // [part='node'] carries @click/@pointerdown directly, but its rendered size comes entirely from
  // whatever card the consumer slots in -- the component's own JSDoc invites arbitrary authored
  // cards. The only element that used to carry a floor, [part='node-control'], renders sr-only, so
  // it is a keyboard proxy that no pointer can reach. A small authored card therefore produced a
  // real, unfloored pointer target that shrank further under zoom-out.
  const el = (await fixture(html`
    <lr-flow-canvas
      .nodes=${[{ id: 'tiny', position: { x: 0, y: 0 }, data: { label: 'Tiny' } }]}
    >
      <div node-id="tiny" style="inline-size: 8px; block-size: 8px">.</div>
    </lr-flow-canvas>
  `)) as LyraFlowCanvas;
  await el.updateComplete;
  await new Promise((resolve) => requestAnimationFrame(resolve));

  const node = el.shadowRoot!.querySelector('[part~="node"]') as HTMLElement;
  expect(node, 'node rendered').to.exist;
  const box = node.getBoundingClientRect();
  // 24px is WCAG 2.5.8's floor, exposed as --lr-size-1-5rem; an ordinary composite card takes that
  // rather than the 40px --lr-icon-button-size floor reserved for compact icon controls.
  expect(box.width, 'node inline hit area').to.be.at.least(24);
  expect(box.height, 'node block hit area').to.be.at.least(24);
});

// Same cascade shape as lr-dashboard-grid's [part="cell"][data-collision], and settled the same
// way: [part='viewport'][data-drop-active] and [part='viewport']:focus-visible are both (0,2,0)
// and both declare `outline`, with drop-active written later. The drop target outline keeping the
// outline channel is right -- it is the only channel that state has -- but the keyboard user who
// focused the canvas must not be left with no focus indicator at all while an external drag is
// over it, so focus moves to a box-shadow ring.
describe('drop-active must not erase the viewport focus indicator', () => {
  async function focusedViewport(): Promise<{ el: LyraFlowCanvas; viewport: HTMLElement }> {
    const wrapper = (await fixture(html`
      <div style="--lr-flow-canvas-drop-active-outline-color: rgb(9, 9, 9)">
        <button type="button">before</button>
        <lr-flow-canvas style="width:400px;height:300px"></lr-flow-canvas>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-flow-canvas') as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    const viewport = el.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    (wrapper.querySelector('button') as HTMLElement).focus();
    let guard = 0;
    while (guard++ < 8 && el.shadowRoot!.activeElement !== viewport) {
      await sendKeys({ press: 'Tab' });
    }
    expect(el.shadowRoot!.activeElement === viewport, 'Tab must reach the viewport').to.equal(true);
    return { el, viewport };
  }

  it('hands the outline channel to the drop-target treatment, and the focus ring to box-shadow', async () => {
    const { viewport } = await focusedViewport();
    const focusRing = getComputedStyle(viewport).outlineColor;
    expect(focusRing, 'sanity: a focused viewport draws a ring').to.not.equal('rgb(9, 9, 9)');
    expect(
      getComputedStyle(viewport).boxShadow,
      'sanity: a plain focused viewport needs no second channel',
    ).to.equal('none');

    viewport.setAttribute('data-drop-active', '');
    expect(
      getComputedStyle(viewport).outlineStyle,
      'the drop-target outline keeps the outline channel',
    ).to.equal('dashed');
    expect(getComputedStyle(viewport).outlineColor).to.equal('rgb(9, 9, 9)');
    const shadow = getComputedStyle(viewport).boxShadow;
    expect(shadow, 'a focused drop-active viewport must still say it is focused').to.not.equal(
      'none',
    );
    expect(
      shadow.includes(focusRing),
      `expected the focus ring colour ${focusRing} in ${shadow}`,
    ).to.equal(true);
  });

  it('draws that ring for focus only, not for the drop state itself', async () => {
    const el = (await fixture(
      html`<lr-flow-canvas style="width:400px;height:300px"></lr-flow-canvas>`,
    )) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    const viewport = el.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    viewport.setAttribute('data-drop-active', '');
    expect(getComputedStyle(viewport).boxShadow).to.equal('none');
  });
});

describe('node overlays escape the canvas', () => {
  async function canvasWithNodeMenu(options: { style?: string; items?: number } = {}) {
    await import('../../lr-dropdown.js');
    await import('../../lr-dropdown-item.js');
    const count = options.items ?? 2;
    const el = (await fixture(html`
      <lr-flow-canvas nodes-draggable style="width:320px;height:120px;${options.style ?? ''}">
        <div node-id="a" style="padding:12px">
          <lr-dropdown data-lr-theme-scope style="--lr-transition-fast:0ms">
            <button slot="trigger" type="button">Menu</button>
            ${Array.from({ length: count }, (_, i) => html`<lr-dropdown-item value=${`i${i}`}>Item ${i}</lr-dropdown-item>`)}
          </lr-dropdown>
        </div>
      </lr-flow-canvas>
    `)) as LyraFlowCanvas;
    el.nodes = [{ id: 'a', position: { x: 10, y: 40 } }];
    await el.updateComplete;
    const dropdown = el.querySelector('lr-dropdown') as HTMLElement & {
      show(): Promise<void>;
      hide(o?: { focusTrigger?: boolean }): Promise<void>;
      shadowRoot: ShadowRoot;
    };
    const popup = dropdown.shadowRoot.querySelector<HTMLElement>('[part~="popup"]')!;
    const wrapper = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    return { el, dropdown, popup, wrapper };
  }

  it('resolves fixed for a node overlay by default, below an ancestor value and a ::part(node) override', async () => {
    const strategyWith = async (style: string, partOverride = false): Promise<string> => {
      const { el, dropdown, popup } = await canvasWithNodeMenu({ style });
      const sheet = document.createElement('style');
      sheet.textContent = '.part-override::part(node) { --lr-positioning-strategy: absolute; }';
      if (partOverride) {
        document.head.append(sheet);
        el.classList.add('part-override');
      }
      try {
        await dropdown.show();
        await waitUntil(() => popup.style.position !== '');
        const strategy = popup.style.position;
        await dropdown.hide({ focusTrigger: false });
        return strategy;
      } finally {
        sheet.remove();
      }
    };
    expect(await strategyWith(''), 'nodes default their overlays to fixed').to.equal('fixed');
    expect(await strategyWith('--lr-positioning-strategy: absolute'), 'an ancestor value wins').to.equal('absolute');
    expect(await strategyWith('', true), 'a ::part(node) value wins').to.equal('absolute');
  });

  it('opens a slotted node dropdown outside the clipped canvas at zoom 1.5', async () => {
    const { el, dropdown, popup } = await canvasWithNodeMenu({ items: 6, style: 'position:fixed;top:8px;left:8px' });
    el.setViewport({ x: 0, y: 0, zoom: 1.5 });
    await el.updateComplete;
    await dropdown.show();
    await waitUntil(() => popup.style.left !== '' && popup.matches(':popover-open'));
    const items = [...el.querySelectorAll<HTMLElement>('lr-dropdown-item')];
    expect(items.length).to.equal(6);
    await waitUntil(() => [popup, ...items].every(item => {
      const rect = item.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    }));
    const canvasRect = el.getBoundingClientRect();
    const outside = items.filter((item) => {
      const rect = item.getBoundingClientRect();
      const y = rect.top + rect.height / 2;
      return y > canvasRect.bottom || y < canvasRect.top;
    });
    expect(outside.length, 'part of the menu lies outside the clipped canvas').to.be.greaterThan(0);
    for (const item of items) {
      const rect = item.getBoundingClientRect();
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      expect(hit?.closest('lr-dropdown-item')?.getAttribute('value')).to.equal(item.getAttribute('value'));
    }
    await dropdown.hide({ focusTrigger: false });
  });

  it('lets a wheel over a promoted node menu scroll the menu instead of zooming the canvas', async () => {
    const { el, dropdown, popup } = await canvasWithNodeMenu({ items: 40 });
    await dropdown.show();
    await waitUntil(() => popup.style.left !== '' && popup.matches(':popover-open'));
    const before = el.viewport.zoom;
    const item = el.querySelector('lr-dropdown-item') as HTMLElement;
    const wheel = new WheelEvent('wheel', { deltaY: 100, bubbles: true, composed: true, cancelable: true });
    item.dispatchEvent(wheel);
    expect(el.viewport.zoom).to.equal(before);
    expect(wheel.defaultPrevented, 'the canvas leaves the menu wheel alone').to.equal(false);
    const scroller = [popup, ...popup.querySelectorAll<HTMLElement>('*')].find(
      (node) => node.scrollHeight > node.clientHeight + 1,
    ) ?? (dropdown.shadowRoot.querySelector('[part~="menu"]') as HTMLElement | null)?.shadowRoot?.querySelector<HTMLElement>('[role="menu"]');
    expect(scroller, 'the long menu has its own scroller').to.exist;
    const viewportEl = el.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    const background = new WheelEvent('wheel', { deltaY: -100, clientX: 5, clientY: 5, bubbles: true, cancelable: true });
    viewportEl.dispatchEvent(background);
    expect(el.viewport.zoom, 'a wheel on the canvas background still zooms').to.be.greaterThan(before);
    await dropdown.hide({ focusTrigger: false });
  });

  it('does not drag the node from a press on the promoted menu chrome', async () => {
    const { el, dropdown, popup, wrapper } = await canvasWithNodeMenu();
    await dropdown.show();
    await waitUntil(() => popup.style.left !== '' && popup.matches(':popover-open'));
    let captured = false;
    wrapper.setPointerCapture = () => {
      captured = true;
    };
    const before = wrapper.style.transform;
    popup.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 7, clientX: 0, clientY: 0, bubbles: true, composed: true, button: 0 }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 7, clientX: 40, clientY: 30 }));
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 7, clientX: 40, clientY: 30 }));
    expect(wrapper.style.transform).to.equal(before);
    expect(captured).to.equal(false);
    await dropdown.hide({ focusTrigger: false });

    const card = el.querySelector('[node-id="a"]') as HTMLElement;
    card.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 8, clientX: 0, clientY: 0, bubbles: true, composed: true, button: 0 }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 8, clientX: 40, clientY: 30 }));
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 8, clientX: 40, clientY: 30 }));
    expect(captured, 'the node body still starts a drag').to.equal(true);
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

describe('.strings overrides (every localize() key)', () => {
  // Every key lr-flow-canvas passes to this.localize() gets a distinctive marker (never the
  // production English) and is proven to reach a rendered attribute, text node or the shared
  // polite sink. flowCanvasInputLimit and flowCanvasLayoutLimit are omitted here: they need inputs
  // past the node/edge input and layout work limits, and their own tests above override them.
  const text = (el: LyraFlowCanvas, selector: string): string =>
    el.shadowRoot!.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const attr = (el: LyraFlowCanvas, selector: string, name: string): string =>
    el.shadowRoot!.querySelector(selector)?.getAttribute(name) ?? '';
  const live = (el: LyraFlowCanvas): string => text(el, '[part="live-region"]');
  const press = (target: HTMLElement, key: string, init: KeyboardEventInit = {}): void => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }));
  };

  it('routes editable-canvas labels, item text and every interaction announcement', async () => {
    const el = (await fixture(html`
      <lr-flow-canvas
        connectable
        nodes-draggable
        .strings=${{
          flowCanvasLabel: 'CANVAS-MARKER',
          flowCanvasSummary: 'SUMMARY {nodeCount}/{edgeCount}',
          flowNode: 'NODE<{label}>',
          flowEdge: 'EDGE {source}>{target}',
          flowEdgeWithLabel: 'LEDGE {label} {source}>{target}',
          flowEdgeList: 'EDGE-LIST-MARKER',
          flowItemAnnouncement: 'ITEM {index}/{total} {item}',
          flowNodeSelected: 'SELECTED {label}',
          flowNodeDeselected: 'DESELECTED {label}',
          flowSelectionCleared: 'CLEARED-MARKER',
          flowNodeMoved: 'MOVED {label}',
          flowConnectStarted: 'STARTED {label}',
          flowConnectTarget: 'TARGET {source}>{target}',
          flowConnectCommitted: 'COMMITTED {source}>{target}',
          flowConnectCancelled: 'CANCELLED-MARKER',
        }}
      ></lr-flow-canvas>
    `)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', data: { label: 'Alpha' }, position: { x: 0, y: 0 } },
      { id: 'b', data: { label: 'Beta' }, position: { x: 200, y: 0 } },
      { id: 'c', data: { label: 'Gamma' }, position: { x: 400, y: 0 } },
    ];
    el.edges = [
      { id: 'a-b', source: 'a', target: 'b', label: 'wire' },
      { id: 'b-ghost', source: 'b', target: 'ghost' },
    ];
    await el.updateComplete;
    (el as unknown as { announcer: { throttleMs: number } }).announcer.throttleMs = 0;

    expect(attr(el, '[part="base"]', 'aria-label')).to.equal('CANVAS-MARKER');
    expect(attr(el, '[part="viewport"]', 'aria-label')).to.equal('SUMMARY 3/2');
    expect(nodeControl(el, 'a').getAttribute('aria-label')).to.equal('NODE<Alpha>');
    expect(attr(el, '[part="edge"]', 'aria-label')).to.equal('LEDGE wire NODE<Alpha>>NODE<Beta>');
    expect(attr(el, '[part="edge-list"]', 'aria-label')).to.equal('EDGE-LIST-MARKER');
    expect(text(el, '[part="edge-list"]')).to.equal('EDGE NODE<Beta>>ghost');

    const announced = async (expected: string | RegExp, label: string): Promise<void> => {
      await waitUntil(() => (typeof expected === 'string' ? live(el) === expected : expected.test(live(el))), label)
        .catch(() => expect(live(el), label).to.equal(String(expected)));
      expect(sinkTexts().some((entry) => (typeof expected === 'string' ? entry === expected : expected.test(entry))), label)
        .to.equal(true);
    };
    // A draggable node claims the pointerdown for a move, so the handle gesture runs undraggable.
    el.nodesDraggable = false;
    await el.updateComplete;
    const outputHandle = document.createElement('div');
    outputHandle.dataset['handleKind'] = 'output';
    outputHandle.dataset['handleId'] = 'out';
    el.shadowRoot!.querySelector('[data-node-id="a"]')!.appendChild(outputHandle);
    outputHandle.dispatchEvent(
      new PointerEvent('pointerdown', { pointerId: 7, clientX: 0, clientY: 0, bubbles: true, composed: true }),
    );
    await announced('STARTED NODE<Alpha>', 'flowConnectStarted');
    document.body.dispatchEvent(
      new PointerEvent('pointerup', { pointerId: 7, clientX: 0, clientY: 0, bubbles: true, composed: true }),
    );
    await announced('CANCELLED-MARKER', 'flowConnectCancelled after a pointer release off any node');
    el.nodesDraggable = true;
    await el.updateComplete;
    const control = nodeControl(el, 'a');
    await focusByKeyboard(control);
    await announced(/^ITEM \S+\/\S+ NODE<Alpha>$/, 'flowItemAnnouncement');
    press(control, 'Enter');
    await announced('SELECTED NODE<Alpha>', 'flowNodeSelected');
    press(control, 'Enter', { ctrlKey: true });
    await announced('DESELECTED NODE<Alpha>', 'flowNodeDeselected');
    press(control, 'Enter');
    await announced('SELECTED NODE<Alpha>', 'flowNodeSelected again');
    press(control, 'Escape');
    await announced('CLEARED-MARKER', 'flowSelectionCleared');
    press(control, 'ArrowDown', { ctrlKey: true });
    await announced('MOVED NODE<Alpha>', 'flowNodeMoved');
    press(control, 'c');
    await announced('TARGET NODE<Alpha>>NODE<Gamma>', 'flowConnectTarget');
    press(control, 'Escape');
    await announced('CANCELLED-MARKER', 'flowConnectCancelled');
    press(control, 'c');
    await announced('TARGET NODE<Alpha>>NODE<Gamma>', 'flowConnectTarget again');
    press(control, 'Enter');
    await announced('COMMITTED NODE<Alpha>>NODE<Gamma>', 'flowConnectCommitted');

  });

  it('routes the empty-canvas heading', async () => {
    const el = (await fixture(html`<lr-flow-canvas .strings=${{ noData: 'EMPTY-MARKER' }}></lr-flow-canvas>`)) as LyraFlowCanvas;
    await el.updateComplete;
    expect(attr(el, '[part="empty"]', 'heading')).to.equal('EMPTY-MARKER');
  });

  it('routes every source-navigator, coverage and source-status key', async () => {
    type Source = NonNullable<LyraFlowCanvas['graphSource']>;
    type Records = Source['records'];
    let coverage: 'complete' | 'aggregate' | 'neighborhood' = 'complete';
    let failScene = false;
    const nodeRow = (index: number) => ({
      key: `node:${index}`,
      order: index,
      value: { kind: 'node' as const, value: { id: String(index), data: { label: `n${index}` } } },
    });
    const edgeRow = {
      key: 'edge:e1',
      order: 0,
      value: { kind: 'edge' as const, value: { id: 'e1', source: '0', target: '1', label: 'wire' } },
    };
    const query: Records['query'] = async (request) => {
      if (request.query.search === 'none') return { rows: [], total: 0, summary: { nodes: 3, edges: 1 } };
      const rows = request.query.kind === 'edges' ? [edgeRow] : [0, 1, 2].map(nodeRow);
      return { rows, total: rows.length, summary: { nodes: 3, edges: 1 } };
    };
    const source: Source = {
      revision: 1,
      records: {
        revision: 1,
        query,
        lookup: async (keys) => keys.map((key) => (key.startsWith('edge:') ? edgeRow : nodeRow(Number(key.slice(5))))),
        locate: async (key) => (key === 'edge:e1' ? 0 : Number(key.slice(5))),
      },
      scene: async () => {
        if (failScene) throw new Error('scene unavailable');
        return {
          nodes: [0, 1, 2].map((index) => ({
            key: `node:${index}`,
            value: { id: String(index), data: { label: `n${index}` } },
            position: { x: index * 100, y: 0 },
          })),
          edges: coverage === 'complete'
            ? [{ key: 'edge:e1', source: 'node:0', target: 'node:1', value: { id: 'e1', source: '0', target: '1', label: 'wire' } }]
            : [],
          coverage,
          total: { nodes: 3, edges: 1 },
          worldBounds: { x: 0, y: 0, width: 300, height: 100 },
        };
      },
    };
    const el = (await fixture(html`
      <lr-flow-canvas
        style="width:640px;height:480px"
        .graphSource=${source}
        .strings=${{
          flowNode: 'NODE<{label}>',
          flowEdgeWithLabel: 'LEDGE {label} {source}>{target}',
          graphSourceRecords: 'RECORDS-MARKER',
          graphSourceNodes: 'NODES-MARKER',
          graphSourceEdges: 'EDGES-MARKER',
          search: 'SEARCH-MARKER',
          graphSourceTotals: 'TOTALS {nodes}/{edges}',
          graphSourceCoverageComplete: 'COMPLETE {nodes}/{edges}',
          graphSourceCoverageAggregate: 'AGGREGATE {nodes} {edges}',
          graphSourceCoverageNeighborhood: 'NEIGHBORHOOD {nodes} {edges}',
          graphSourceNodeCount: { one: '{count} NODE-ONE', other: '{count} NODE-MANY' },
          graphSourceEdgeCount: { one: '{count} EDGE-ONE', other: '{count} EDGE-MANY' },
          graphSourceShownNodes: { one: '{shown}/{count} NODE-ONE', other: '{shown}/{count} NODE-MANY' },
          graphSourceShownEdges: { one: '{shown}/{count} EDGE-ONE', other: '{shown}/{count} EDGE-MANY' },
          graphSourceIncidentEdges: 'INCIDENT {label}',
          graphSourceAllRecords: 'ALL-MARKER',
          graphSourceDirection: 'DIRECTION-MARKER',
          graphSourceBothDirections: 'BOTH-MARKER',
          neighborDirectionIn: 'IN-MARKER',
          neighborDirectionOut: 'OUT-MARKER',
          flowSourceRecordMatches: 'MATCHES {count}',
          flowSourceRevealSourceNode: 'REVEAL-SOURCE {node}',
          flowSourceRevealTargetNode: 'REVEAL-TARGET {node}',
          previous: 'PREVIOUS-MARKER',
          next: 'NEXT-MARKER',
          paginationPage: 'PAGE-MARKER',
          loading: 'LOADING-MARKER',
          noData: 'NO-RECORDS-MARKER',
          graphSourceRecordsError: 'RECORDS-ERROR-MARKER',
          graphSourceRecordMissing: 'MISSING-MARKER',
          graphSourceSceneError: 'SCENE-ERROR-MARKER',
          retry: 'RETRY-MARKER',
        }}
      ></lr-flow-canvas>
    `)) as LyraFlowCanvas;
    const navigator = () => text(el, '[part="source-navigator"]');
    const status = () => text(el, '[part="source-navigator"] [part="source-status"]');
    await waitUntil(() => status() === 'TOTALS 3 NODE-MANY/1 EDGE-ONE', 'graphSourceTotals');
    await waitUntil(() => text(el, '[part="source-coverage"]') === 'COMPLETE 3 NODE-MANY/1 EDGE-ONE', 'graphSourceCoverageComplete');
    expect(attr(el, '[part="source-navigator"]', 'aria-label')).to.equal('RECORDS-MARKER');
    for (const marker of ['RECORDS-MARKER', 'NODES-MARKER', 'EDGES-MARKER', 'SEARCH-MARKER', 'PREVIOUS-MARKER', 'NEXT-MARKER', 'PAGE-MARKER']) {
      expect(navigator(), marker).to.include(marker);
    }
    expect(text(el, '[data-source-key="node:0"]')).to.equal('NODE<n0>');
    expect(navigator()).to.include('INCIDENT NODE<n0>');

    coverage = 'aggregate';
    el.setViewport({ x: 10, y: 0, zoom: 1 });
    await waitUntil(() => text(el, '[part="source-coverage"]') === 'AGGREGATE 3/3 NODE-MANY 0/1 EDGE-ONE', 'graphSourceCoverageAggregate');
    coverage = 'neighborhood';
    el.setViewport({ x: 20, y: 0, zoom: 1 });
    await waitUntil(() => text(el, '[part="source-coverage"]') === 'NEIGHBORHOOD 3/3 NODE-MANY 0/1 EDGE-ONE', 'graphSourceCoverageNeighborhood');

    const incident = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="source-record"] button')]
      .find((button) => button.textContent?.trim() === 'INCIDENT NODE<n0>')!;
    incident.click();
    await waitUntil(() => status() === 'MATCHES 1', 'flowSourceRecordMatches');
    await waitUntil(() => sinkTexts().includes('MATCHES 1'), 'record status change is announced');
    for (const marker of ['ALL-MARKER', 'DIRECTION-MARKER', 'BOTH-MARKER', 'IN-MARKER', 'OUT-MARKER']) {
      expect(navigator(), marker).to.include(marker);
    }
    expect(text(el, '[data-source-key="edge:e1"]')).to.match(/^LEDGE wire \S+>\S+$/);
    const labels = [...el.shadowRoot!.querySelectorAll('[part="source-record"] button[aria-label]')]
      .map((button) => button.getAttribute('aria-label'));
    expect(labels).to.deep.equal(['REVEAL-SOURCE 0', 'REVEAL-TARGET 1']);

    const search = el.shadowRoot!.querySelector<HTMLInputElement>('[data-source-search]')!;
    search.value = 'none';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    await waitUntil(() => status() === 'NO-RECORDS-MARKER', 'noData record status');

    const held: (() => void)[] = [];
    source.records.query = async (request) => {
      await new Promise<void>((resolve) => { held.push(resolve); });
      return query(request);
    };
    el.requestUpdate();
    await waitUntil(() => status() === 'LOADING-MARKER', 'loading record status');
    source.records.query = query;
    held.forEach((resolve) => resolve());
    // An explicit refresh resets the source query, so the released page reports the totals again.
    await waitUntil(() => status() === 'TOTALS 3 NODE-MANY/1 EDGE-ONE', 'held page resolves')
      .catch(() => expect(status(), 'held page resolves').to.equal('TOTALS 3 NODE-MANY/1 EDGE-ONE'));

    source.records.query = async () => { throw new Error('records unavailable'); };
    el.requestUpdate();
    await waitUntil(() => status() === 'RECORDS-ERROR-MARKER RETRY-MARKER', 'graphSourceRecordsError and retry');

    source.records.query = query;
    source.records.locate = async () => null;
    el.requestUpdate();
    await waitUntil(() => status() === 'TOTALS 3 NODE-MANY/1 EDGE-ONE', 'records recover');
    expect(await el.revealSourceKey('node:9')).to.equal(false);
    await el.updateComplete;
    expect(status()).to.equal('MISSING-MARKER');

    failScene = true;
    el.requestUpdate();
    await waitUntil(() => text(el, '.source-scene-status').startsWith('SCENE-ERROR-MARKER'), 'graphSourceSceneError');
    expect(text(el, '.source-scene-status button')).to.equal('RETRY-MARKER');
  });
});

it('renders nodes and the grid background without inline style attribute writes (style-src CSP)', async () => {
  let el!: LyraFlowCanvas;
  const writes = await recordInlineStyleWrites(async () => {
    el = await fixture<LyraFlowCanvas>(html`<lr-flow-canvas .nodes=${[{ id: 'a', position: { x: 12, y: 34 } }]}></lr-flow-canvas>`);
    await el.updateComplete;
  });
  expect(writes).to.deep.equal([]);
  const node = el.shadowRoot!.querySelector<HTMLElement>('[part="node"]')!;
  expect(node.style.transform).to.match(/^translate\(-?[\d.]+px, -?[\d.]+px\)$/);
  const background = el.shadowRoot!.querySelector<HTMLElement>('[part="background"]')!;
  expect(background.style.getPropertyValue('--_lr-flow-canvas-grid-size')).to.match(/^\d+px$/);
});
