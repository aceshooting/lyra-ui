import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-graph.js';
import '../../lr-knowledge-graph-explorer.js';
import type { LyraGraph } from './graph.class.js';
import type { GraphSource } from './graph-host.js';
import type { LyraKnowledgeGraphExplorer } from '../knowledge-graph-explorer/knowledge-graph-explorer.class.js';
import { focusGraphSourceComposition, setGraphSourceComposition } from '../../../internal/graph-source-composition.js';
import { graphChunks } from './graph-chunks.js';

const original = { ...graphChunks };
afterEach(() => { Object.assign(graphChunks, original); });

/** Holds back the code of the source mode until the returned function is called. */
function holdSourceCode(): () => void {
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  graphChunks.source = async () => { await held; return original.source(); };
  return release;
}

/** Four nodes. A search keeps every record, so that only the request order decides the result. */
function source(): GraphSource {
  const record = (index: number) => ({ key: `node:${index}`, order: index, value: { kind: 'node' as const, value: { id: String(index), label: `Node ${index}` } } });
  const summary = { nodes: 4, edges: 0 };
  return { revision: 1, records: { revision: 1,
    query: async ({ pageNumber, pageSize }) => ({ rows: [0, 1, 2, 3].slice((pageNumber - 1) * pageSize, pageNumber * pageSize).map(record), total: 4, summary }),
    lookup: async keys => keys.map(key => record(Number(key.slice(5)))),
    locate: async key => Number(key.slice(5)) },
    scene: async ({ includeKeys }) => ({
      nodes: includeKeys.map(key => ({ key, value: { id: key.slice(5), label: `Node ${key.slice(5)}`, position: { x: 0, y: 0, z: 0 } } })),
      edges: [], total: summary, coverage: 'neighborhood', worldBounds: null }) };
}

const profile = (search = '') => ({ search, nodeTypes: [], empty: false, accepted: () => undefined });

async function waitingGraph(view: 'list' | '2d' | '3d', composed = true) {
  const release = holdSourceCode();
  const parent = await fixture<HTMLElement>(html`<div style="inline-size:420px"></div>`);
  const graph = document.createElement('lr-graph') as LyraGraph;
  Object.assign(graph, { view, width: 400, height: 300, sourcePageSize: 1, graphSource: source() });
  if (composed) setGraphSourceComposition(graph, profile());
  parent.append(graph);
  await new Promise(resolve => setTimeout(resolve, 20));
  return { graph, parent, release };
}

for (const view of ['list', '2d', '3d'] as const) {
  for (const action of ['focus', 'reveal', 'focusNode'] as const) {
    const request = async (graph: LyraGraph, key: string): Promise<boolean> => action === 'reveal'
      ? graph.revealSourceKey(key)
      : action === 'focusNode' ? graph.focusNode(key.slice(5)) : (await focusGraphSourceComposition(graph, key))?.() === true;
    const shows = (graph: LyraGraph, key: string) => waitUntil(
      () => view !== 'list' && action !== 'reveal'
        ? graph.getNodeScreenPosition(key.slice(5)) !== undefined
        : graph.shadowRoot!.querySelector(`[data-source-key="${key}"]`) !== null,
      `${key} is shown`);

    describe(`a ${action} that waits for the source code in the ${view} view`, () => {
      it('is accepted with the composition that was set before it', async () => {
        const { graph, release } = await waitingGraph(view);
        const result = request(graph, 'node:2');
        release();
        expect(await result).to.equal(true);
        await shows(graph, 'node:2');
        if (view === 'list' || action === 'reveal') expect(graph.sourcePageNumber).to.equal(3);
      });

      it('yields to a composition that changes during the load', async () => {
        const { graph, release } = await waitingGraph(view);
        const older = request(graph, 'node:2');
        setGraphSourceComposition(graph, profile('later'));
        release();
        expect(await older).to.equal(false);
        expect(graph.sourcePageNumber).to.equal(1);
        expect(await request(graph, 'node:1'), 'a request after the change').to.equal(true);
      });

      for (const property of ['sourcePageNumber', 'sourcePageSize'] as const) {
        it(`yields to a ${property} assigned during the load`, async () => {
          const { graph, release } = await waitingGraph(view);
          const older = request(graph, 'node:3');
          graph[property] = 2;
          release();
          expect(await older).to.equal(false);
          expect(await request(graph, 'node:1'), 'a request after the change').to.equal(true);
        });
      }

      it('is accepted when it follows a composition that changed during the load', async () => {
        const { graph, release } = await waitingGraph(view);
        setGraphSourceComposition(graph, profile('later'));
        const result = request(graph, 'node:1');
        release();
        expect(await result).to.equal(true);
        await shows(graph, 'node:1');
      });

      it('yields to the next request', async () => {
        const { graph, release } = await waitingGraph(view);
        const older = request(graph, 'node:3'), newer = request(graph, 'node:1');
        release();
        expect(await Promise.all([older, newer])).to.deep.equal([false, true]);
        await shows(graph, 'node:1');
      });

      it('yields to a new source, which accepts the next request', async () => {
        const { graph, release } = await waitingGraph(view);
        const older = request(graph, 'node:3');
        graph.graphSource = source();
        const newer = request(graph, 'node:1');
        release();
        expect(await Promise.all([older, newer])).to.deep.equal([false, true]);
        await shows(graph, 'node:1');
      });

      it('ends when the graph is removed, and the attached graph accepts the next request', async () => {
        const { graph, parent, release } = await waitingGraph(view);
        const older = request(graph, 'node:3');
        graph.remove();
        parent.append(graph);
        const newer = request(graph, 'node:1');
        release();
        expect(await Promise.all([older, newer])).to.deep.equal([false, true]);
        await shows(graph, 'node:1');
      });

      it('ends when the graph stays removed', async () => {
        const { graph, release } = await waitingGraph(view);
        const result = request(graph, 'node:3');
        graph.remove();
        release();
        expect(await result).to.equal(false);
      });
    });
  }
}

it('a focus yields when its composition is removed during the load', async () => {
  const { graph, release } = await waitingGraph('list');
  const result = focusGraphSourceComposition(graph, 'node:2');
  setGraphSourceComposition(graph, undefined);
  release();
  // Compared here: the test runner cannot report a failure that holds a function.
  expect((await result) === undefined).to.equal(true);
});

it('a composition that changes after the load still ends an earlier focus and reveal', async () => {
  const { graph, release } = await waitingGraph('list');
  release();
  expect(await graph.revealSourceKey('node:1')).to.equal(true);
  const accepted = await focusGraphSourceComposition(graph, 'node:2');
  expect(accepted?.()).to.equal(true);
  const revealed = graph.revealSourceKey('node:3');
  setGraphSourceComposition(graph, profile('later'));
  expect(accepted?.()).to.equal(false);
  expect(await revealed).to.equal(false);
});

it('a page assigned after the composition is kept, and ends an earlier focus', async () => {
  const { graph, release } = await waitingGraph('list');
  const focused = request();
  async function request() { return (await focusGraphSourceComposition(graph, 'node:3')) === undefined; }
  graph.sourcePageNumber = 2;
  release();
  expect(await focused).to.equal(true);
  await waitUntil(() => graph.shadowRoot!.querySelector('[data-source-key="node:1"]'), 'the second page is shown');
  await graph.updateComplete;
  expect(graph.sourcePageNumber).to.equal(2);
});

it('a composition that changes after a page was assigned starts at the first page', async () => {
  const { graph, release } = await waitingGraph('list');
  graph.sourcePageNumber = 2;
  setGraphSourceComposition(graph, profile('later'));
  release();
  await waitUntil(() => graph.shadowRoot!.querySelector('[data-source-key="node:0"]'), 'the first page is shown');
  await graph.updateComplete;
  expect(graph.sourcePageNumber).to.equal(1);
});

it('a source assigned with its own page after the last one was cleared starts at that page', async () => {
  const { graph, release } = await waitingGraph('list', false);
  graph.graphSource = undefined;
  graph.sourcePageNumber = 2;
  graph.sourcePageSize = 2;
  graph.graphSource = source();
  release();
  await waitUntil(() => graph.shadowRoot!.querySelector('[data-source-key="node:2"]'), 'the second page is shown');
  await graph.updateComplete;
  expect(graph.sourcePageNumber).to.equal(2);
});

for (const view of ['list', '3d'] as const) {
  describe(`lr-knowledge-graph-explorer in the ${view} view while the source code loads`, () => {
    const mount = async (page = 1) => {
      const release = holdSourceCode();
      const explorer = await fixture<LyraKnowledgeGraphExplorer>(html`<lr-knowledge-graph-explorer view=${view}
        .sourcePageSize=${1} .sourcePageNumber=${page} .graphSource=${source()}></lr-knowledge-graph-explorer>`);
      return { explorer, release, child: explorer.shadowRoot!.querySelector<LyraGraph>('[part="graph"]')! };
    };

    for (const [when, start, change, page] of [
      ['starts at its own page', 2, () => undefined, 2],
      ['keeps a page assigned meanwhile', 1, (explorer: LyraKnowledgeGraphExplorer) => { explorer.sourcePageNumber = 3; }, 3],
      ['starts at the first page after a search', 3, async (explorer: LyraKnowledgeGraphExplorer) => {
        explorer.query = 'Node';
        await explorer.updateComplete;
        explorer.requestUpdate();
        await explorer.updateComplete;
      }, 1],
    ] as const) {
      it(when, async () => {
        const { explorer, release, child } = await mount(start);
        await change(explorer);
        release();
        await waitUntil(() => child.shadowRoot!.querySelector(`[data-source-key="node:${page - 1}"]`), `page ${page} is shown`);
        await explorer.updateComplete;
        expect([explorer.sourcePageNumber, child.sourcePageNumber]).to.deep.equal([page, page]);
      });
    }

    for (const [when, away, page] of [
      ['keeps its page after a move', () => undefined, 2],
      ['starts at the first page when the search changed during a move', (explorer: LyraKnowledgeGraphExplorer) => { explorer.query = 'Node'; }, 1],
    ] as const) {
      it(when, async () => {
        const { explorer, release, child } = await mount(2);
        release();
        await waitUntil(() => child.shadowRoot!.querySelector('[data-source-key="node:1"]'), 'page 2 is shown');
        const parent = explorer.parentElement!;
        explorer.remove();
        await new Promise(resolve => setTimeout(resolve, 20));
        away(explorer);
        parent.append(explorer);
        await new Promise(resolve => setTimeout(resolve, 60));
        await waitUntil(() => child.shadowRoot!.querySelector(`[data-source-key="node:${page - 1}"]`), `page ${page} is shown`);
        expect([explorer.sourcePageNumber, child.sourcePageNumber]).to.deep.equal([page, page]);
      });
    }

    it('reveals a record', async () => {
      const { explorer, release, child } = await mount();
      const revealed = explorer.revealSourceKey('node:2');
      await new Promise(resolve => setTimeout(resolve, 20));
      release();
      expect(await revealed).to.equal(true);
      expect(child.shadowRoot!.querySelector('[data-source-key="node:2"]') !== null).to.equal(true);
      expect(explorer.sourcePageNumber).to.equal(3);
    });

    it('opens the details of an activated node', async () => {
      const { explorer, release } = await mount();
      explorer.shadowRoot!.querySelector('[part="base"]')!.dispatchEvent(new CustomEvent('lr-entity-select', {
        detail: { entityId: '2' }, bubbles: true, composed: true,
      }));
      await new Promise(resolve => setTimeout(resolve, 20));
      release();
      await waitUntil(() => explorer.shadowRoot!.querySelector<HTMLElement & { open: boolean }>('[part="detail-popover"]')?.open, 'the details open');
      expect(explorer.selectedNodeId).to.equal('2');
    });
  });
}
