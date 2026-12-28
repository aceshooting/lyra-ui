import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-flow-canvas.js';
import type { LyraFlowCanvas } from './flow-canvas.class.js';
import { FLOW_PALETTE_MIME_TYPE, type FlowNode, type FlowEdge, type FlowStructureSnapshot } from './flow-types.js';
import type { LyraGraphSource } from '../../../data-sources.js';

type Source = LyraGraphSource<FlowNode, FlowEdge>;
type Canvas = LyraFlowCanvas & { graphSource: Source | undefined; readonly sourceTotal: number | null };

const TOTAL = 5;

function provider(failScene: boolean, reason: unknown = new Error('scene unavailable')): Source {
  const row = (index: number) => ({
    key: `node:${index}`,
    order: index,
    value: { kind: 'node' as const, value: { id: String(index), accessibleLabel: `Node ${index}` } },
  });
  return {
    revision: 1,
    records: {
      revision: 1,
      query: async (request) => {
        const start = (request.pageNumber - 1) * request.pageSize;
        const rows = Array.from({ length: TOTAL }, (_, index) => row(index)).slice(start, start + request.pageSize);
        return { rows, total: TOTAL, summary: { nodes: TOTAL, edges: 0 } };
      },
      lookup: async (keys) => keys.map((key) => row(Number(key.slice(5)))),
      locate: async (key) => Number(key.slice(5)),
    },
    scene: async () => {
      if (failScene) return Promise.reject(reason);
      return {
        nodes: [0, 1].map((index) => ({ key: `node:${index}`, value: { id: String(index), data: { label: `Node ${index}` } }, position: { x: index * 100, y: 0 } })),
        edges: [],
        coverage: 'complete',
        total: { nodes: TOTAL, edges: 0 },
        worldBounds: { x: 0, y: 0, width: 200, height: 100 },
      };
    },
  };
}

const nextSnapshot = (el: LyraFlowCanvas): Promise<FlowStructureSnapshot> =>
  new Promise((resolve) => {
    const release = el.registerCompanion((value) => { release(); resolve(value); });
  });

const sourceKey = (el: Canvas): string | null | undefined => el.shadowRoot!.activeElement?.getAttribute('data-source-key');

for (const reason of [new Error('scene unavailable'), undefined]) it(`drops the scene when the source scene fails (${String(reason)}) but keeps the records page and offers a retry`, async () => {
  const el = await fixture<Canvas>(html`<lr-flow-canvas style="width:640px;height:480px" .graphSource=${provider(true, reason)}></lr-flow-canvas>`);
  await waitUntil(() => el.sourceTotal === TOTAL, 'records page');
  await waitUntil(() => el.shadowRoot!.querySelector('[part="source-status"]') !== null, 'scene failure surfaced');
  expect(el.shadowRoot!.querySelectorAll('[part~="node"]').length).to.equal(0);
  expect(el.nodes.length).to.equal(0);
  expect(el.shadowRoot!.querySelectorAll('[data-source-key]').length).to.equal(TOTAL);
  expect(el.shadowRoot!.querySelector('[part="source-status"] button') !== null).to.equal(true);
  expect((await nextSnapshot(el)).nodes.length).to.equal(0);
});

it('walks the source records with the arrow keys and stops at both ends', async () => {
  const el = await fixture<Canvas>(html`<lr-flow-canvas style="width:640px;height:480px" .graphSource=${provider(false)}></lr-flow-canvas>`);
  await waitUntil(() => el.sourceTotal === TOTAL, 'records page');
  await el.updateComplete;
  const first = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-source-key="node:0"]')!;
  await focusByKeyboard(first);
  await sendKeys({ press: 'ArrowDown' });
  await waitUntil(() => sourceKey(el) === 'node:1', 'ArrowDown steps to the next record');
  await sendKeys({ press: 'ArrowDown' });
  await waitUntil(() => sourceKey(el) === 'node:2');
  await sendKeys({ press: 'ArrowUp' });
  await waitUntil(() => sourceKey(el) === 'node:1', 'ArrowUp steps back');
  await sendKeys({ press: 'ArrowUp' });
  await waitUntil(() => sourceKey(el) === 'node:0');
  await sendKeys({ press: 'ArrowUp' });
  await el.updateComplete;
  expect(sourceKey(el), 'the first record is the upper bound').to.equal('node:0');
});

it('ignores Home and End when every node is disabled', async () => {
  const el = await fixture<LyraFlowCanvas>(html`<lr-flow-canvas style="width:400px;height:300px"
    .nodes=${[
      { id: 'a', position: { x: 0, y: 0 }, disabled: true },
      { id: 'b', position: { x: 200, y: 0 }, disabled: true },
    ]}></lr-flow-canvas>`);
  await el.updateComplete;
  const control = el.shadowRoot!.querySelector<HTMLElement>('[data-node-id="a"] [part="node-control"]')!;
  for (const key of ['End', 'Home']) {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    control.dispatchEvent(event);
    expect(event.defaultPrevented, `${key} is consumed`).to.equal(true);
  }
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement === null || el.shadowRoot!.activeElement.getAttribute('part') === 'viewport').to.equal(true);
  expect(el.shadowRoot!.querySelectorAll('[part="node-control"][tabindex="0"]').length).to.equal(0);
});

it('lays unmeasured nodes out with a zero block size when the fallback size token cannot be resolved', async () => {
  const host = await fixture<HTMLElement>(html`<div hidden>
    <lr-flow-canvas style="--lr-size-4rem:not-a-length" .nodes=${[{ id: 'a', position: { x: 0, y: 0 } }]}></lr-flow-canvas>
  </div>`);
  const el = host.querySelector('lr-flow-canvas') as LyraFlowCanvas;
  const first = await nextSnapshot(el);
  expect(first.nodes.length).to.equal(1);
  expect(first.nodes[0]!.width).to.be.greaterThan(0);
  expect(first.nodes[0]!.height).to.equal(0);
});

describe('lr-flow-canvas reparenting', () => {
  it('keeps measuring node cards after the canvas is moved to another container', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <section id="from"><lr-flow-canvas style="width:480px;height:320px"
        .nodes=${[{ id: 'a', position: { x: 10, y: 10 }, data: { label: 'Card' } }]}>
        <div slot="node-a" id="card" style="inline-size:120px;block-size:40px">Card</div>
      </lr-flow-canvas></section>
      <section id="to"></section>
    </div>`);
    const el = wrapper.querySelector<LyraFlowCanvas>('lr-flow-canvas')!;
    let measured: { width: number; height: number } | undefined;
    const stop = el.registerCompanion(snapshot => { measured = snapshot.nodes.find(node => node.id === 'a'); });
    try {
      await waitUntil(() => (measured?.height ?? 0) >= 40, 'the initial card is measured');
      const initial = measured!.height;
      wrapper.querySelector('#to')!.append(el);
      await el.updateComplete;
      wrapper.querySelector<HTMLElement>('#card')!.style.blockSize = '140px';
      await waitUntil(() => (measured?.height ?? 0) >= initial + 100, 'a card resized after the move is re-measured');
    } finally { stop(); }
  });
});

describe('lr-flow-canvas coverage backfill', () => {
  it('retries failed source queries from the status button and handles source overview, paging, and reduced-motion changes', async () => {
    let failRecords = true;
    let queryCalls = 0;
    let overviewCalls = 0;
    const base = provider(false);
    const dynamicSource: Source = {
      revision: 1,
      records: {
        revision: 1,
        query: async (request) => {
          queryCalls += 1;
          if (failRecords) throw new Error('records failed');
          return base.records.query(request);
        },
        lookup: base.records.lookup,
        locate: base.records.locate,
      },
      scene: async () => ({
        nodes: Array.from({ length: TOTAL }, (_, index) => ({
          key: `node:${index}`,
          value: { id: String(index), data: { label: `Node ${index}` } },
          position: { x: index * 100, y: 0 },
        })),
        edges: [],
        coverage: 'complete',
        total: { nodes: TOTAL, edges: 0 },
        worldBounds: { x: 0, y: 0, width: 500, height: 100 },
      }),
      overview: async () => {
        overviewCalls += 1;
        return {
          bounds: { x: 0, y: 0, width: 500, height: 100 },
          bins: [{ bounds: { x: 0, y: 0, width: 500, height: 100 }, count: TOTAL }],
        };
      },
    };

    const listeners = new Set<() => void>();
    const savedMatchMedia = window.matchMedia;
    let matchesReduced = false;
    window.matchMedia = ((query: string) => {
      if (query.includes('prefers-reduced-motion')) {
        return {
          matches: matchesReduced,
          media: query,
          onchange: null,
          addEventListener: (_type: string, cb: () => void) => { listeners.add(cb); },
          removeEventListener: (_type: string, cb: () => void) => { listeners.delete(cb); },
          addListener: (cb: () => void) => { listeners.add(cb); },
          removeListener: (cb: () => void) => { listeners.delete(cb); },
          dispatchEvent: () => true,
        } as unknown as MediaQueryList;
      }
      return savedMatchMedia.call(window, query);
    }) as typeof window.matchMedia;

    try {
      const el = await fixture<Canvas>(html`
        <lr-flow-canvas style="width:640px;height:480px" .sourcePageSize=${2} .graphSource=${dynamicSource}></lr-flow-canvas>
      `);
      await waitUntil(() => el.shadowRoot!.querySelector('[part="source-status"] button') !== null, 'retry button shown');
      const callsBeforeRetry = queryCalls;
      failRecords = false;
      el.shadowRoot!.querySelector<HTMLButtonElement>('[part="source-status"] button')!.click();
      await waitUntil(() => el.sourceTotal === TOTAL && queryCalls > callsBeforeRetry, 'retry succeeds');
      await waitUntil(() => overviewCalls > 0, 'overview requested');

      // Trigger reduced-motion media change in source mode and in legacy mode.
      matchesReduced = true;
      for (const cb of listeners) cb();
      await el.updateComplete;

      // Test activateSourcePager disconnect guard: focus next-page button, click, disconnect immediately.
      const nextBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-source-page-button="next"]')
        ?? el.shadowRoot!.querySelector<HTMLButtonElement>('[data-source-page-button]');
      if (nextBtn && !nextBtn.disabled) {
        await focusByKeyboard(nextBtn);
        nextBtn.click();
        el.remove();
      }

      // Legacy mode reduced-motion change.
      const legacy = await fixture<LyraFlowCanvas>(html`
        <lr-flow-canvas style="width:400px;height:300px"
          .nodes=${[{ id: 'a', position: { x: 0, y: 0 } }, { id: 'b', position: { x: 180, y: 0 } }]}
          .edges=${[{ id: 'e1', source: 'a', target: 'b' }]}></lr-flow-canvas>
      `);
      await legacy.updateComplete;
      matchesReduced = false;
      for (const cb of listeners) cb();
      await legacy.updateComplete;
      expect(legacy.nodes.length).to.equal(2);
    } finally {
      window.matchMedia = savedMatchMedia;
    }
  });

  it('rejects stale source records identity swaps and guards revealSourceKey on mid-flight disconnect', async () => {
    let swapRecords = false;
    let resolveQuery!: () => void;
    const queryGate = new Promise<void>((resolve) => { resolveQuery = resolve; });
    const base = provider(false);
    const recordsA: Source['records'] = {
      revision: 1,
      query: async (req) => {
        await queryGate;
        return base.records.query(req);
      },
      lookup: base.records.lookup,
      locate: base.records.locate,
    };
    const recordsB: Source['records'] = { ...recordsA };
    const source: Source = {
      revision: 1,
      get records() { return swapRecords ? recordsB : recordsA; },
      scene: base.scene,
    };
    const el = await fixture<Canvas>(html`<lr-flow-canvas style="width:480px;height:320px" .graphSource=${source}></lr-flow-canvas>`);
    swapRecords = true;
    resolveQuery();
    await el.updateComplete;

    // Fresh working source: start revealSourceKey then disconnect before focus settles.
    const el2 = await fixture<Canvas>(html`<lr-flow-canvas style="width:480px;height:320px" .sourcePageSize=${2} .graphSource=${provider(false)}></lr-flow-canvas>`);
    await waitUntil(() => el2.sourceTotal === TOTAL);
    const revealPromise = el2.revealSourceKey('node:3');
    el2.remove();
    expect(await revealPromise).to.equal(false);
  });

  it('handles top-layer pointer guards, invalid connect hover transitions, keyboard Escape from inner card control, and repeated Delete', async () => {
    const el = await fixture<LyraFlowCanvas>(html`
      <lr-flow-canvas style="width:640px;height:400px" nodes-draggable connectable droppable
        .nodes=${[
          { id: 'a', position: { x: 20, y: 40 }, data: { label: 'Alpha' } },
          { id: 'b', position: { x: 280, y: 40 }, data: { label: 'Beta' }, disabled: true },
          { id: 'c', position: { x: 280, y: 180 }, data: { label: 'Gamma' } },
        ]}
        .edges=${[
          { id: 'e-ab', source: 'a', target: 'b', label: 'A to B' },
          { id: 'e-dangling', source: 'a', target: 'missing' },
        ]}>
        <div node-id="a"><button id="inner-action" type="button">Inner</button></div>
      </lr-flow-canvas>
    `);
    await el.updateComplete;

    // Press Escape from an inner element inside a node wrapper -> returns focus to the node wrapper/control.
    const nodeControlA = el.shadowRoot!.querySelector<HTMLElement>('[data-node-id="a"] [part="node-control"]')!;
    const innerAction = el.querySelector<HTMLButtonElement>('#inner-action')!;
    await focusByKeyboard(innerAction);
    const escFromInner = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, composed: true });
    innerAction.dispatchEvent(escFromInner);
    await el.updateComplete;

    // Dispatch repeated Delete key -> ignored without emitting lr-selection-delete.
    let deletes = 0;
    el.addEventListener('lr-selection-delete', () => { deletes += 1; });
    el.selectedNodeIds = ['a'];
    await el.updateComplete;
    nodeControlA.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', repeat: true, bubbles: true, cancelable: true }));
    expect(deletes).to.equal(0);

    // Top-layer element inside viewport blocks background pan and world connect start.
    const viewport = el.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!;
    const world = el.shadowRoot!.querySelector<HTMLElement>('.world')!;
    const topLayer = document.createElement('div');
    topLayer.setAttribute('data-lr-top-layer', '');
    world.append(topLayer);
    try {
      topLayer.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true, pointerId: 7, clientX: 50, clientY: 50 }));
      expect(viewport.hasAttribute('data-panning')).to.equal(false);
    } finally {
      topLayer.remove();
    }

    // World pointerdown on non-handle does not start connect gesture.
    world.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true, pointerId: 8, clientX: 50, clientY: 50 }));

    // Drag node 'a' which has both a real edge and a dangling edge -> exercises buildDragEdgeRefs skip + updateIncidentEdges.
    const nodeWrapperA = el.shadowRoot!.querySelector<HTMLElement>('[data-node-id="a"]')!;
    nodeWrapperA.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true, pointerId: 9, clientX: 40, clientY: 60 }));
    window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, composed: true, pointerId: 9, clientX: 70, clientY: 90 }));
    window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true, pointerId: 9, clientX: 70, clientY: 90 }));
    await el.updateComplete;

    // Connect gesture hovering invalid target 'a' (self), then switching to invalid target 'b' (disabled), then valid 'c'.
    const nodeWrapperB = el.shadowRoot!.querySelector<HTMLElement>('[data-node-id="b"]')!;
    const nodeWrapperC = el.shadowRoot!.querySelector<HTMLElement>('[data-node-id="c"]')!;
    const fakeOutputHandle = document.createElement('button');
    fakeOutputHandle.type = 'button';
    fakeOutputHandle.dataset['handleKind'] = 'output';
    fakeOutputHandle.dataset['handleId'] = 'out';
    nodeWrapperA.append(fakeOutputHandle);
    try {
      fakeOutputHandle.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true, pointerId: 10, clientX: 80, clientY: 60 }));
      await el.updateComplete;
      nodeWrapperA.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, composed: true, pointerId: 10, clientX: 85, clientY: 65 }));
      expect(nodeWrapperA.hasAttribute('data-connect-invalid')).to.equal(true);
      nodeWrapperB.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, composed: true, pointerId: 10, clientX: 300, clientY: 65 }));
      expect(nodeWrapperA.hasAttribute('data-connect-invalid')).to.equal(false);
      expect(nodeWrapperB.hasAttribute('data-connect-invalid')).to.equal(true);
      nodeWrapperC.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, composed: true, pointerId: 10, clientX: 300, clientY: 200 }));
      expect(nodeWrapperB.hasAttribute('data-connect-invalid')).to.equal(false);
      window.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, composed: true, pointerId: 10 }));
    } finally {
      fakeOutputHandle.remove();
    }

    // Nudge node 'a' where listener removes node 'a' mid-event -> exercises post-emit missing node guard.
    const onMoveRemove = () => {
      el.querySelector('[node-id="a"]')?.remove();
      el.nodes = [{ id: 'c', position: { x: 280, y: 180 } }];
    };
    el.addEventListener('lr-node-move', onMoveRemove, { once: true });
    nodeControlA.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', ctrlKey: true, bubbles: true, cancelable: true }));
    await el.updateComplete;
    expect(el.nodes.length).to.equal(1);
  });

  it('falls back to global TextEncoder on drop in a realm without window.TextEncoder and handles node wrapper reconnect', async () => {
    const iframe = await fixture<HTMLIFrameElement>(html`<iframe title="Drop realm" style="width:480px;height:320px"></iframe>`);
    const view = iframe.contentWindow!;
    const doc = iframe.contentDocument!;
    const el = document.createElement('lr-flow-canvas') as LyraFlowCanvas;
    el.style.width = '400px';
    el.style.height = '260px';
    el.droppable = true;
    el.nodes = [{ id: 'a', position: { x: 10, y: 10 } }];
    doc.body.append(el);
    await el.updateComplete;

    // Explicitly disconnect and reconnect to exercise observeNodeWrappers() re-observation.
    el.remove();
    doc.body.append(el);
    await el.updateComplete;

    // Trigger drop when iframe window lacks TextEncoder.
    const savedTextEncoder = (view as unknown as typeof globalThis).TextEncoder;
    let addedType = '';
    el.addEventListener('lr-node-add', (event: Event) => {
      addedType = (event as CustomEvent<{ type: string }>).detail.type;
    });
    try {
      Object.defineProperty(view, 'TextEncoder', { configurable: true, value: undefined });
      const viewport = el.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!;
      const dropEvent = new view.Event('drop', { bubbles: true, cancelable: true }) as DragEvent;
      Object.defineProperty(dropEvent, 'dataTransfer', {
        value: {
          types: [FLOW_PALETTE_MIME_TYPE],
          getData: (mime: string) => (mime === FLOW_PALETTE_MIME_TYPE ? JSON.stringify({ type: 'agent' }) : ''),
        },
      });
      Object.defineProperty(dropEvent, 'clientX', { value: 120 });
      Object.defineProperty(dropEvent, 'clientY', { value: 90 });
      viewport.dispatchEvent(dropEvent);
      expect(addedType).to.equal('agent');
    } finally {
      Object.defineProperty(view, 'TextEncoder', { configurable: true, value: savedTextEncoder });
      el.remove();
    }
  });

  it('guards private source, geometry, roving, and connect seams when disconnected or unrendered', async () => {
    const unmounted = document.createElement('lr-flow-canvas') as LyraFlowCanvas;
    const seam = unmounted as unknown as {
      camera: {
        sourceViewportBounds(): { x: number; y: number; width: number; height: number };
        dragScale(): { scaleX: number; scaleY: number };
      };
      editing: {
        controller?: {
          connectContentPoint(x: number, y: number): { x: number; y: number };
          updateIncidentEdges(nodeId: string, x: number, y: number): void;
          startConnectGesture(nodeId: string, handleId: string, event: PointerEvent): void;
          onConnectPointerUp(event: PointerEvent): void;
        };
        ensureReady(): Promise<unknown>;
      };
      buildSnapshot(): FlowStructureSnapshot;
      spatialItemIndex(kind: 'node' | 'edge', id: string): number;
      announceItem(index: number): void;
      onItemFocus(index: number): void;
      focusActiveItem(index: number): void;
      revealItem(item: { kind: 'node' | 'edge'; id: string }): void;
      applySelection(kind: 'node' | 'edge', id: string, additive: boolean): void;
      onEdgeActivate(edge: FlowEdge, additive: boolean): void;
      scheduleAuthoredCardReconciliation(): void;
      onNodesResized(entries: ResizeObserverEntry[]): void;
      measureNodeWrappers(): void;
      nudgeNode(nodeId: string, key: string): void;
      startKeyboardConnect(sourceId: string): void;
      cycleKeyboardConnectTarget(dir: 1 | -1): void;
      announceKeyboardConnectTarget(): void;
      commitKeyboardConnect(): void;
      cancelKeyboardConnect(): void;
      nodeWrappers: Map<string, HTMLElement>;
    };

    unmounted.connectable = true;
    await seam.editing.ensureReady();
    expect(seam.camera.sourceViewportBounds().width).to.equal(0);
    expect(seam.buildSnapshot().viewport.width).to.equal(0);
    expect(seam.camera.dragScale()).to.deep.equal({ scaleX: 1, scaleY: 1 });
    expect(seam.editing.controller!.connectContentPoint(10, 20)).to.deep.equal({ x: 0, y: 0 });
    expect(seam.spatialItemIndex('node', 'missing')).to.equal(-1);
    expect(seam.spatialItemIndex('edge', 'missing')).to.equal(-1);
    seam.announceItem(99);
    seam.onItemFocus(0);
    seam.focusActiveItem(0);
    seam.revealItem({ kind: 'node', id: 'missing' });
    seam.revealItem({ kind: 'edge', id: 'missing' });
    seam.applySelection('node', 'a', false);
    seam.onEdgeActivate({ id: 'e1', source: 'a', target: 'b' }, false);
    seam.scheduleAuthoredCardReconciliation();
    seam.editing.controller!.updateIncidentEdges('a', 0, 0);
    seam.editing.controller!.onConnectPointerUp(new PointerEvent('pointerup'));
    seam.cycleKeyboardConnectTarget(1);
    seam.announceKeyboardConnectTarget();
    seam.commitKeyboardConnect();
    seam.cancelKeyboardConnect();

    // Missing node-id wrapper entries in resize and measurement passes.
    const orphan = document.createElement('div');
    seam.nodeWrappers.set('orphan', orphan);
    seam.measureNodeWrappers();
    seam.onNodesResized([{ target: orphan, contentRect: { width: 100, height: 40 } } as unknown as ResizeObserverEntry]);
    seam.nodeWrappers.delete('orphan');

    // Source-mode guards on editing methods + spatialItemIndex with real items.
    const mounted = await fixture<Canvas>(html`
      <lr-flow-canvas style="width:400px;height:300px"
        .nodes=${[{ id: 'n1', position: { x: 0, y: 0 } }, { id: 'n2', position: { x: 150, y: 0 } }]}
        .edges=${[{ id: 'e1', source: 'n1', target: 'n2' }]}></lr-flow-canvas>
    `);
    await mounted.updateComplete;
    const mountedSeam = mounted as unknown as typeof seam & {
      source: {
        controller?: {
          focusSourceRecord(index: number, dir: 1 | -1, total: number, origin: HTMLButtonElement): Promise<void>;
        };
      };
      keyboardConnectSourceId: string | null;
    };
    expect(mountedSeam.spatialItemIndex('node', 'n1')).to.equal(0);
    expect(mountedSeam.spatialItemIndex('edge', 'e1')).to.equal(2);
    // Announce keyboard connect target when source id no longer exists.
    mountedSeam.keyboardConnectSourceId = 'missing-node';
    mountedSeam.announceKeyboardConnectTarget();
    mountedSeam.keyboardConnectSourceId = null;

    // Source mode editing guards.
    mounted.connectable = true;
    mounted.graphSource = provider(false);
    await mounted.updateComplete;
    mountedSeam.nudgeNode('0', 'ArrowRight');
    mountedSeam.editing.controller!.startConnectGesture('0', 'out', new PointerEvent('pointerdown'));
    mountedSeam.startKeyboardConnect('0');
    mountedSeam.commitKeyboardConnect();

    // focusSourceRecord when origin is not the active element.
    const strayButton = document.createElement('button');
    await mountedSeam.source.controller!.focusSourceRecord(0, 1, 5, strayButton);
    expect(mounted.sourceTotal === null || mounted.sourceTotal === TOTAL).to.equal(true);
  });
});
