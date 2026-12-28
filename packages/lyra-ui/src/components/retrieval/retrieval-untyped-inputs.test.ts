import { expect, fixture, html } from '@open-wc/testing';
import '../lr-entity-chip.js';
import '../lr-knowledge-graph-explorer.js';
import '../lr-knowledge-base.js';
import '../lr-mind-map.js';
import '../lr-rag-eval-dashboard.js';
import '../lr-research-progress.js';
import '../lr-retrieval-trace.js';
import '../lr-provenance-panel.js';
import '../lr-retrieval-search.js';
import '../lr-source-list.js';
import '../lr-source-card.js';
import type { LyraKnowledgeGraphExplorer } from '../lr-knowledge-graph-explorer.js';
import type { LyraRetrievalSearch } from '../lr-retrieval-search.js';
import { fittedGraphCamera, SpatialProjectionWorkspace } from './graph/graph-spatial.js';
import type { SpatialPrimitive, SpatialWorldNode } from './graph/graph-spatial-camera.js';
import { admitGraphEngineColumns } from './graph/graph-engine-columns.js';
import { announceAfterFirstPaint } from './retrieval-announcements.js';

for (const [name, template] of [
  ['provenance', html`<lr-provenance-panel .provenance=${undefined}></lr-provenance-panel>`],
  ['types', html`<lr-provenance-panel .types=${undefined}></lr-provenance-panel>`],
  ['metrics', html`<lr-rag-eval-dashboard .metrics=${undefined}></lr-rag-eval-dashboard>`],
  ['runs', html`<lr-rag-eval-dashboard .runs=${undefined}></lr-rag-eval-dashboard>`],
  ['steps', html`<lr-research-progress .steps=${undefined}></lr-research-progress>`],
  ['stages', html`<lr-retrieval-trace .stages=${undefined}></lr-retrieval-trace>`],
] as const) {
  it(`renders the empty state when the first ${name} binding is undefined`, async () => {
    const el = await fixture<HTMLElement>(template);
    expect(el.shadowRoot!.querySelectorAll('[part="empty"]').length).to.equal(1);
  });
}

it('renders an empty knowledge table when the first sources binding is undefined', async () => {
  const el = await fixture<HTMLElement>(html`<lr-knowledge-base .sources=${undefined}></lr-knowledge-base>`);
  expect(el.shadowRoot!.querySelector('lr-table')!.rows.length).to.equal(0);
});

it('selects nothing from a chip without an entity id', async () => {
  const chip = await fixture<HTMLElement>(html`<lr-entity-chip entity-id=" " text="Paris"></lr-entity-chip>`);
  let selected = 0;
  chip.addEventListener('lr-entity-select', () => { selected += 1; });
  chip.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
  expect(selected).to.equal(0);
});

it('reports an empty source id for a listed card whose id is not text', async () => {
  const list = await fixture<HTMLElement>(html`<lr-source-list expanded>
    <lr-source-card heading="Report" .sourceId=${42 as unknown as string}></lr-source-card></lr-source-list>`);
  const ids: unknown[] = [];
  list.addEventListener('lr-open', (event) => { event.preventDefault(); ids.push((event as CustomEvent<{ sourceId: unknown }>).detail.sourceId); });
  list.querySelector('lr-source-card')!.shadowRoot!.querySelector<HTMLElement>('[part="title"]')!.click();
  expect(ids).to.deep.equal(['']);
});

it('reads a query and an error text that are not strings as empty', async () => {
  const el = await fixture<LyraRetrievalSearch>(html`<lr-retrieval-search query="tides" error-text="Offline"></lr-retrieval-search>`);
  Object.assign(el, { query: { text: 'tides' }, errorText: new Error('Offline') });
  await el.updateComplete;
  expect([el.query, el.errorText]).to.deep.equal(['', '']);
  expect(el.shadowRoot!.textContent).not.to.include('Offline');
});

it('reports no previously hidden types when the bound value is not a list', async () => {
  const el = await fixture<LyraKnowledgeGraphExplorer>(html`<lr-knowledge-graph-explorer
    .nodes=${[{ id: 'a', label: 'Alpha', type: 'city' }, { id: 'b', label: 'Beta', type: 'river' }]}></lr-knowledge-graph-explorer>`);
  el.hiddenTypes = 'city' as unknown as string[];
  await el.updateComplete;
  const previous: unknown[] = [];
  el.addEventListener('lr-hidden-types-change-request', (event) => {
    event.preventDefault();
    previous.push((event as CustomEvent<{ previousHiddenTypes: unknown }>).detail.previousHiddenTypes);
  });
  el.shadowRoot!.querySelector('[part="legend"]')!.dispatchEvent(
    new CustomEvent('lr-visibility-change-request', { cancelable: true, detail: { hiddenTypes: ['river'] } }));
  expect(previous).to.deep.equal([[]]);
});

it('keeps the readable parts of a relationship path that has holes and unknown parts', async () => {
  const path = [{ kind: 'node', node: { id: 'a', label: 'Alpha' } }, null, { kind: 'other' }, { kind: 'edge', relation: 'knows' }, { kind: 'node', node: { id: 'b', label: 'Beta' } }];
  const el = await fixture<HTMLElement>(html`<lr-provenance-panel .provenance=${{ relationships: [{ path }] }}></lr-provenance-panel>`);
  const strip = el.shadowRoot!.querySelector('lr-path-strip') as HTMLElement & { updateComplete: Promise<unknown> };
  await strip.updateComplete;
  expect(strip.shadowRoot!.textContent).to.include('Alpha').and.to.include('Beta');
});

it('drops its tab stop when every mind map topic goes away, and finds one when topics return', async () => {
  const el = await fixture<HTMLElement & { topics: unknown[]; updateComplete: Promise<unknown> }>(html`
    <lr-mind-map .topics=${[{ id: 'a', label: 'Alpha' }]}></lr-mind-map>`);
  const topicStops = () => [...el.shadowRoot!.querySelectorAll('[data-id][tabindex="0"]')].map((node) => node.getAttribute('data-id'));
  const before = topicStops().length;
  el.topics = [];
  await el.updateComplete;
  expect(topicStops().includes('a')).to.equal(false);
  el.topics = [{ id: 'b', label: 'Beta' }];
  await el.updateComplete;
  expect(topicStops().length).to.equal(before);
});

describe('3D graph helpers given values no camera produces', () => {
  const primitive = (kind: 'node' | 'link', depth: number) => ({ kind, depth, value: {} }) as unknown as SpatialPrimitive;

  it('still paints back to front, links first at equal depth', () => {
    const ordered = new SpatialProjectionWorkspace().order([
      primitive('node', 0), primitive('link', 0), primitive('node', -2), primitive('link', 5), primitive('link', 5),
    ]);
    expect(ordered.map(({ kind, depth }) => `${kind}${depth}`)).to.deep.equal(['link5', 'link5', 'link0', 'node0', 'node-2']);
  });

  it('fits the nodes and ignores a curved edge to a missing node', () => {
    const nodes = ['a', 'b'].map((id, index): SpatialWorldNode => ({
      node: { id, label: id }, position: { x: index * 100, y: 0, z: 0 }, radius: 5, shape: 'circle',
    }));
    const viewport = { width: 300, height: 200 };
    const dangling = fittedGraphCamera(nodes, viewport, 24, [{ source: 'a', target: 'gone', curvature: 0.5 }]);
    expect(dangling).to.deep.equal(fittedGraphCamera(nodes, viewport));
  });

  it('refuses graph columns that are not a record', () => {
    for (const input of [null, 'ids', 3, [['a', 'b']]]) expect(admitGraphEngineColumns(input).ok).to.equal(false);
  });
});

it('announces without waiting for a frame the hidden document never paints', async () => {
  let announced = 0;
  let frames = 0;
  const defaultView = {
    setTimeout: window.setTimeout.bind(window),
    requestAnimationFrame: () => { frames += 1; return 0; },
  };
  const host = { updateComplete: Promise.resolve(true), isConnected: true, ownerDocument: { hidden: true, defaultView } };
  await announceAfterFirstPaint(host as unknown as Parameters<typeof announceAfterFirstPaint>[0], () => true, () => { announced += 1; });
  expect([announced, frames]).to.deep.equal([1, 0]);
});
