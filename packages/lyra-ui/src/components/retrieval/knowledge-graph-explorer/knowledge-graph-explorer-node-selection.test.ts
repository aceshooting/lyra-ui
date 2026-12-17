import { expectLabelInName, reviewComponentLabels } from '../../../../test/reviewed-labels.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil, aTimeout } from '@open-wc/testing';
import '../../lr-knowledge-graph-explorer.js';
import type { LyraKnowledgeGraphExplorer } from '../../lr-knowledge-graph-explorer.js';
import type { LyraGraph } from '../graph/graph.class.js';
import { LyraGraph as LyraGraphElement } from '../graph/graph.class.js';
import type { LyraPopover } from '../../overlays/overlay/popover.class.js';
import type { LyraNeighborList } from '../neighbor-list/neighbor-list.class.js';
import type { LyraInput } from '../../forms/input/input.class.js';
import { NODE_COUNT_TIMEOUT, nodes, links, graphEl } from '../../../../test/knowledge-graph-explorer-fixtures.js';
import { sinkElement, sinkTexts, nodeTypes, graphNodeEls, settledFixture } from '../../../../test/knowledge-graph-explorer-fixtures.js';

// Locale/numbering fixtures intentionally use English fallback text.
expectLocaleFallback('tr', [
  'graphExplorerLabel',
  'graphExplorerSearchPlaceholder',
  'fieldRequired',
  'graphLegendLabel',
  'loading',
  'popover',
  'graphDiagram',
  'graphNode',
  'graphItemAnnouncement',
  'graphDataList',
  'viewerSearchMatchCount',
  'graphExplorerSearchResultsLabel',
]);

describe('lr-knowledge-graph-explorer: node, selection', () => {
  it('uses accessibleLabel over id in the rendered search-result text when label is absent', async () => {
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        .nodes=${[{ id: 'marie', accessibleLabel: 'Marie Curie, chemist' }]}
        .edges=${[]}
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    await el.updateComplete;
    await waitUntil(() => graphNodeEls(el).length === 1, undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    const searchInput = el.shadowRoot!.querySelector(
      '[part="search"]'
    ) as LyraInput;
    const native = searchInput.shadowRoot!.querySelector(
      'input'
    ) as HTMLInputElement;
    native.value = 'marie';
    native.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    const result = el.shadowRoot!.querySelector(
      '[part="search-result"] button'
    ) as HTMLButtonElement;
    expect(result.textContent?.trim()).to.equal('Marie Curie, chemist');
  });

  it('focuses and opens a valid selectedNodeId assigned after mount', async () => {
    const el = await settledFixture();
    el.selectedNodeId = 'polonium';
    await el.updateComplete;
    const popover = el.shadowRoot!.querySelector(
      '[part="detail-popover"]'
    ) as LyraPopover;
    await waitUntil(() => popover.open, undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    expect(popover.accessibleLabel).to.equal('Polonium');
  });

  it('fit() and resetView() drive the real lr-graph camera and focusNode() centers without selecting', async () => {
    const el = await settledFixture();
    const graph = graphEl(el);
    const originalFit = LyraGraphElement.prototype.fit;
    const fits: Array<{ host: unknown; options: { padding?: number } | undefined }> = [];
    LyraGraphElement.prototype.fit = function (this: LyraGraph, options) {
      fits.push({ host: this, options });
      return originalFit.call(this, options);
    };
    try {
      el.fit({ padding: 12 });
      el.resetView();
    } finally {
      LyraGraphElement.prototype.fit = originalFit;
    }
    expect(fits.length).to.equal(2);
    expect(fits.every((call) => call.host === graph)).to.equal(true);
    expect(fits.map((call) => call.options)).to.deep.equal([{ padding: 12 }, undefined]);

    expect(await el.focusNode('marie')).to.equal(true);
    expect(await el.focusNode('no-such-node')).to.equal(false);
    expect(el.selectedNodeId).to.equal(null);
    expect(
      el.shadowRoot!.querySelector('[part="detail-popover"]')?.hasAttribute('open') ?? false
    ).to.equal(false);
  });

  it('focusNode() resolves false for a node hidden by hiddenTypes', async () => {
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        .nodes=${nodes}
        .edges=${links}
        .nodeTypes=${nodeTypes}
        .hiddenTypes=${['person']}
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    await el.updateComplete;
    expect(await el.focusNode('marie')).to.equal(false);
    expect(await el.focusNode('polonium')).to.equal(true);
  });

  it('does not emit selection-change for host-driven selectedNodeId assignments', async () => {
    const el = await settledFixture();
    let eventCount = 0;
    el.addEventListener('lr-selection-change', () => eventCount++);

    el.selectedNodeId = 'polonium';
    await el.updateComplete;
    el.selectedNodeId = null;
    await el.updateComplete;

    expect(eventCount).to.equal(0);
  });

  it('normalizes a blank or whitespace selectedNodeId to no selection and closes the detail popover', async () => {
    const el = await settledFixture();
    el.selectedNodeId = 'polonium';
    await el.updateComplete;
    const popover = el.shadowRoot!.querySelector('[part="detail-popover"]') as LyraPopover;
    const graph = graphEl(el);
    expect(graph.dimmedNodeIds).to.deep.equal(['pierre']);
    let eventCount = 0;
    el.addEventListener('lr-selection-change', () => eventCount++);
    for (const blank of ['', '   ']) {
      el.selectedNodeId = blank;
      await el.updateComplete;
      expect(el.selectedNodeId, JSON.stringify(blank)).to.equal(null);
      expect(popover.open, JSON.stringify(blank)).to.equal(false);
      expect(graph.dimmedNodeIds, JSON.stringify(blank)).to.deep.equal([]);
    }
    expect(eventCount).to.equal(0);
  });

  it('does not revive stale property-driven selection work after an away-and-back supersession', async () => {
    const el = await settledFixture();
    const resolvers = new Map<string, (value: boolean) => void>();
    graphEl(el).focusNode = (id: string) =>
      new Promise<boolean>((resolve) => {
        resolvers.set(id, resolve);
      });
    el.selectedNodeId = 'marie';
    await el.updateComplete;
    await waitUntil(() => resolvers.has('marie'), undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    el.selectedNodeId = null;
    await el.updateComplete;
    el.selectedNodeId = 'polonium';
    await el.updateComplete;
    await waitUntil(() => resolvers.has('polonium'), undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    resolvers.get('marie')!(true);
    await aTimeout(0);
    const popover = el.shadowRoot!.querySelector(
      '[part="detail-popover"]'
    ) as LyraPopover;
    expect(popover.open).to.be.false;
    resolvers.get('polonium')!(true);
    await waitUntil(() => popover.open, undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    expect(popover.accessibleLabel).to.equal('Polonium');
  });

  it('does not let a stale async activation reopen details for an obsolete selection', async () => {
    const el = await settledFixture();
    const graph = graphEl(el);
    const resolvers = new Map<string, (value: boolean) => void>();
    graph.focusNode = (id: string) =>
      new Promise<boolean>((resolve) => {
        resolvers.set(id, resolve);
      });
    const activate = (
      el as unknown as { activateEntity(id: string): Promise<void> }
    ).activateEntity.bind(el);
    const first = activate('marie');
    const second = activate('polonium');
    resolvers.get('polonium')!(true);
    await second;
    const popover = el.shadowRoot!.querySelector(
      '[part="detail-popover"]'
    ) as LyraPopover;
    expect(popover.accessibleLabel).to.equal('Polonium');
    resolvers.get('marie')!(true);
    await first;
    expect(el.selectedNodeId).to.equal('polonium');
    expect(popover.accessibleLabel).to.equal('Polonium');
  });

  it('keeps details closed when graph focus rejects an invisible or unavailable node', async () => {
    const el = await settledFixture();
    graphEl(el).focusNode = async () => false;
    await (
      el as unknown as { activateEntity(id: string): Promise<void> }
    ).activateEntity('marie');
    expect(
      (el.shadowRoot!.querySelector('[part="detail-popover"]') as LyraPopover)
        .open
    ).to.be.false;
  });

  it('pins/unpins nodes, emits lr-pin-change, and reveals "Find path" only at exactly two pins', async () => {
    const el = await settledFixture();
    el.selectedNodeId = 'marie';
    await el.updateComplete;

    let listener = oneEvent(el, 'lr-pin-change');
    (
      el.shadowRoot!.querySelector(
        '[part="detail-card"] lr-button[slot="actions"]'
      ) as HTMLElement
    ).click();
    let event = await listener;
    expect(event.detail).to.deep.equal({ pinnedNodeIds: ['marie'] });
    expect(el.pinnedNodeIds).to.deep.equal(['marie']);
    expect(el.shadowRoot!.querySelector('[part="pinned"]')).to.exist;
    expect(sinkTexts().at(-1)).to.equal('Marie Curie pinned');
    const pinMirror = el.shadowRoot!.querySelector(
      '[part="pinned"] + .sr-only'
    )!;
    expect(pinMirror.getAttribute('role')).to.equal(null);
    expect(pinMirror.getAttribute('aria-live')).to.equal(null);
    expect(pinMirror.getAttribute('aria-hidden')).to.equal('true');
    // Only one pin so far -- no "Find path" action yet.
    const pinnedRow = () =>
      el.shadowRoot!.querySelector('[part="pinned"]') as HTMLElement;
    expect(pinnedRow().querySelectorAll('lr-button').length).to.equal(0);

    el.pinnedNodeIds = ['marie', 'pierre'];
    await el.updateComplete;
    const findPathButton = pinnedRow().querySelector(
      'lr-button'
    ) as HTMLElement;
    expect(findPathButton != null).to.equal(true);
    const pathListener = oneEvent(el, 'lr-path-request');
    findPathButton.click();
    const pathEvent = await pathListener;
    expect(pathEvent.detail).to.deep.equal({
      sourceNodeId: 'marie',
      targetNodeId: 'pierre',
    });

    listener = oneEvent(el, 'lr-pin-change');
    const chip = pinnedRow().querySelector('lr-chip') as HTMLElement;
    (
      chip.shadowRoot!.querySelector('[part="remove-button"]') as HTMLElement
    ).click();
    event = await listener;
    expect(event.detail.pinnedNodeIds).to.have.members(['pierre']);
  });

  it('routes deferred path loading and failure messages through the shared announcement sink', async () => {
    const el = await fixture<LyraKnowledgeGraphExplorer>(html`<lr-knowledge-graph-explorer
      .strings=${{ loading: 'Preparing route', statusError: 'Route unavailable' }}></lr-knowledge-graph-explorer>`);
    const probe = el as unknown as { loadOptionalPath(): Promise<void> };
    let rejectPath!: (reason: Error) => void;
    probe.loadOptionalPath = () => new Promise<void>((_resolve, reject) => { rejectPath = reject; });
    el.path = [{ kind: 'node', node: { id: 'marie', label: 'Marie Curie' } }];
    await waitUntil(() => el.shadowRoot!.querySelector('[part="path"]')?.textContent === 'Preparing route');
    expect(el.shadowRoot!.querySelector('[part="path"]')?.getAttribute('role')).to.equal(null);
    expect(sinkTexts().at(-1)).to.equal('Preparing route');
    rejectPath(new Error('unavailable'));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="path"]')?.textContent).to.equal('Route unavailable');
    expect(el.shadowRoot!.querySelector('[part="path"]')?.getAttribute('role')).to.equal(null);
    expect(sinkTexts().at(-1)).to.equal('Route unavailable');
  });

  it('releases and reacquires its shared announcement sink across disconnect and reconnect', async () => {
    const el = (await fixture(
      html`<lr-knowledge-graph-explorer></lr-knowledge-graph-explorer>`
    )) as LyraKnowledgeGraphExplorer;
    expect(sinkElement() !== null).to.be.true;
    el.remove();
    expect(sinkElement() === null).to.be.true;
    document.body.append(el);
    expect(sinkElement() !== null).to.be.true;
    el.remove();
    expect(sinkElement() === null).to.be.true;
  });

  it('settles skeleton frames on owner pagehide/adoption and resumes preset activation on reconnect', async () => {
    type ExplorerInternals = {
      activationGeneration: number;
      activatePresetWhenGraphReady(
        id: string,
        graph: LyraGraph,
        generation: number
      ): Promise<void>;
      activateEntity(id: string): Promise<void>;
    };
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        .nodes=${nodes}
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    await el.updateComplete;
    el.remove();
    const iframe = (await fixture(
      html`<iframe></iframe>`
    )) as HTMLIFrameElement;
    const frameDocument = iframe.contentDocument!;
    const frameWindow = iframe.contentWindow!;
    const originalMainRequest = window.requestAnimationFrame;
    const originalMainCancel = window.cancelAnimationFrame;
    const originalFrameRequest = frameWindow.requestAnimationFrame;
    const originalFrameCancel = frameWindow.cancelAnimationFrame;
    const mainFrames = new Map<number, FrameRequestCallback>();
    const frameFrames = new Map<number, FrameRequestCallback>();
    const frameCancellations: number[] = [];
    let mainHandle = 6600;
    let frameHandle = 7600;

    window.requestAnimationFrame = ((callback: FrameRequestCallback) => {
      const handle = ++mainHandle;
      mainFrames.set(handle, callback);
      return handle;
    }) as typeof window.requestAnimationFrame;
    window.cancelAnimationFrame = ((handle: number) => {
      mainFrames.delete(handle);
    }) as typeof window.cancelAnimationFrame;
    frameWindow.requestAnimationFrame = ((callback: FrameRequestCallback) => {
      const handle = ++frameHandle;
      frameFrames.set(handle, callback);
      return handle;
    }) as typeof frameWindow.requestAnimationFrame;
    frameWindow.cancelAnimationFrame = ((handle: number) => {
      frameCancellations.push(handle);
      frameFrames.delete(handle);
    }) as typeof frameWindow.cancelAnimationFrame;

    try {
      frameDocument.adoptNode(el);
      expect(
        frameFrames.size,
        'detached adoption must not start skeleton polling'
      ).to.equal(0);
      frameDocument.body.append(el);
      const internals = el as unknown as ExplorerInternals;
      Object.defineProperty(el, 'selectedNodeId', {
        configurable: true,
        writable: true,
        value: 'marie',
      });
      let activations = 0;
      internals.activateEntity = async () => {
        activations += 1;
      };
      const fakeGraph = {
        updateComplete: Promise.resolve(true),
        isConnected: true,
        shadowRoot: {
          querySelector: (selector: string) =>
            selector === 'lr-skeleton' ? ({} as Element) : null,
        },
      } as unknown as LyraGraph;
      const originalPresetActivation =
        internals.activatePresetWhenGraphReady.bind(el);

      const firstGeneration = ++internals.activationGeneration;
      const pagehidePending = originalPresetActivation(
        'marie',
        fakeGraph,
        firstGeneration
      );
      await Promise.resolve();
      await Promise.resolve();
      expect(
        mainFrames.size,
        'the parent window must not own an iframe skeleton frame'
      ).to.equal(0);
      expect(frameFrames.size).to.equal(1);
      const [pagehideHandle, pagehideStaleFrame] = Array.from(
        frameFrames.entries()
      )[0]!;

      frameWindow.dispatchEvent(new Event('pagehide'));
      expect(frameCancellations).to.include(pagehideHandle);
      const settledOnPagehide = await Promise.race([
        pagehidePending.then(() => true),
        // wait-reason: timeout guard inside a race; the race settles as soon as the pending wait resolves
        aTimeout(100).then(() => false),
      ]);
      expect(
        settledOnPagehide,
        'owner pagehide resolves the pending skeleton wait'
      ).to.be.true;
      pagehideStaleFrame(0);
      expect(activations, 'a page-hidden realm callback stays inert').to.equal(
        0
      );

      const secondGeneration = ++internals.activationGeneration;
      const adoptionPending = originalPresetActivation(
        'marie',
        fakeGraph,
        secondGeneration
      );
      await Promise.resolve();
      await Promise.resolve();
      expect(frameFrames.size).to.equal(1);
      const [adoptionHandle, adoptionStaleFrame] = Array.from(
        frameFrames.entries()
      )[0]!;

      document.adoptNode(el);
      expect(
        frameCancellations,
        'adoption cancels through the retained iframe owner'
      ).to.include(adoptionHandle);
      expect(
        mainFrames.size,
        'detached adoption must not re-arm preset activation'
      ).to.equal(0);
      const settledOnAdoption = await Promise.race([
        adoptionPending.then(() => true),
        // wait-reason: timeout guard inside a race; the race settles as soon as the pending wait resolves
        aTimeout(100).then(() => false),
      ]);
      expect(settledOnAdoption, 'adoption resolves the pending skeleton wait')
        .to.be.true;
      adoptionStaleFrame(0);
      expect(
        activations,
        'a canceled source-realm frame cannot activate the adopted explorer'
      ).to.equal(0);

      let reconnectActivations = 0;
      internals.activatePresetWhenGraphReady = async () => {
        reconnectActivations += 1;
      };
      document.body.append(el);
      expect(
        reconnectActivations,
        'reconnect resumes the selected preset in the destination'
      ).to.equal(1);
    } finally {
      el.remove();
      window.requestAnimationFrame = originalMainRequest;
      window.cancelAnimationFrame = originalMainCancel;
      frameWindow.requestAnimationFrame = originalFrameRequest;
      frameWindow.cancelAnimationFrame = originalFrameCancel;
      iframe.remove();
    }
  });

  it('uses the owner microtask and recognizes an iframe-realm graph node during direct activation', async () => {
    type ExplorerInteractionInternals = {
      activateEntity(id: string): Promise<void>;
      resolveDirectClickAnchor(event: MouseEvent): {
        x: number;
        y: number;
        width: number;
        height: number;
      };
    };
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        .nodes=${nodes}
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    await el.updateComplete;
    el.remove();
    const iframe = (await fixture(
      html`<iframe></iframe>`
    )) as HTMLIFrameElement;
    const frameDocument = iframe.contentDocument!;
    const frameWindow = iframe.contentWindow!;
    const originalQueueMicrotask = frameWindow.queueMicrotask;
    const ownerMicrotasks: VoidFunction[] = [];
    frameWindow.queueMicrotask = ((callback: VoidFunction) => {
      ownerMicrotasks.push(callback);
    }) as typeof frameWindow.queueMicrotask;

    try {
      frameDocument.body.append(frameDocument.adoptNode(el));
      const internals = el as unknown as ExplorerInteractionInternals;
      const foreignNode = frameDocument.createElementNS(
        'http://www.w3.org/2000/svg',
        'circle'
      );
      foreignNode.setAttribute('part', 'node');
      foreignNode.getBoundingClientRect = () =>
        ({ left: 10, top: 20, width: 30, height: 40 } as DOMRect);
      const anchor = internals.resolveDirectClickAnchor({
        clientX: 1,
        clientY: 2,
        composedPath: () => [foreignNode],
      } as unknown as MouseEvent);
      expect(anchor).to.deep.equal({ x: 25, y: 20, width: 30, height: 40 });

      let activations = 0;
      internals.activateEntity = async () => {
        activations += 1;
      };
      graphEl(el).dispatchEvent(
        new CustomEvent('lr-node-activate', {
          detail: { nodeId: 'marie', x: 0, y: 0 },
          bubbles: true,
          composed: true,
        })
      );
      expect(
        ownerMicrotasks.length,
        'the iframe window owns the keyboard fallback microtask'
      ).to.equal(1);

      document.adoptNode(el);
      ownerMicrotasks[0]!();
      expect(
        activations,
        'a queued source-realm fallback cannot activate after adoption'
      ).to.equal(0);
    } finally {
      el.remove();
      frameWindow.queueMicrotask = originalQueueMicrotask;
      iframe.remove();
    }
  });

  it('renders lr-path-strip only when path is non-empty', async () => {
    const el = (await fixture(
      html`<lr-knowledge-graph-explorer></lr-knowledge-graph-explorer>`
    )) as LyraKnowledgeGraphExplorer;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="path"]') == null).to.be.true;
    el.path = [{ kind: 'node', node: { id: 'marie', label: 'Marie Curie' } }];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="path"]')).to.exist;
  });

  it('a direct click on a rendered graph node opens the details popover anchored to that node', async () => {
    const el = await settledFixture();
    const circle = graphNodeEls(el)[0]!;
    circle.dispatchEvent(
      new MouseEvent('click', { bubbles: true, composed: true })
    );
    await waitUntil(
      () =>
        (el.shadowRoot!.querySelector('[part="detail-popover"]') as LyraPopover)
          .open,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    expect(el.selectedNodeId).to.equal('marie');
    const popup = (
      el.shadowRoot!.querySelector('[part="detail-popover"]') as LyraPopover
    ).shadowRoot!.querySelector('[part~="popup"]') as HTMLElement;
    // showAt() positions the popup as position:fixed with explicit left/top -- proves showAt() was
    // actually invoked with a resolved rect rather than the popover just toggling open with no
    // anchor. `place()`'s own positioning runs through an async computePosition() promise, one or
    // more ticks after `open` itself flips true, so wait for that specifically rather than assuming
    // it settled by the time `open` did.
    await waitUntil(() => popup.style.left !== '', undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    expect(popup.style.position).to.equal('fixed');
  });

  it('emits selection-change only once for a direct graph click and its fallback activation', async () => {
    const el = await settledFixture();
    const details: unknown[] = [];
    el.addEventListener('lr-selection-change', (event) => {
      details.push((event as CustomEvent).detail);
    });

    graphNodeEls(el)[0]!.dispatchEvent(
      new MouseEvent('click', { bubbles: true, composed: true })
    );
    await waitUntil(() => details.length === 1, undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    await aTimeout(0);

    expect(details).to.deep.equal([
      { selectedNodeId: 'marie', selectedNodeIds: ['marie'], selectedEdgeIds: [] },
    ]);
  });

  it("re-anchors the open popover from lr-graph's own lr-viewport-change, and stops once it closes", async () => {
    const el = await settledFixture();
    const circle = graphNodeEls(el)[0]!;
    circle.dispatchEvent(
      new MouseEvent('click', { bubbles: true, composed: true })
    );
    await waitUntil(
      () =>
        (el.shadowRoot!.querySelector('[part="detail-popover"]') as LyraPopover)
          .open,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    const popover = el.shadowRoot!.querySelector(
      '[part="detail-popover"]'
    ) as LyraPopover;
    const showAtCalls: unknown[] = [];
    const originalShowAt = popover.showAt.bind(popover);
    popover.showAt = ((rect: Parameters<LyraPopover['showAt']>[0]) => {
      showAtCalls.push(rect);
      return originalShowAt(rect);
    }) as typeof popover.showAt;

    // Re-anchors purely in response to lr-graph's own event -- this component schedules no
    // requestAnimationFrame loop of its own (see onGraphViewportChange's doc comment).
    const before = showAtCalls.length;
    graphEl(el).dispatchEvent(
      new CustomEvent('lr-viewport-change', { detail: { zoom: 1, x: 0, y: 0 } })
    );
    expect(showAtCalls.length).to.equal(before + 1);

    popover.open = false;
    const afterClose = showAtCalls.length;
    graphEl(el).dispatchEvent(
      new CustomEvent('lr-viewport-change', { detail: { zoom: 1, x: 0, y: 0 } })
    );
    expect(showAtCalls.length).to.equal(afterClose); // no re-anchor once the popover is closed
  });

  it('keyboard Enter activation on a graph node (no native click) still opens the details popover', async () => {
    const el = await settledFixture();
    const circle = graphNodeEls(el)[0]!;
    circle.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
    );
    await waitUntil(
      () =>
        (el.shadowRoot!.querySelector('[part="detail-popover"]') as LyraPopover)
          .open,
      undefined,
      {
        timeout: NODE_COUNT_TIMEOUT,
      }
    );
    expect(el.selectedNodeId).to.equal('marie');
  });

  it('lr-node-expand bubbles straight through from the composed lr-neighbor-list, unmodified', async () => {
    const el = await settledFixture();
    el.selectedNodeId = 'marie';
    await el.updateComplete;
    const neighborList = el.shadowRoot!.querySelector(
      '[part="detail-card"] lr-neighbor-list'
    ) as LyraNeighborList;
    const listener = oneEvent(el, 'lr-node-expand');
    neighborList.dispatchEvent(
      new CustomEvent('lr-node-expand', {
        detail: { nodeId: 'pierre' },
        bubbles: true,
        composed: true,
      })
    );
    const event = await listener;
    expect(event.detail).to.deep.equal({ nodeId: 'pierre' });
  });

  it('closing the details popover clears the current selection', async () => {
    const el = await settledFixture();
    el.selectedNodeId = 'marie';
    await el.updateComplete;
    const popover = el.shadowRoot!.querySelector(
      '[part="detail-popover"]'
    ) as LyraPopover;
    popover.showAt({ x: 10, y: 10 });
    await el.updateComplete;
    const selectionChange = oneEvent(el, 'lr-selection-change');
    popover.open = false;
    await el.updateComplete;
    expect(el.selectedNodeId).to.equal(null);
    expect((await selectionChange).detail).to.deep.equal({
      selectedNodeId: null,
      selectedNodeIds: [],
      selectedEdgeIds: [],
    });
  });

  it('localizes the pinned-heading text via this.localize() when .strings overrides graphExplorerPinnedHeading', async () => {
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        .strings=${{ graphExplorerPinnedHeading: 'Épinglé' }}
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    el.pinnedNodeIds = ['marie'];
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[part="pinned-heading"]')!.textContent
    ).to.equal('Épinglé');
  });

  it('renders correctly under dir="rtl" and stays accessible', async () => {
    const wrapper = (await fixture(html`
      <div dir="rtl">
        <lr-knowledge-graph-explorer
          .nodes=${nodes}
          .edges=${links}
          .nodeTypes=${nodeTypes}
        ></lr-knowledge-graph-explorer>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector(
      'lr-knowledge-graph-explorer'
    ) as LyraKnowledgeGraphExplorer;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="base"]')).to.exist;
    await expect(el).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
    await expectLabelInName(el, reviewComponentLabels(
      el, 'lr-neighbor-list', '[part="node-label"]', 'span:not([part])',
      'The entity name labels its action; relation, direction, type and degree describe the neighbor.',
    ));
  });

  it('shrinks to a 320px allocation without horizontal overflow', async () => {
    const el = (await fixture(html`
      <lr-knowledge-graph-explorer
        style="inline-size: 320px; max-inline-size: 100%;"
        .nodes=${nodes}
        .edges=${links}
        .nodeTypes=${nodeTypes}
      ></lr-knowledge-graph-explorer>
    `)) as LyraKnowledgeGraphExplorer;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.scrollWidth).to.be.at.most(el.clientWidth + 1);
  });

  it('is accessible with search results, a pinned node, a path, and an open details popover', async () => {
    const el = await settledFixture();
    el.pinnedNodeIds = ['marie'];
    el.path = [
      { kind: 'node', node: { id: 'marie', label: 'Marie Curie' } },
      { kind: 'edge', relation: 'discovered' },
      { kind: 'node', node: { id: 'polonium', label: 'Polonium' } },
    ];
    await el.updateComplete;
    const searchInput = el.shadowRoot!.querySelector(
      '[part="search"]'
    ) as LyraInput;
    const native = searchInput.shadowRoot!.querySelector(
      'input'
    ) as HTMLInputElement;
    native.value = 'curie';
    native.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    const circle = graphNodeEls(el)[0]!;
    circle.dispatchEvent(
      new MouseEvent('click', { bubbles: true, composed: true })
    );
    const popover = el.shadowRoot!.querySelector(
      '[part="detail-popover"]'
    ) as LyraPopover;
    await waitUntil(() => popover.open, undefined, {
      timeout: NODE_COUNT_TIMEOUT,
    });
    await aTimeout(0);
    // `open` becoming true only starts the popover's own WAAPI fade (animateRegistered() on its
    // internal `[part~="popup"]`); neither `waitUntil` nor the settling `aTimeout(0)` waits for it
    // to finish. Left running, axe's color-contrast check factors in the popup's current
    // (transitional) opacity, so sampling mid-fade blends its text and background toward each
    // other and reports a false "serious" violation. Finishing it outright matches the idiom
    // overlay.test.ts already uses for this same kind of reveal animation.
    popover.shadowRoot
      ?.querySelector('[part~="popup"]')
      ?.getAnimations()
      .forEach((animation) => animation.finish());
    await expect(el).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
    await expectLabelInName(el, reviewComponentLabels(
      el, 'lr-neighbor-list', '[part="node-label"]', 'span:not([part])',
      'The entity name labels its action; relation, direction, type and degree describe the neighbor.',
    ));
  });
});
