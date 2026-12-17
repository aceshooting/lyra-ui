import { sinkTexts } from '../../../../test/announcements.js';
import '../../../translations/ar/data.js';
import '../../../translations/ar/shared.js';
import { fixture, expect, html } from '@open-wc/testing';
import '../../lr-flow-canvas.js';
import '../../lr-empty.js';
import '../../lr-flow-controls.js';
import '../../lr-flow-minimap.js';
import type { LyraFlowCanvas, FlowNode } from '../../lr-flow-canvas.js';
import { FLOW_PALETTE_MIME_TYPE } from '../../lr-flow-canvas.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { fitTransform } from '../../../internal/fit-transform.js';
import { _typeCheck, nodes, edges, defaultCard } from '../../../../test/flow-canvas-fixtures.js';

function sinkElement(doc: Document = document): HTMLElement | null {
  return doc.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`);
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

void _typeCheck;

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
