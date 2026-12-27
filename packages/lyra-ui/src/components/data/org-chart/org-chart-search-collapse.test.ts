import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-org-chart.js';
import type { LyraOrgChart } from '../../lr-org-chart.js';

const cards = (el: LyraOrgChart): number => el.shadowRoot!.querySelectorAll('[part~="card"]').length;
const toggle = async (el: LyraOrgChart): Promise<void> => {
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="toggle"]')!.click();
  await el.updateComplete;
};

describe('lr-org-chart branches closed during a search', () => {
  let el: LyraOrgChart;
  beforeEach(async () => {
    el = await fixture<LyraOrgChart>(html`<lr-org-chart label="Team" query="Bob" .collapsedKeys=${['a']}
      .nodes=${[{ id: 'a', name: 'Ada' }, { id: 'b', parentId: 'a', name: 'Bob' }]}></lr-org-chart>`);
    expect(cards(el), 'the search shows the match').to.equal(2);
  });

  it('stay closed when a host writes the keys back', async () => {
    el.addEventListener('lr-toggle', () => { el.collapsedKeys = [...el.collapsedKeys]; });
    await toggle(el);
    expect(cards(el)).to.equal(1);
    await toggle(el);
    expect(cards(el)).to.equal(2);
  });

  it('are shown for the match again after the keys left them out', async () => {
    await toggle(el);
    expect(cards(el)).to.equal(1);
    el.collapsedKeys = [];
    el.collapsedKeys = ['a'];
    await el.updateComplete;
    expect(cards(el)).to.equal(2);
  });

  const card = (key: string) => el.shadowRoot!.querySelector<HTMLElement>(`[role="treeitem"][data-node-id="${key}"]`)!;
  for (const [how, open] of [
    ['expandAll()', () => el.expandAll()],
    ['expandTo()', () => el.expandTo('b')],
    ['focusNode()', () => el.focusNode('b')],
    ['the * key', () => card('a').dispatchEvent(new KeyboardEvent('keydown', { key: '*', bubbles: true, composed: true }))],
  ] as const) {
    it(`are shown for the match again after ${how} opened them`, async () => {
      await toggle(el);
      expect(cards(el)).to.equal(1);
      open();
      await el.updateComplete;
      expect([cards(el), el.collapsedKeys.length]).to.deep.equal([2, 0]);
      el.collapsedKeys = ['a'];
      await el.updateComplete;
      expect(cards(el)).to.equal(2);
    });
  }

  it('are shown for the match again after their person left the chart and came back', async () => {
    const chart = await fixture<LyraOrgChart>(html`<lr-org-chart label="Team" query="Bob" default-expanded-depth="0"
      .nodes=${[{ id: 'a', name: 'Ada' }, { id: 'b', parentId: 'a', name: 'Bob' }]}></lr-org-chart>`);
    const { nodes } = chart;
    await toggle(chart);
    expect(cards(chart)).to.equal(1);
    chart.nodes = [{ id: 'x', name: 'Bobby' }];
    await chart.updateComplete;
    chart.nodes = nodes;
    await chart.updateComplete;
    expect([cards(chart), chart.collapsedKeys.length]).to.deep.equal([2, 1]);
  });
});
