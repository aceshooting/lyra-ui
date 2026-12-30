import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import { graphEl, NODE_COUNT_TIMEOUT } from '../../../../test/knowledge-graph-explorer-fixtures.js';
import type { LyraKnowledgeGraphExplorer } from './knowledge-graph-explorer.class.js';
import { LyraGraph } from '../graph/graph.class.js';
import '../../lr-knowledge-graph-explorer.js';

const people = [
  { id: 'marie', label: 'Marie Curie' },
  { id: 'pierre', label: 'Pierre Curie' },
  { id: 'irene', label: 'Irene Curie' },
];

describe('lr-knowledge-graph-explorer API boundaries', () => {
  it('resolves revealSourceKey() to false without a graph source', async () => {
    const el = await fixture<LyraKnowledgeGraphExplorer>(html`<lr-knowledge-graph-explorer .nodes=${people}></lr-knowledge-graph-explorer>`);
    el.query = 'curie';
    expect(await el.revealSourceKey('node:marie')).to.equal(false);
    // The no-source early return leaves the toolbar filter untouched.
    expect(el.query).to.equal('curie');
  });

  it('resolves focusNode() to false if the element stays detached', async () => {
    const el = document.createElement('lr-knowledge-graph-explorer') as LyraKnowledgeGraphExplorer;
    el.graphSource = { revision: 1, project: () => new Promise(() => {}) } as unknown as LyraKnowledgeGraphExplorer['graphSource'];
    expect(await Promise.race([el.focusNode('marie'), aTimeout(NODE_COUNT_TIMEOUT)])).to.equal(false);
  });

  it('centers a node requested just before append without changing selection', async () => {
    const box = await fixture<HTMLElement>(html`<div></div>`);
    const el = document.createElement('lr-knowledge-graph-explorer');
    el.nodes = people;
    let changes = 0;
    el.addEventListener('lr-selection-change', () => { changes += 1; });

    const focused = el.focusNode('marie');
    box.append(el);

    expect(await Promise.race([focused, aTimeout(NODE_COUNT_TIMEOUT)])).to.equal(true);
    expect(graphEl(el).shadowRoot!.querySelector('[part="live-region"]')?.textContent).to.contain('Centered on Marie Curie');
    expect(el.selectedNodeId).to.equal(null);
    expect(changes).to.equal(0);
  });

  it('also resolves a local node request when the element is never appended', async () => {
    const el = document.createElement('lr-knowledge-graph-explorer');
    el.nodes = people;
    expect(await Promise.race([el.focusNode('marie'), aTimeout(NODE_COUNT_TIMEOUT)])).to.equal(false);
  });

  it('keeps a fit requested before insertion after it cancels an earlier node request', async () => {
    const box = await fixture<HTMLElement>(html`<div></div>`);
    const el = document.createElement('lr-knowledge-graph-explorer');
    el.nodes = people;
    const first = el.focusNode('marie');
    el.fit({ padding: 37 });
    expect(await Promise.race([first, aTimeout(NODE_COUNT_TIMEOUT)])).to.equal(false);
    const fit = LyraGraph.prototype.fit;
    const calls: LyraGraph[] = [];
    LyraGraph.prototype.fit = function (options) {
      if (options?.padding === 37) calls.push(this);
      fit.call(this, options);
    };
    try {
      box.append(el);
      await waitUntil(() => calls.length > 0);
      expect(calls.length).to.equal(1);
      expect(calls[0] === graphEl(el)).to.equal(true);
    } finally {
      LyraGraph.prototype.fit = fit;
    }
  });

  it('lets a call just after append supersede the one just before it', async () => {
    const box = await fixture<HTMLElement>(html`<div></div>`);
    const el = document.createElement('lr-knowledge-graph-explorer');
    el.nodes = people;

    const first = el.focusNode('marie');
    box.append(el);
    const second = el.focusNode('pierre');

    expect(await Promise.race([Promise.all([first, second]), aTimeout(NODE_COUNT_TIMEOUT)])).to.deep.equal([false, true]);
    expect(graphEl(el).shadowRoot!.querySelector('[part="live-region"]')?.textContent).to.contain('Centered on Pierre Curie');
    expect(el.selectedNodeId).to.equal(null);
  });

  it('ignores a search input that repeats the current query', async () => {
    const el = await fixture<LyraKnowledgeGraphExplorer>(html`<lr-knowledge-graph-explorer .nodes=${people}></lr-knowledge-graph-explorer>`);
    const search = el.shadowRoot!.querySelector('[part="search"]')!;
    const changes: unknown[] = [];
    el.addEventListener('lr-search-change', (event) => changes.push((event as CustomEvent).detail));
    search.dispatchEvent(new CustomEvent('lr-input', { detail: { value: 'curie' }, bubbles: true, composed: true }));
    await el.updateComplete;
    expect(el.query).to.equal('curie');
    const afterFirst = changes.length;
    search.dispatchEvent(new CustomEvent('lr-input', { detail: { value: 'curie' }, bubbles: true, composed: true }));
    await el.updateComplete;
    expect(changes.length).to.equal(afterFirst);
    expect(el.query).to.equal('curie');
  });

  it('leaves search-result focus and default handling alone for a non-navigation key', async () => {
    const el = await fixture<LyraKnowledgeGraphExplorer>(html`<lr-knowledge-graph-explorer .nodes=${people} query="curie"></lr-knowledge-graph-explorer>`);
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="search-result"] button').length === 3, 'search results');
    const buttons = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="search-result"] button')];
    buttons[1]!.focus();
    const ignored = new KeyboardEvent('keydown', { key: 'a', bubbles: true, cancelable: true });
    buttons[1]!.dispatchEvent(ignored);
    expect(ignored.defaultPrevented).to.equal(false);
    expect(el.shadowRoot!.activeElement === buttons[1]).to.equal(true);
    const end = new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true });
    buttons[1]!.dispatchEvent(end);
    expect(end.defaultPrevented).to.equal(true);
    expect(el.shadowRoot!.activeElement === buttons[2]).to.equal(true);
  });
});

it('forgets a hovered node that the pointer left while hover highlighting was off', async () => {
  const el = await fixture<LyraKnowledgeGraphExplorer>(html`<lr-knowledge-graph-explorer highlight="hover" .nodes=${people}></lr-knowledge-graph-explorer>`);
  const graph = el.shadowRoot!.querySelector('lr-graph')!;
  const send = (name: string) => graph.dispatchEvent(new CustomEvent(name, { detail: { nodeId: 'marie' }, bubbles: true, composed: true }));
  send('lr-node-enter');
  await el.updateComplete;
  expect(graph.dimmedNodeIds.length).to.equal(2);
  el.highlight = 'none';
  await el.updateComplete;
  send('lr-node-leave');
  el.highlight = 'hover';
  await el.updateComplete;
  expect(graph.dimmedNodeIds.length).to.equal(0);
});

it('refuses a pin past the limit and still removes one', () => {
  // Never connected: 10,000 rendered chips are not under test.
  const el = document.createElement('lr-knowledge-graph-explorer');
  el.pinnedNodeIds = Array.from({ length: 10_000 }, (_, index) => `p${index}`);
  const lengths: Array<number | undefined> = [];
  for (const name of ['lr-pin-change-request', 'lr-pin-change'] as const) {
    el.addEventListener(name, (event) => lengths.push(event.detail?.pinnedNodeIds.length));
  }
  const pins = el as unknown as { togglePin(id: string): void };
  pins.togglePin('new');
  expect(lengths).to.deep.equal([]);
  pins.togglePin('p0');
  expect(lengths).to.deep.equal([9_999, 9_999]);
});
