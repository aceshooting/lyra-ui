import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sinkTexts } from '../../../../test/announcements.js';
import '../../lr-flow-canvas.js';
import type { LyraFlowCanvas } from './flow-canvas.class.js';
import type { FlowNode, FlowEdge } from './flow-types.js';
import type { LyraGraphSource } from '../../../data-sources.js';

type Source = LyraGraphSource<FlowNode, FlowEdge>;
type Canvas = LyraFlowCanvas & {
  graphSource: Source | undefined;
  readonly sourceTotal: number | null;
  revealSourceKey(key: string): Promise<boolean>;
};
type SceneRequest = Parameters<NonNullable<Source['scene']>>[0];

interface Fixture {
  source: Source;
  scenes: SceneRequest[];
  queries: number;
}

function provider(total: number, coverage: 'complete' | 'aggregate' | 'neighborhood' = 'complete'): Fixture {
  const row = (index: number) => ({
    key: `node:${index}`,
    order: index,
    value: { kind: 'node' as const, value: { id: String(index), accessibleLabel: `Node ${index}` } },
  });
  const state: Fixture = {
    scenes: [],
    queries: 0,
    source: {
      revision: 1,
      records: {
        revision: 1,
        query: async (request) => {
          state.queries++;
          const start = (request.pageNumber - 1) * request.pageSize;
          const rows = Array.from({ length: total }, (_, index) => row(index)).slice(start, start + request.pageSize);
          return { rows, total, summary: { nodes: total, edges: 0 } };
        },
        lookup: async (keys) => keys.map((key) => row(Number(key.slice(5)))),
        locate: async (key) => {
          const index = Number(key.slice(5));
          return Number.isInteger(index) && index < total ? index : null;
        },
      },
      scene: async (request) => {
        state.scenes.push(request);
        const shown = Math.min(total, 2);
        return {
          nodes: Array.from({ length: shown }, (_, index) => ({
            key: `node:${index}`,
            value: { id: String(index), data: { label: `Node ${index}` } },
            position: { x: index * 100, y: 0 },
          })),
          edges: [],
          coverage,
          total: { nodes: total, edges: 0 },
          worldBounds: { x: 0, y: 0, width: 200, height: 100 },
        };
      },
    },
  };
  return state;
}

const statusText = (el: Canvas) =>
  el.shadowRoot!.querySelector('[part="source-status"]')?.textContent?.trim() ?? '';
const coverageText = (el: Canvas) =>
  el.shadowRoot!.querySelector('[part="source-coverage"]')?.textContent?.trim() ?? '';

describe('lr-flow-canvas graph source boundaries', () => {
  for (const [coverage, prefix] of [['aggregate', 'Summary: showing 2 of 5 nodes'], ['neighborhood', 'Neighborhood: showing 2 of 5 nodes']] as const) {
    it(`describes ${coverage} scene coverage`, async () => {
      const data = provider(5, coverage);
      const el = await fixture<Canvas>(html`<lr-flow-canvas style="width:640px;height:480px" .graphSource=${data.source}></lr-flow-canvas>`);
      await waitUntil(() => coverageText(el) !== '', 'scene coverage');
      expect(coverageText(el).startsWith(prefix), coverageText(el)).to.equal(true);
    });
  }

  it('inflects each count of the totals and complete coverage on its own number', async () => {
    const data = provider(1);
    const el = await fixture<Canvas>(html`<lr-flow-canvas style="width:640px;height:480px" .graphSource=${data.source}></lr-flow-canvas>`);
    await waitUntil(() => coverageText(el) !== '' && statusText(el) !== '' && statusText(el).startsWith('Graph'), 'source status and coverage');
    expect(statusText(el)).to.equal('Graph contains 1 node and 0 edges.');
    expect(coverageText(el)).to.equal('Complete graph: 1 node and 0 edges.');
  });

  it('reports an empty source as no data', async () => {
    const data = provider(0);
    const el = await fixture<Canvas>(html`<lr-flow-canvas style="width:640px;height:480px" .graphSource=${data.source}></lr-flow-canvas>`);
    await waitUntil(() => el.sourceTotal === 0, 'records page');
    await waitUntil(() => statusText(el) === 'No data', 'empty status');
  });

  it('reports a revealed key the source cannot locate as unavailable', async () => {
    const data = provider(5);
    const el = await fixture<Canvas>(html`<lr-flow-canvas style="width:640px;height:480px" .graphSource=${data.source}></lr-flow-canvas>`);
    await waitUntil(() => el.sourceTotal === 5, 'records page');
    expect(await el.revealSourceKey('node:404')).to.equal(false);
    await el.updateComplete;
    expect(statusText(el)).to.equal('This graph record is unavailable.');
  });

  it('includes at most 32 selected keys in scene requests and skips oversized ids', async () => {
    const data = provider(5);
    const el = await fixture<Canvas>(html`<lr-flow-canvas style="width:640px;height:480px" .graphSource=${data.source}></lr-flow-canvas>`);
    await waitUntil(() => data.scenes.length > 0, 'first scene');
    const oversized = 'x'.repeat(65_532);
    el.selectedNodeIds = [oversized, ...Array.from({ length: 40 }, (_, index) => `n${index}`)];
    el.selectedEdgeIds = ['e0'];
    const before = data.scenes.length;
    await el.updateComplete;
    await waitUntil(() => data.scenes.length > before, 'scene re-requested for the selection');
    const keys = data.scenes.at(-1)!.includeKeys;
    expect(keys.length).to.equal(32);
    expect(keys.some((key) => key.length > 65_536)).to.equal(false);
    expect(keys[0]).to.equal('node:n0');
    expect(keys.includes('edge:e0'), 'node keys already filled the budget').to.equal(false);
  });

  it('reloads its records after being removed and reattached', async () => {
    const data = provider(5);
    const el = await fixture<Canvas>(html`<lr-flow-canvas style="width:640px;height:480px" .graphSource=${data.source}></lr-flow-canvas>`);
    await waitUntil(() => el.sourceTotal === 5, 'records page');
    const parent = el.parentNode!;
    el.remove();
    const queries = data.queries;
    parent.appendChild(el);
    await waitUntil(() => data.queries > queries && el.sourceTotal === 5, 'records reloaded');
    expect(el.shadowRoot!.querySelectorAll('[data-source-key]').length).to.equal(5);
  });

  it('fits the provider world bounds once a scene is accepted', async () => {
    const data = provider(2);
    const el = await fixture<Canvas>(html`<lr-flow-canvas style="width:640px;height:480px" .graphSource=${data.source}></lr-flow-canvas>`);
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part~="node"]').length === 2, 'scene accepted');
    el.setViewport({ x: 300, y: 300, zoom: 0.5 });
    el.fit();
    // The 200x100 provider world is centered in the visible viewport surface.
    const surface = el.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!.getBoundingClientRect();
    expect(el.viewport.zoom).to.be.greaterThan(0.5);
    expect(el.viewport.x + 100 * el.viewport.zoom).to.be.closeTo(surface.width / 2, 1);
    expect(el.viewport.y + 50 * el.viewport.zoom).to.be.closeTo(surface.height / 2, 1);
  });

  it('rebinds its records after adoption into another document', async () => {
    const data = provider(5);
    const iframe = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
    const el = await fixture<Canvas>(html`<lr-flow-canvas style="width:640px;height:480px" .graphSource=${data.source}></lr-flow-canvas>`);
    await waitUntil(() => el.sourceTotal === 5, 'records page');
    const queries = data.queries;
    iframe.contentDocument!.body.append(el);
    try {
      await waitUntil(() => data.queries > queries && el.sourceTotal === 5, 'records reloaded in the new document');
      expect(el.ownerDocument === iframe.contentDocument).to.equal(true);
    } finally {
      el.remove();
    }
  });
});

it('waits for the first provider scene before centering a node requested prior to connection', async () => {
  const data = provider(2);
  let deliver!: () => void;
  const gate = new Promise<void>(resolve => { deliver = resolve; });
  const scene = data.source.scene!;
  data.source.scene = async request => { await gate; return scene(request); };
  const flow = document.createElement('lr-flow-canvas');
  flow.style.cssText = 'width:640px;height:480px';
  flow.graphSource = data.source;
  flow.focusNode('1', { zoom: 1.75 });
  await fixture(flow);
  try {
    await waitUntil(() => flow.sourceTotal === 2);
    expect(flow.shadowRoot!.querySelector('[data-node-id="1"]') === null).to.equal(true);
    deliver();
    await waitUntil(() => flow.viewport.zoom === 1.75 && flow.shadowRoot!.activeElement?.closest('[data-node-id]')?.getAttribute('data-node-id') === '1');
    const before = flow.viewport;
    flow.readonly = true;
    flow.fit({ padding: 48 });
    expect(flow.viewport).to.deep.equal(before);
  } finally { deliver(); }
});

it('declines record navigation from a row without focus and revokes a reveal when its focus listener removes the canvas', async () => {
  const data = provider(4);
  const el = await fixture<Canvas>(html`<lr-flow-canvas source-page-size="1" .graphSource=${data.source}></lr-flow-canvas>`);
  await waitUntil(() => el.sourceTotal === 4);
  const row = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-source-key]')!;
  const queries = data.queries;
  row.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
  await el.updateComplete;
  expect(el.sourcePageNumber).to.equal(1);
  expect(data.queries).to.equal(queries);
  const parent = el.parentElement!;
  el.shadowRoot!.addEventListener('focusin', () => el.remove(), { once: true });
  expect(await el.revealSourceKey('node:3')).to.equal(false);
  parent.append(el);
  await waitUntil(() => el.sourceTotal === 4);
  expect(await el.revealSourceKey('node:0')).to.equal(true);
  expect(el.shadowRoot!.activeElement?.getAttribute('data-source-key')).to.equal('node:0');
});

it('keeps resize measurements from contentRect in the companion geometry when border boxes are unavailable', async () => {
  const original = window.ResizeObserver;
  const observed = new Set<Element>();
  let deliver!: ResizeObserverCallback;
  class LegacyResizeObserver {
    constructor(callback: ResizeObserverCallback) { deliver = callback; }
    observe(element: Element): void { observed.add(element); }
    unobserve(element: Element): void { observed.delete(element); }
    disconnect(): void { observed.clear(); }
  }
  window.ResizeObserver = LegacyResizeObserver as unknown as typeof ResizeObserver;
  try {
    const el = await fixture<Canvas>(html`<lr-flow-canvas style="width:640px;height:480px"
      .nodes=${[{ id: 'a', position: { x: 4, y: 7 } }]}></lr-flow-canvas>`);
    const wrapper = el.shadowRoot!.querySelector<HTMLElement>('[data-node-id="a"]')!;
    await waitUntil(() => observed.has(wrapper));
    let measured: { width: number; height: number } | undefined;
    const stop = el.registerCompanion(snapshot => { measured = snapshot.nodes.find(node => node.id === 'a'); });
    try {
      await waitUntil(() => measured !== undefined);
      const entry: ResizeObserverEntry = {
        target: wrapper,
        contentRect: new DOMRect(0, 0, 177, 63),
        borderBoxSize: [],
        contentBoxSize: [],
        devicePixelContentBoxSize: [],
      };
      deliver([entry], {} as ResizeObserver);
      await waitUntil(() => measured?.width === 177 && measured.height === 63);
      expect(wrapper.style.containIntrinsicSize).to.include('177px');
      expect(el.nodes[0]!.position).to.deep.equal({ x: 4, y: 7 });
    } finally { stop(); }
  } finally { window.ResizeObserver = original; }
});

it('reports accepted connection identifiers when the application removes both endpoints in its connection handler', async () => {
  const flow = await fixture<Canvas>(html`<lr-flow-canvas connectable style="width:640px;height:300px"
    .nodes=${[{ id: 'first', inputs: [], outputs: [] }, { id: 'last', inputs: [], outputs: [] }]}
    .strings=${{ flowConnectCommitted: 'Connected {source} to {target}' }}></lr-flow-canvas>`);
  const control = flow.shadowRoot!.querySelector<HTMLElement>('[data-node-id="first"] [part="node-control"]')!;
  const connections: unknown[] = [];
  flow.addEventListener('lr-connect', event => { connections.push(event.detail); flow.nodes = []; });
  const key = (value: string) => control.dispatchEvent(new KeyboardEvent('keydown', { key: value, bubbles: true }));
  key('c');
  await flow.updateComplete;
  key('Enter');
  await waitUntil(() => sinkTexts().includes('Connected first to last'));
  expect(connections).to.deep.equal([{ source: 'first', target: 'last', sourceHandle: 'out', targetHandle: 'in' }]);
  expect(flow.shadowRoot!.querySelectorAll('[data-node-id]').length).to.equal(0);
});

it('does not announce a proposed position after the move handler removes that node', async () => {
  const flow = await fixture<Canvas>(html`<lr-flow-canvas nodes-draggable style="width:640px;height:300px"
    .nodes=${[{ id: 'first', position: { x: 10, y: 20 } }, { id: 'last', position: { x: 200, y: 0 } }]}
    .strings=${{ flowNodeMoved: 'Proposed {label} at {x},{y}' }}></lr-flow-canvas>`);
  const control = flow.shadowRoot!.querySelector<HTMLElement>('[data-node-id="first"] [part="node-control"]')!;
  let moved: string | undefined;
  flow.addEventListener('lr-node-move', event => {
    moved = event.detail.nodeId;
    flow.nodes = flow.nodes.filter(node => node.id !== moved);
  });
  control.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', ctrlKey: true, bubbles: true }));
  await flow.updateComplete;
  expect(moved).to.equal('first');
  expect(flow.shadowRoot!.querySelector('[data-node-id="first"]') === null).to.equal(true);
  expect(flow.shadowRoot!.querySelector('[part="live-region"]')!.textContent).not.to.include('Proposed');
});
