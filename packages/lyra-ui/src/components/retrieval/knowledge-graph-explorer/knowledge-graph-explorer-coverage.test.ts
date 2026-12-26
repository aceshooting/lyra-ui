import { aTimeout, expect, fixture, html, nextFrame, oneEvent, waitUntil } from '@open-wc/testing';
import { stubNoOwnerWindow } from '../../../../test/graph-test-support.js';
import { sinkTexts } from '../../../../test/announcements.js';
import type { LyraGraphRecord, LyraGraphSource, LyraSourceRecord } from '../../../data-sources.js';
import type { LyraPopover } from '../../overlays/overlay/popover.class.js';
import type { LyraGraph } from '../graph/graph.class.js';
import type { LyraGraphEdge, LyraGraphNode } from '../../../internal/graph-model.js';
import type { LyraKnowledgeGraphExplorer } from './knowledge-graph-explorer.class.js';
import '../../lr-knowledge-graph-explorer.js';

const people = [
  { id: 'marie', label: 'Marie' },
  { id: 'pierre', label: 'Pierre' },
];
const camera = { yaw: 0, pitch: 0, distance: 300, target: { x: 0, y: 0, z: 0 } };

const forwardTo = (target: object, prop: string | symbol): unknown => {
  const value: unknown = Reflect.get(target, prop, target);
  return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(target) : value;
};

/** Shadows the element's `ownerDocument` so only its own owner-window frame requests can be
 *  refused. Never replace `window.requestAnimationFrame` itself here: d3-timer binds that function
 *  once when the lazily imported d3 peer evaluates, so a global stub installed at that moment is
 *  kept by every later simulation and throws from the graph's own load continuation. */
function stubRefusingOwnerWindow(el: HTMLElement, refuse: () => boolean): () => void {
  const realDocument = el.ownerDocument;
  const realWindow = realDocument.defaultView!;
  const requestFrame = (callback: FrameRequestCallback): number => {
    if (refuse()) throw new Error('animation frames unavailable');
    return realWindow.requestAnimationFrame(callback);
  };
  const fakeWindow = new Proxy(realWindow, {
    get: (target, prop) => (prop === 'requestAnimationFrame' ? requestFrame : forwardTo(target, prop)),
  });
  const fakeDocument = new Proxy(realDocument, {
    get: (target, prop) => (prop === 'defaultView' ? fakeWindow : forwardTo(target, prop)),
  });
  Object.defineProperty(el, 'ownerDocument', { configurable: true, value: fakeDocument });
  return () => {
    Reflect.deleteProperty(el, 'ownerDocument');
  };
}

// This file's page has not loaded the optional d3 peer yet, so the first test below meets the
// graph's real loading skeleton. Keep it first: a later test would find the peer already cached.
describe('knowledge graph explorer preset activation while the graph loads', () => {
  it('abandons a preset wait that cannot schedule frames and activates normally afterwards', async () => {
    const host = await fixture<HTMLElement>(html`<div></div>`);
    const graphOf = (explorer: LyraKnowledgeGraphExplorer) => explorer.shadowRoot?.querySelector<LyraGraph>('[part="graph"]');
    const skeletonShown = (explorer: LyraKnowledgeGraphExplorer): boolean =>
      !!graphOf(explorer)?.shadowRoot?.querySelector('lr-skeleton');
    const el = document.createElement('lr-knowledge-graph-explorer') as LyraKnowledgeGraphExplorer;
    el.nodes = people;
    el.selectedNodeId = 'marie';
    let restoreWindow: (() => void) | undefined;
    try {
      host.append(el);
      // The first wait finds no window to schedule frames on.
      restoreWindow = stubNoOwnerWindow(el as never);
      await el.updateComplete;
      await aTimeout(0);
      restoreWindow();
      restoreWindow = undefined;
      // The second wait finds a window that refuses to schedule frames while the skeleton shows.
      restoreWindow = stubRefusingOwnerWindow(el, () => skeletonShown(el));
      el.selectedNodeId = 'pierre';
      await el.updateComplete;
      await aTimeout(0);
    } finally {
      restoreWindow?.();
    }
    await waitUntil(() => graphOf(el)?.shadowRoot?.querySelectorAll('[part="node"]').length === people.length, 'graph rendered', { timeout: 8000 });
    expect(el.selectedNodeId).to.equal('pierre');

    // An abandoned wait must not wedge later activations.
    el.selectedNodeId = null;
    await el.updateComplete;
    el.selectedNodeId = 'marie';
    await waitUntil(() => el.shadowRoot!.querySelector('[part="detail-card"]') !== null, 'preset activates once frames work', { timeout: 8000 });
  });
});

describe('knowledge graph explorer 3D direct activation', () => {
  it('follows a toolbar view switch and lets lr-graph-view-change bubble out under its own name', async () => {
    const el = await fixture<LyraKnowledgeGraphExplorer>(html`<lr-knowledge-graph-explorer view="3d" .camera=${camera} .nodes=${people}></lr-knowledge-graph-explorer>`);
    const graph = el.shadowRoot!.querySelector<LyraGraph>('[part="graph"]')!;
    await graph.updateComplete;
    const seen: string[] = [];
    for (const name of ['lr-view-change', 'lr-graph-view-change']) el.addEventListener(name, () => seen.push(name));
    graph.shadowRoot!.querySelector<HTMLButtonElement>('[data-spatial-action="list"]')!.click();
    await el.updateComplete;
    expect(seen).to.deep.equal(['lr-graph-view-change']);
    expect(el.view).to.equal('list');
  });

  it('anchors a native click to the node position projected after the camera moved', async () => {
    const nodes = [
      { id: 'front', label: 'Front', position: { x: 0, y: 0, z: 0 } },
      { id: 'behind', label: 'Behind', position: { x: 0, y: 0, z: 301 } },
    ];
    const el = await fixture<LyraKnowledgeGraphExplorer>(html`<lr-knowledge-graph-explorer view="3d" .camera=${camera} .nodes=${nodes}></lr-knowledge-graph-explorer>`);
    const graph = el.shadowRoot!.querySelector<LyraGraph>('[part="graph"]')!;
    await graph.updateComplete;
    const popover = el.shadowRoot!.querySelector<LyraPopover>('[part="detail-popover"]')!;
    expect(graph.getNodeScreenPosition('behind'), 'the node starts behind the near plane').to.equal(undefined);

    let anchor: { x: number; y: number } | undefined;
    const original = popover.showAt;
    popover.showAt = function (rect) { anchor = rect; return original.call(this, rect); };
    try {
      // Activation and the native click arrive in one task: the camera moves in between.
      graph.dispatchEvent(new CustomEvent('lr-node-activate', { detail: { nodeId: 'behind', x: 0, y: 0, z: 301 }, bubbles: true, composed: true }));
      const zoomOut = graph.shadowRoot!.querySelector<HTMLButtonElement>('[data-spatial-action="zoom-out"]')!;
      for (let step = 0; step < 3; step++) zoomOut.click();
      const projected = graph.getNodeScreenPosition('behind');
      expect(projected, 'zooming out brings the node into view').to.not.equal(undefined);
      graph.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
      const bounds = graph.getBoundingClientRect();
      expect(anchor).to.not.equal(undefined);
      expect(anchor!.x).to.be.closeTo(bounds.left + projected!.x, 0.5);
      expect(anchor!.y).to.be.closeTo(bounds.top + projected!.y, 0.5);
      expect(el.selectedNodeId).to.equal('behind');
    } finally { popover.showAt = original; }
  });
});

it('settles an activation frame refused by the owner window and can schedule the next frame', async () => {
  const el = await fixture<LyraKnowledgeGraphExplorer>(html`<lr-knowledge-graph-explorer></lr-knowledge-graph-explorer>`);
  const frames = el as unknown as { activationGeneration: number; waitForActivationFrame(generation: number): Promise<boolean> };
  const restore = stubRefusingOwnerWindow(el, () => true);
  try { expect(await frames.waitForActivationFrame(frames.activationGeneration)).to.equal(false); }
  finally { restore(); }
  expect(await frames.waitForActivationFrame(frames.activationGeneration)).to.equal(true);
});

type SourceEdge = LyraGraphEdge & { readonly id: string };
type ExplorerSource = LyraGraphSource<LyraGraphNode, SourceEdge>;
type ExplorerRecord = LyraSourceRecord<LyraGraphRecord<LyraGraphNode, SourceEdge>>;

function makeExplorerSource(nodes: readonly LyraGraphNode[]): ExplorerSource {
  const records: ExplorerRecord[] = nodes.map((node, index) => ({
    key: `node:${node.id}`,
    order: index,
    value: { kind: 'node', value: node },
  }));
  const byKey = new Map(records.map((r) => [r.key, r]));
  return {
    revision: 1,
    records: {
      revision: 1,
      query: async (request) => {
        const start = (request.pageNumber - 1) * request.pageSize;
        const rows = records.slice(start, start + request.pageSize);
        return { rows, total: records.length, summary: { nodes: records.length, edges: 0 } };
      },
      lookup: async (keys) => keys.flatMap((key) => (byKey.has(key) ? [byKey.get(key)!] : [])),
      locate: async (key) => byKey.get(key)?.order ?? null,
    },
    scene: async (request) => {
      const keys = request.includeKeys.length ? request.includeKeys : records.slice(0, 2).map((r) => r.key);
      return {
        nodes: keys.flatMap((key) => {
          const rec = byKey.get(key);
          return rec && rec.value.kind === 'node'
            ? [{ key, value: rec.value.value, position: { x: 0, y: 0, z: 0 } }]
            : [];
        }),
        edges: [],
        total: { nodes: records.length, edges: 0 },
        coverage: 'neighborhood',
        worldBounds: null,
      };
    },
  };
}

describe('knowledge graph explorer source filter, total, activation, and hostile revision coverage', () => {
  it('handles empty and invalid source filters, clear-types reset, page sync, graphSource removal, and throwing revision getters', async () => {
    const source = makeExplorerSource([
      { id: 'n1', label: 'Marie', type: 'person' },
      { id: 'n2', label: 'Lab', type: 'org' },
    ]);
    const el = await fixture<LyraKnowledgeGraphExplorer>(html`
      <lr-knowledge-graph-explorer
        view="list"
        .nodeTypes=${[{ id: 'person', label: 'Person' }, { id: 'org', label: 'Org' }]}
      ></lr-knowledge-graph-explorer>
    `);
    expect(el.sourceTotal).to.equal(null);

    el.graphSource = source;
    await el.updateComplete;
    await waitUntil(() => el.sourceTotal === 2, 'sourceTotal resolves once source binds', { timeout: 5000 });

    // Programmatic page size and page updates sync down to the composed child graph.
    el.sourcePageSize = 50;
    el.sourcePageNumber = 2;
    await el.updateComplete;
    const childGraph = el.shadowRoot!.querySelector<LyraGraph>('[part="graph"]')!;
    expect(childGraph.sourcePageSize).to.equal(50);
    expect(childGraph.sourcePageNumber).to.equal(2);
    el.sourcePageNumber = 1;
    await el.updateComplete;

    // Hiding all types makes sourceFilter empty -> sourceTotal is 0 and clear-types button restores it.
    el.hiddenTypes = ['person', 'org'];
    await el.updateComplete;
    expect(el.sourceTotal).to.equal(0);
    const clearBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-source-clear-types]')!;
    expect(clearBtn !== null).to.equal(true);
    const clearedEvent = oneEvent(el, 'lr-hidden-types-change');
    clearBtn.click();
    expect((await clearedEvent).detail.hiddenTypes).to.deep.equal([]);
    await el.updateComplete;

    // Oversized nodeTypes catalog (>500 entries) with non-empty hiddenTypes hits INVALID_SOURCE_FILTER.
    el.nodeTypes = Array.from({ length: 501 }, (_, i) => ({ id: `t${i}`, label: `Type ${i}` }));
    el.hiddenTypes = ['t0'];
    await el.updateComplete;
    expect(el.sourceTotal).to.equal(null);
    expect(el.shadowRoot!.querySelector('[part="source-status"]')?.textContent?.trim()).to.not.equal('');

    // Nullish query in source mode falls back safely to ''.
    (el as unknown as { query: unknown }).query = undefined;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector<HTMLElement & { value: string }>('[part="search"]')?.value).to.equal('');

    // Clearing graphSource unbinds the child graph.
    el.hiddenTypes = [];
    el.nodeTypes = [{ id: 'person', label: 'Person' }];
    el.graphSource = undefined;
    await el.updateComplete;
    expect(childGraph.graphSource).to.equal(undefined);
    expect(el.sourceTotal).to.equal(null);

    // Hostile source whose revision getter throws on read is caught safely by sourceCurrent().
    let throwRevision = true;
    const hostile: ExplorerSource = {
      ...source,
      get revision() {
        if (throwRevision) throw new Error('Revision unavailable');
        return 1;
      },
    };
    el.graphSource = hostile;
    await el.updateComplete;
    // Once it is bound, a revision that starts to throw makes the rendered controls inert.
    throwRevision = false;
    el.graphSource = undefined;
    await el.updateComplete;
    el.graphSource = hostile;
    el.hiddenTypes = ['person'];
    await el.updateComplete;
    throwRevision = true;
    el.shadowRoot!.querySelector<HTMLButtonElement>('[data-source-clear-types]')!.click();
    expect(el.hiddenTypes).to.deep.equal(['person']);
    throwRevision = false;
    el.graphSource = undefined;
    await el.updateComplete;
  });

  it('activates source entities, closes open source popovers on selection clear, respects vetoed selection, and ignores invalid source ids', async () => {
    const source = makeExplorerSource([
      { id: 'n1', label: 'Marie', type: 'person' },
      { id: 'n2', label: 'Pierre', type: 'person' },
    ]);
    const el = await fixture<LyraKnowledgeGraphExplorer>(html`
      <lr-knowledge-graph-explorer
        view="list"
        .nodeTypes=${[{ id: 'person', label: 'Person' }]}
        .graphSource=${source}
      ></lr-knowledge-graph-explorer>
    `);
    const graph = el.shadowRoot!.querySelector<LyraGraph>('[part="graph"]')!;
    await waitUntil(() => graph.shadowRoot!.querySelector('[data-source-key="node:n1"]') !== null, 'source row n1 rendered', { timeout: 5000 });

    // Activating n1 opens the detail popover and populates sourceEntity.
    graph.dispatchEvent(new CustomEvent('lr-node-activate', { detail: { nodeId: 'n1', x: 0, y: 0 }, bubbles: true, composed: true }));
    const popover = el.shadowRoot!.querySelector<LyraPopover>('[part="detail-popover"]')!;
    await waitUntil(() => popover.open && el.shadowRoot!.querySelector('[part="detail-card"]') !== null, 'source detail popover opened', { timeout: 5000 });
    expect(el.selectedNodeId).to.equal('n1');

    // Pinning both the active sourceEntity and a non-loaded id covers both nodeLabel/entityFor sourceEntity arms.
    el.pinnedNodeIds = ['n1', 'n2'];
    await el.updateComplete;
    const chips = [...el.shadowRoot!.querySelectorAll('[part="pinned"] lr-chip')].map((c) => c.textContent?.trim());
    expect(chips).to.deep.equal(['Marie', 'n2']);

    // Vetoing lr-selection-change-request during source activation restores previousEntity/previousInspect.
    const veto = (e: Event) => e.preventDefault();
    el.addEventListener('lr-selection-change-request', veto, { once: true });
    graph.dispatchEvent(new CustomEvent('lr-node-activate', { detail: { nodeId: 'n2', x: 0, y: 0 }, bubbles: true, composed: true }));
    await el.updateComplete;
    await nextFrame();
    expect(el.selectedNodeId).to.equal('n1');

    // Clearing selectedNodeId triggers closeSourceDetails(true) with open popover -> sourceClosing branch in onPopoverHide.
    el.selectedNodeId = null;
    await el.updateComplete;
    expect(popover.open).to.equal(false);

    // Blank, oversized, and unknown ids in source activation return cleanly without selecting.
    for (const badId of ['', 'x'.repeat(65_536), 'missing']) {
      graph.dispatchEvent(new CustomEvent('lr-node-activate', { detail: { nodeId: badId, x: 0, y: 0 }, bubbles: true, composed: true }));
    }
    await el.updateComplete;
    await nextFrame();
    expect(el.selectedNodeId).to.equal(null);
  });
});

describe('knowledge graph explorer optional path loading, proposal guards, veto, and fallback anchors', () => {
  it('handles path-strip load failure (pathFailed) and ignores stale optional load completion after disconnect', async () => {
    const el = await fixture<LyraKnowledgeGraphExplorer>(html`
      <lr-knowledge-graph-explorer .nodes=${people}></lr-knowledge-graph-explorer>
    `);
    const internal = el as unknown as {
      pathReady: boolean;
      loadOptionalPath(): Promise<void>;
    };
    internal.pathReady = false;
    internal.loadOptionalPath = () => Promise.reject(new Error('path chunk unavailable'));

    const beforePolite = sinkTexts('polite').length;
    el.path = [{ kind: 'node', node: { id: 'marie', label: 'Marie' } }];
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelector('p[part="path"]') !== null, 'path failure status rendered');
    expect(sinkTexts('polite').length).to.be.greaterThan(beforePolite);

    // Deferred optional load settled after disconnect hits the !this.isConnected generation guard.
    let resolveLoad!: () => void;
    internal.pathReady = false;
    internal.loadOptionalPath = () => new Promise<void>((resolve) => { resolveLoad = resolve; });
    el.path = [];
    await el.updateComplete;
    el.path = [{ kind: 'node', node: { id: 'pierre', label: 'Pierre' } }];
    await Promise.resolve();
    el.remove();
    resolveLoad();
    await nextFrame();
    expect(internal.pathReady).to.equal(false);
  });

  it('prevents legend visibility proposals on re-entrant mutation or disconnect, handles nullish query, vetoed activations, null ownerWindow, 3D fallback click anchor, community label fallback, and adoption', async () => {
    const el = await fixture<LyraKnowledgeGraphExplorer>(html`
      <lr-knowledge-graph-explorer
        .nodeTypes=${[{ id: 'person', label: 'Person' }]}
        .nodes=${[
          { id: 'marie', label: 'Marie', type: 'person', communityId: 'unlisted-team' },
          { id: 'pierre', label: 'Pierre', type: 'person' },
        ]}
      ></lr-knowledge-graph-explorer>
    `);
    const legend = el.shadowRoot!.querySelector('[part="legend"]')!;
    const graph = el.shadowRoot!.querySelector<LyraGraph>('[part="graph"]')!;

    // Re-entrant hiddenTypes mutation inside lr-hidden-types-change-request cancels the legend proposal.
    el.addEventListener('lr-hidden-types-change-request', () => {
      el.hiddenTypes = ['person'];
    }, { once: true });
    const proposal = new CustomEvent('lr-visibility-change-request', {
      detail: { hiddenTypes: ['person'] },
      bubbles: true,
      cancelable: true,
    });
    legend.dispatchEvent(proposal);
    expect(proposal.defaultPrevented).to.equal(true);
    el.hiddenTypes = [];
    await el.updateComplete;

    // Nullish query in local mode falls back to '' without crashing.
    (el as unknown as { query: unknown }).query = null;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="search-results"]') === null).to.equal(true);
    el.query = 'Marie';
    await el.updateComplete;

    // Vetoing lr-selection-change-request on search-result click (activateEntity) and graph click (onGraphNodeClick).
    el.addEventListener('lr-selection-change-request', (e) => e.preventDefault(), { once: true });
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="search-result"] button')!.click();
    await el.updateComplete;
    expect(el.selectedNodeId).to.equal(null);

    el.addEventListener('lr-selection-change-request', (e) => e.preventDefault(), { once: true });
    graph.dispatchEvent(new CustomEvent('lr-node-activate', { detail: { nodeId: 'marie', x: 10, y: 10 }, bubbles: true, composed: true }));
    expect(el.selectedNodeId).to.equal(null);

    // Community label fallback: unlisted communityId falls back to its id string.
    el.selectedNodeId = 'marie';
    await waitUntil(() => el.shadowRoot!.querySelector('[part="detail-card"]') !== null, 'detail card rendered for marie', { timeout: 8000 });
    expect(el.shadowRoot!.querySelector('[part="detail-card"]')?.getAttribute('community-label')).to.equal('unlisted-team');
    el.selectedNodeId = null;
    await el.updateComplete;

    // onGraphNodeClick when ownerDocument.defaultView is null returns cleanly without throwing.
    const restoreWindow = stubNoOwnerWindow(el as never);
    try {
      graph.dispatchEvent(new CustomEvent('lr-node-activate', { detail: { nodeId: 'pierre', x: 10, y: 10 }, bubbles: true, composed: true }));
    } finally {
      restoreWindow();
    }
    expect(el.selectedNodeId).to.equal('pierre');
    el.selectedNodeId = null;
    await el.updateComplete;

    // 3D direct click fallback when node remains behind the near plane uses event.clientX/clientY.
    el.view = '3d';
    el.camera = camera;
    el.nodes = [{ id: 'behind', label: 'Behind', position: { x: 0, y: 0, z: 301 } }];
    await el.updateComplete;
    await graph.updateComplete;
    const popover = el.shadowRoot!.querySelector<LyraPopover>('[part="detail-popover"]')!;
    let anchor: { x: number; y: number } | undefined;
    const origShowAt = popover.showAt;
    popover.showAt = function (rect) {
      anchor = rect;
      return origShowAt.call(this, rect);
    };
    try {
      graph.dispatchEvent(new CustomEvent('lr-node-activate', { detail: { nodeId: 'behind', x: 0, y: 0, z: 301 }, bubbles: true, composed: true }));
      graph.dispatchEvent(new MouseEvent('click', { clientX: 77, clientY: 88, bubbles: true, composed: true }));
      expect(anchor).to.deep.equal({ x: 77, y: 88, width: 0, height: 0 });
    } finally {
      popover.showAt = origShowAt;
    }

    // Document adoption via adoptedCallback runs cleanly and preserves subsequent use.
    const parent = el.parentElement!;
    const foreign = document.implementation.createHTMLDocument('foreign');
    foreign.adoptNode(el);
    expect(el.ownerDocument === foreign).to.equal(true);
    document.adoptNode(el);
    parent.append(el);
    await el.updateComplete;
    expect(el.isConnected).to.equal(true);
  });
});
