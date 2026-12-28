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

  it('stay closed after "Collapse all", also when a host stores the branches one at a time', async () => {
    const chart = await fixture<LyraOrgChart>(html`<lr-org-chart label="Team" query="Bob" .nodes=${[
      { id: 'a', name: 'Ada' }, { id: 'c', parentId: 'a', name: 'Cid' }, { id: 'b', parentId: 'c', name: 'Bob' }]}></lr-org-chart>`);
    const press = async (part: string): Promise<void> => {
      chart.shadowRoot!.querySelector<HTMLButtonElement>(`[part="${part}"]`)!.click();
      await chart.updateComplete;
    };
    for (const stores of [false, true]) {
      const events: string[] = [];
      const stored = new Set<string>();
      const listener = (event: CustomEvent<{ key: string; expanded: boolean }>): void => {
        const { key, expanded } = event.detail;
        events.push(`${key} ${expanded}`);
        if (!stores) return;
        if (expanded) stored.delete(key);
        else stored.add(key);
        chart.collapsedKeys = [...stored];
      };
      chart.addEventListener('lr-toggle', listener);
      await press('collapse-all');
      expect([cards(chart), chart.collapsedKeys.join()], `stores: ${stores}`).to.deep.equal([1, 'a,c']);
      await press('collapse-all');
      await press('expand-all');
      expect([cards(chart), chart.collapsedKeys.length], `stores: ${stores}`).to.deep.equal([3, 0]);
      await press('expand-all');
      expect(events).to.deep.equal(['a false', 'c false', 'a true', 'c true']);
      chart.removeEventListener('lr-toggle', listener);
    }
  });

  it('stay closed when collapseAll() follows a new query in the same task', async () => {
    el.query = '';
    el.expandAll();
    await el.updateComplete;
    el.query = 'Bob';
    el.collapseAll();
    await el.updateComplete;
    expect([cards(el), [...el.collapsedKeys]]).to.deep.equal([1, ['a']]);
    el.query = 'bo';
    await el.updateComplete;
    expect(cards(el), 'a new query shows its match').to.equal(2);
  });

  it('open with the * key before its events, whose listener has the last word', async () => {
    el.query = '';
    await el.updateComplete;
    const seen: string[] = [];
    el.addEventListener('lr-toggle', () => { seen.push(el.collapsedKeys.join()); el.collapsedKeys = ['a']; });
    card('a').dispatchEvent(new KeyboardEvent('keydown', { key: '*', bubbles: true, composed: true }));
    await el.updateComplete;
    expect([seen, [...el.collapsedKeys], cards(el)]).to.deep.equal([[''], ['a'], 1]);
  });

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

for (const [method, collapsed, shown] of [['collapseAll', false, 1], ['expandAll', true, 2]] as const) {
  it(`keeps ${method}() called right after the first people arrive`, async () => {
    const chart = await fixture<LyraOrgChart>(html`<lr-org-chart label="Team"></lr-org-chart>`);
    chart.nodes = [{ id: 'a', name: 'Ada', collapsed }, { id: 'b', parentId: 'a', name: 'Bob' }];
    chart[method]();
    await chart.updateComplete;
    expect(cards(chart)).to.equal(shown);
  });
}

for (const [method, depth, shown] of [['collapseAll', 1, 1], ['expandAll', 0, 2]] as const) {
  it(`keeps ${method}() called right after a change to the default depth`, async () => {
    const chart = await fixture<LyraOrgChart>(html`<lr-org-chart label="Team"
      .nodes=${[{ id: 'a', name: 'Ada' }, { id: 'b', parentId: 'a', name: 'Bob' }]}></lr-org-chart>`);
    chart.defaultExpandedDepth = depth;
    chart[method]();
    await chart.updateComplete;
    expect(cards(chart)).to.equal(shown);
  });
}

it('opens the path to a new person before the first render of their branches', async () => {
  const chart = await fixture<LyraOrgChart>(html`<lr-org-chart label="Team"></lr-org-chart>`);
  chart.nodes = [
    { id: 'a', name: 'Ada', collapsed: true },
    { id: 'b', name: 'Bob', parentId: 'a', collapsed: true },
    { id: 'c', name: 'Cid', parentId: 'b' },
  ];
  expect(chart.expandTo('c')).to.equal(true);
  await chart.updateComplete;
  expect(cards(chart)).to.equal(3);
});

it('keeps focus on a visible person when the default depth just changed', async () => {
  const chart = await fixture<LyraOrgChart>(html`<lr-org-chart label="Team"
    .nodes=${[{ id: 'a', name: 'Ada' }, { id: 'b', parentId: 'a', name: 'Bob' }]}></lr-org-chart>`);
  chart.defaultExpandedDepth = 0;
  expect(chart.focusNode('b')).to.equal(true);
  await chart.updateComplete;
  expect(chart.shadowRoot!.activeElement?.getAttribute('data-node-id')).to.equal('b');
});
