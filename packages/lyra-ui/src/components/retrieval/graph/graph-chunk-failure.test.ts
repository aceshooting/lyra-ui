import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { sinkTexts } from '../../../../test/announcements.js';
import { graphWork } from '../../../../test/graph-test-support.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-graph.js';
import type { LyraGraph } from './graph.class.js';
import { graphChunks } from './graph-chunks.js';

const nodes = [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }];
const edges = [{ source: 'a', target: 'b' }];
const sceneError = 'The graph view could not be loaded.';
const spatialError = 'The 3D drawing surface is unavailable. Graph items are available in List view.';
const recordsError = 'Graph records could not be loaded.';

const part = (graph: LyraGraph, name: string): HTMLElement | null => graph.shadowRoot!.querySelector(`[part~="${name}"]`);

type Chunk = keyof typeof graphChunks;
const original = { ...graphChunks };
let attempts = 0;

/** Makes one chunk of the graph fail like a request to a file that is gone. */
function breakChunk(chunk: Chunk): void {
  attempts = 0;
  Object.assign(graphChunks, { [chunk]: () => { attempts++; return Promise.reject(new Error('offline')); } });
}
afterEach(() => { Object.assign(graphChunks, original); });

for (const timing of ['while detached', 'after reattachment'] as const) {
  it(`draws and activates nodes when the SVG renderer loads ${timing} during a move`, async () => {
    // Load the code first so releasing it only takes microtasks, before the next task's teardown.
    const svg = await original.svg();
    let release!: () => void;
    const held = new Promise<typeof svg>(resolve => { release = () => resolve(svg); });
    graphChunks.svg = () => held;
    const parent = await fixture<HTMLDivElement>(html`<div></div>`);
    const graph = document.createElement('lr-graph');
    graph.layout = 'preset';
    graph.nodes = nodes.map((node, i) => ({ ...node, x: 100 + 100 * i, y: 100 }));
    graph.edges = edges;
    parent.append(graph);
    // updateComplete also waits for the held renderer. Let layout and the placeholder settle first.
    await waitUntil(() => graph.getNodePosition('b') !== undefined && !graph.isUpdatePending &&
      graph.getAttribute('aria-busy') === 'false', 'the graph has positions before SVG loads', { timeout: 10_000 });
    expect(part(graph, 'node') === null).to.equal(true);
    const pending = graphWork(graph).svgSurface.pendingLoad();
    expect(pending !== undefined).to.equal(true);
    graph.remove();
    if (timing === 'after reattachment') parent.append(graph);
    release();
    await pending;
    if (timing === 'while detached') parent.append(graph);
    await graph.updateComplete;

    expect(graph.shadowRoot!.querySelectorAll('[part="node"]').length).to.equal(2);
    expect(graph.getNodeScreenPosition('a') !== undefined).to.equal(true);
    const activated: string[] = [];
    graph.addEventListener('lr-node-activate', event => activated.push(event.detail.nodeId));
    part(graph, 'node')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(activated).to.deep.equal(['a']);
  });
}

for (const [chunk, renderer, drawn] of [
  ['svg', 'svg', 'node'],
  ['svg', 'unknown', 'node'],
  ['scene', 'svg', 'node'],
  ['reconciler', 'svg', 'node'],
  ['canvas', 'canvas', 'canvas'],
] as const) {
  it(`shows and announces a failed ${chunk} chunk of the 2D view with renderer ${renderer}, then draws after a retry`, async () => {
    breakChunk(chunk);
    const announced = sinkTexts('assertive').filter(text => text === sceneError).length;
    const graph = await fixture<LyraGraph>(html`<lr-graph renderer=${renderer as 'svg'} .nodes=${nodes} .edges=${edges}></lr-graph>`);
    await waitUntil(() => part(graph, 'error'), 'the failure is shown', { timeout: 10_000 });
    await graph.updateComplete;
    expect(part(graph, 'error')!.textContent!.trim()).to.equal(sceneError);
    expect(graph.getAttribute('aria-busy')).to.equal('false');
    expect(sinkTexts('assertive').filter(text => text === sceneError).length).to.equal(announced + 1);
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(attempts, 'a failure does not retry in a loop').to.be.lessThan(4);
    await expect(graph).to.be.accessible();

    Object.assign(graphChunks, original);
    graph.nodes = [...nodes, { id: 'c', label: 'C' }];
    await waitUntil(() => part(graph, drawn), 'the graph draws after a retry', { timeout: 10_000 });
    await graph.updateComplete;
    expect(part(graph, 'error') === null).to.equal(true);
    await waitUntil(() => graph.getNodePosition('c') !== undefined, 'the new node has a position');
  });
}

it('names the view, not a package to install, when the loader of the d3 peer cannot be fetched', async () => {
  const graph = document.createElement('lr-graph');
  (graph as unknown as { loadLibrary(): Promise<never> }).loadLibrary = () => Promise.reject(new Error('offline'));
  (await fixture<HTMLDivElement>(html`<div></div>`)).append(graph);
  await waitUntil(() => part(graph, 'error'), 'the failure is shown');
  await graph.updateComplete;
  expect(part(graph, 'error')!.textContent!.trim()).to.equal(sceneError);
});

it('draws with another renderer while the chunk of the first one stays unavailable', async () => {
  breakChunk('canvas');
  const graph = await fixture<LyraGraph>(html`<lr-graph renderer="canvas" .nodes=${nodes} .edges=${edges}></lr-graph>`);
  await waitUntil(() => part(graph, 'error'), 'the failure is shown', { timeout: 10_000 });
  graph.renderer = 'svg';
  await waitUntil(() => part(graph, 'node'), 'the SVG surface draws', { timeout: 10_000 });
  expect(part(graph, 'error') === null).to.equal(true);
});

it('lists the items of a 3D view whose drawing code cannot load, and draws when 3D is chosen again', async () => {
  breakChunk('builtin3d');
  const graph = await fixture<LyraGraph>(html`<lr-graph view="3d" .nodes=${nodes} .edges=${edges}></lr-graph>`);
  await waitUntil(() => part(graph, 'error'), 'the failure is shown', { timeout: 10_000 });
  await graph.updateComplete;
  expect(part(graph, 'error')!.textContent!.trim()).to.equal(spatialError);
  expect(part(graph, 'spatial-list')!.textContent).to.include('A');
  expect(sinkTexts('assertive')).to.include(spatialError);
  expect(attempts).to.equal(1);

  let loaded = 0;
  graphChunks.builtin3d = () => { loaded++; return original.builtin3d(); };
  graph.shadowRoot!.querySelector<HTMLButtonElement>('[data-spatial-action="3d"]')!.click();
  await waitUntil(() => part(graph, 'spatial-canvas') && loaded === 1, 'the 3D view loads again');
  await graph.updateComplete;
  expect(part(graph, 'error') === null).to.equal(true);
});

it('finishes its update in the 3D view only when the drawing code is there', async () => {
  const code = await original.builtin3d();
  let release!: () => void;
  const held = new Promise<typeof code>(resolve => { release = () => resolve(code); });
  let asked = 0;
  graphChunks.builtin3d = () => { asked++; return held; };
  const parent = await fixture<HTMLElement>(html`<div></div>`);
  const graph = document.createElement('lr-graph');
  Object.assign(graph, { view: '3d', nodes, edges });
  parent.append(graph);
  let complete = false;
  const updated = graph.updateComplete.then(() => { complete = true; });
  try {
    await waitUntil(() => asked === 1, 'the 3D view asks for its drawing code', { timeout: 10_000 });
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(complete, 'complete before the drawing code is there').to.equal(false);
  } finally { release(); }
  await updated;
  expect(asked).to.equal(1);
});

it('shows a failed source chunk with a retry button and settles pending lookups', async () => {
  breakChunk('source');
  const graph = await fixture<LyraGraph>(html`<lr-graph .graphSource=${{ revision: 1, records: { revision: 1,
    query: async () => ({ rows: [], total: 0, summary: { nodes: 0, edges: 0 } }), lookup: async () => [], locate: async () => null },
    scene: async () => ({ nodes: [], edges: [], total: { nodes: 0, edges: 0 }, coverage: 'complete', worldBounds: null }) }}></lr-graph>`);
  await waitUntil(() => part(graph, 'source-action'), 'the retry button is shown', { timeout: 10_000 });
  await graph.updateComplete;
  expect(part(graph, 'source-navigator')!.textContent).to.include(recordsError);
  expect(part(graph, 'source-navigator')!.getAttribute('aria-busy')).to.equal('false');
  expect(sinkTexts('assertive')).to.include(recordsError);
  expect(await graph.revealSourceKey('node:a')).to.equal(false);

  Object.assign(graphChunks, original);
  await focusByKeyboard(part(graph, 'source-action')!);
  await sendKeys({ press: 'Enter' });
  await waitUntil(() => !part(graph, 'source-navigator')!.textContent!.includes(recordsError), 'the source loads after a retry');
  await waitUntil(() => graph.shadowRoot!.activeElement?.getAttribute('part') === 'source-navigator',
    'focus moves from the removed button to the navigator');
  await graph.updateComplete;
});

/** A list of four records, one per page, whose source code loads only after `release()`. */
async function waitingSourceGraph(page = 1) {
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  graphChunks.source = async () => { await held; return original.source(); };
  const record = (index: number) => ({ key: `node:${index}`, order: index, value: { kind: 'node' as const, value: { id: String(index), label: `Node ${index}` } } });
  const summary = { nodes: 4, edges: 0 };
  const parent = await fixture<HTMLElement>(html`<div></div>`);
  const graph = document.createElement('lr-graph');
  graph.view = 'list';
  graph.sourcePageNumber = page;
  graph.sourcePageSize = 1;
  graph.graphSource = { revision: 1, records: { revision: 1,
    query: async ({ pageNumber, pageSize }) => ({ rows: [0, 1, 2, 3].slice((pageNumber - 1) * pageSize, pageNumber * pageSize).map(record), total: 4, summary }),
    lookup: async keys => keys.map(key => record(Number(key.slice(5)))), locate: async key => Number(key.slice(5)) },
    scene: async () => ({ nodes: [], edges: [], total: summary, coverage: 'complete', worldBounds: null }) };
  parent.append(graph);
  await new Promise(resolve => setTimeout(resolve, 20));
  const shows = (key: string) => waitUntil(() => graph.shadowRoot!.querySelector(`[data-source-key="${key}"]`), `${key} is shown`);
  return { graph, release, shows };
}

for (const action of ['page', 'size', 'none'] as const) {
  it(`a reveal that waits for the source code yields to a later paging assignment (${action})`, async () => {
    const { graph, release, shows } = await waitingSourceGraph();
    const revealed = graph.revealSourceKey('node:3');
    if (action === 'page') graph.sourcePageNumber = 2;
    else if (action === 'size') graph.sourcePageSize = 2;
    release();
    expect(await revealed).to.equal(action === 'none');
    await shows(action === 'none' ? 'node:3' : action === 'page' ? 'node:1' : 'node:0');
    await graph.updateComplete;
    expect(graph.sourcePageNumber).to.equal(action === 'none' ? 4 : action === 'page' ? 2 : 1);
    expect(graph.shadowRoot!.activeElement?.getAttribute('data-source-key') ?? null).to.equal(action === 'none' ? 'node:3' : null);
  });
}

it('the newest of several reveals that wait for the source code wins, and an invalid one does not count', async () => {
  const { graph, release, shows } = await waitingSourceGraph();
  const older = graph.revealSourceKey('node:3'), newer = graph.revealSourceKey('node:1'), invalid = graph.revealSourceKey('nothing');
  release();
  expect(await Promise.all([older, newer, invalid])).to.deep.equal([false, true, false]);
  await shows('node:1');
  expect(graph.sourcePageNumber).to.equal(2);
});

it('a page size assigned while the source code loads starts again at the first page', async () => {
  const { graph, release, shows } = await waitingSourceGraph(2);
  expect(graph.sourcePageNumber, 'the first page size keeps the first page number').to.equal(2);
  graph.sourcePageSize = 2;
  release();
  await shows('node:0');
  await graph.updateComplete;
  expect(graph.sourcePageNumber).to.equal(1);
});

it('a page number assigned after a new page size is kept while the source code loads', async () => {
  const { graph, release, shows } = await waitingSourceGraph(3);
  graph.sourcePageSize = 2;
  graph.sourcePageNumber = 2;
  release();
  await shows('node:2');
  await graph.updateComplete;
  expect(graph.sourcePageNumber).to.equal(2);
});
