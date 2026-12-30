import { expect, fixture, html } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { twoFrames } from '../../../../test/frames.js';
import { collectionTruncationWarningKey } from '../../../internal/collection-snapshot.js';
import '../../lr-org-chart.js';
import type { LyraOrgChart, LyraOrgChartNode } from './org-chart.class.js';

const team = (...ids: string[]): LyraOrgChartNode[] => [
  { id: 'r', name: 'Root', children: ids.map((id) => ({ id, name: `Person ${id}` })) },
];
const settle = async (el: LyraOrgChart): Promise<void> => { await el.updateComplete; await twoFrames(); await el.updateComplete; };
const active = (el: LyraOrgChart): HTMLElement | null => el.shadowRoot!.activeElement as HTMLElement | null;
const card = (el: LyraOrgChart, id: string): HTMLElement =>
  el.shadowRoot!.querySelector<HTMLElement>(`[role="treeitem"][data-node-id="${id}"]`)!;
const tabStops = (el: LyraOrgChart): (string | undefined)[] =>
  [...el.shadowRoot!.querySelectorAll<HTMLElement>('[role="treeitem"][tabindex="0"]')].map((node) => node.dataset['nodeId']);

/** A chart with the keyboard focus on person `a`. */
async function focused(nodes = team('a', 'b')): Promise<{ el: LyraOrgChart; selected: string[] }> {
  const el = await fixture<LyraOrgChart>(html`<lr-org-chart label="Team" .nodes=${nodes}></lr-org-chart>`);
  await settle(el);
  const selected: string[] = [];
  el.addEventListener('lr-select', (event) => selected.push(event.detail.key));
  card(el, 'r').focus();
  await sendKeys({ press: 'ArrowDown' });
  await settle(el);
  expect(active(el)?.dataset['nodeId']).to.equal('a');
  return { el, selected };
}

describe('<lr-org-chart> focus and selection stay on one person', () => {
  const changes: [string, (el: LyraOrgChart) => void, string][] = [
    ['no change', () => {}, 'a'],
    ['reordered people', (el) => { el.nodes = team('b', 'a'); }, 'a'],
    ['people added before', (el) => { el.nodes = team('x', 'y', 'a', 'b'); }, 'a'],
    ['another selectedKey', (el) => { el.selectedKey = 'b'; }, 'a'],
    ['reordered people with another selectedKey', (el) => { el.nodes = team('b', 'a'); el.selectedKey = 'b'; }, 'a'],
    ['the focused person removed', (el) => { el.nodes = team('b'); }, 'r'],
    ['the focused person disabled', (el) => {
      el.nodes = [{ id: 'r', name: 'Root', children: [{ id: 'a', name: 'Person a', disabled: true }, { id: 'b', name: 'Person b' }] }];
    }, 'r'],
    ['all branches closed', (el) => el.collapseAll(), 'r'],
  ];
  for (const [name, change, expected] of changes) {
    it(`selects the focused person after: ${name}`, async () => {
      const { el, selected } = await focused();
      change(el);
      await settle(el);
      expect(active(el)?.dataset['nodeId'], 'focus').to.equal(expected);
      expect(tabStops(el), 'tab stop').to.deep.equal([expected]);
      await sendKeys({ press: 'Enter' });
      await settle(el);
      expect([el.selectedKey, ...selected]).to.deep.equal([expected, expected]);
    });
  }

  it('does not select anybody else when Enter comes before the new people are rendered', async () => {
    const { el, selected } = await focused();
    el.nodes = team('b');
    active(el)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true }));
    expect(selected).to.deep.equal([]);
  });

  it('keeps focus on the same control of a card that moves', async () => {
    const el = await fixture<LyraOrgChart>(html`<lr-org-chart label="Team" .nodes=${team('a', 'b')}
      .renderNode=${(node: LyraOrgChartNode) => html`<button data-of=${node.id}>${node.name}</button>`}></lr-org-chart>`);
    await settle(el);
    for (const [id, order] of [['a', ['b', 'a']], ['b', ['a', 'b']]] as const) {
      const button = card(el, id).querySelector<HTMLButtonElement>(`[data-of="${id}"]`)!;
      button.focus();
      el.nodes = team(...order);
      await settle(el);
      expect(active(el) === button, id).to.equal(true);
      expect(button.dataset['of']).to.equal(id);
      expect(tabStops(el)).to.deep.equal([id]);
    }
  });

  it('never takes focus from outside, and then follows selectedKey with the tab stop', async () => {
    const { el } = await focused();
    const outside = await fixture<HTMLButtonElement>(html`<button>Outside</button>`);
    outside.focus();
    for (const change of [
      () => { el.nodes = team('b', 'a'); },
      () => { el.selectedKey = 'b'; },
      () => { el.nodes = team('b'); },
      () => { el.nodes = []; },
    ]) {
      change();
      await settle(el);
      expect(document.activeElement === outside).to.equal(true);
      if (el.selectedKey && el.nodes.length > 0) expect(tabStops(el)).to.deep.equal(['b']);
    }
  });
});

describe('<lr-org-chart> reaches and counts every person', () => {
  const mixed = (collapsed = false): LyraOrgChartNode[] => [{ id: 'r', name: 'R', children: [
    { id: 'a', name: 'A' },
    { id: 'b', name: 'B', disabled: true, collapsed, children: [{ id: 'd', name: 'D' }] },
    { id: 'c', name: 'C' },
  ] }];
  for (const [collapsed, orientation, keys, expected] of [
    [false, 'vertical', ['ArrowDown', 'ArrowRight', 'ArrowRight', 'ArrowLeft', 'ArrowUp'], ['a', 'd', 'c', 'd', 'r']],
    [false, 'horizontal', ['ArrowRight', 'ArrowDown', 'ArrowDown', 'ArrowUp', 'ArrowLeft'], ['a', 'd', 'c', 'd', 'r']],
    [true, 'vertical', ['ArrowDown', 'ArrowRight', 'ArrowLeft'], ['a', 'c', 'a']],
  ] as const) {
    it(`steps through the reports of a disabled manager, ${orientation}${collapsed ? ', collapsed' : ''}`, async () => {
      const el = await fixture<LyraOrgChart>(html`<lr-org-chart label="Team" orientation=${orientation} .nodes=${mixed(collapsed)}></lr-org-chart>`);
      await settle(el);
      card(el, 'r').focus();
      const seen: (string | undefined)[] = [];
      for (const key of keys) {
        await sendKeys({ press: key });
        await settle(el);
        seen.push(active(el)?.dataset['nodeId']);
      }
      expect(seen).to.deep.equal(expected);
    });
  }

  for (const depth of [undefined, 0]) it(`opens the path to a person focused before the first render, depth ${depth}`, async () => {
    const el = document.createElement('lr-org-chart');
    if (depth !== undefined) el.defaultExpandedDepth = depth;
    el.nodes = [{ id: 'r', name: 'R', collapsed: depth === undefined, children: [{ id: 'a', name: 'A' }] }];
    expect(el.focusNode('a')).to.equal(true);
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    host.append(el);
    await settle(el);
    expect(active(el)?.dataset['nodeId']).to.equal('a');
  });

  it('gives the only person a tab stop as soon as they are enabled', async () => {
    const el = await fixture<LyraOrgChart>(html`<lr-org-chart label="Team" .nodes=${[{ id: 'a', name: 'A', disabled: true }]}></lr-org-chart>`);
    await settle(el);
    expect(tabStops(el)).to.deep.equal([]);
    el.nodes = [{ id: 'a', name: 'A' }];
    await settle(el);
    expect(tabStops(el)).to.deep.equal(['a']);
  });

  it('reports people that the collection limit left out', async () => {
    expectDevWarning(collectionTruncationWarningKey('lr-org-chart', 'nodes'));
    const full = document.createElement('lr-org-chart');
    full.maxNodes = 10_000;
    const people = Array.from({ length: 10_001 }, (_, index) => ({ id: `n${index}`, name: `N${index}` }));
    full.nodes = people;
    expect(full.dataTruncated).to.equal(true);
    const el = await fixture<LyraOrgChart>(html`<lr-org-chart label="Team" max-nodes="1" .nodes=${people}></lr-org-chart>`);
    expect(el.shadowRoot!.querySelector('[part="limit"]')!.textContent).to.include('10,001');
    el.nodes = team('a');
    el.maxNodes = 1_000;
    await settle(el);
    expect([el.dataTruncated, el.shadowRoot!.querySelectorAll('[part="limit"]').length]).to.deep.equal([false, 0]);
    expectDevWarning(collectionTruncationWarningKey('lr-org-chart', 'dottedLinks'));
    el.dottedLinks = Array.from({ length: 10_001 }, () => ({ from: 'a', to: 'a' }));
    await settle(el);
    const notices = [...el.shadowRoot!.querySelectorAll('[part="limit"]')];
    expect(notices.map(notice => notice.textContent)).to.deep.equal(['Some chart data was omitted because an input limit was reached. Provide a smaller or pre-aggregated dataset to represent the omitted values.']);
    expect(el.shadowRoot!.querySelector('[role="tree"]')!.getAttribute('aria-describedby')).to.equal(notices[0]!.id);
  });

  it('looks the cards up once for a key press among many people', async () => {
    const ids = Array.from({ length: 60 }, (_, index) => `p${index}`);
    const { el } = await focused(team('a', ...ids));
    const root = el.shadowRoot!;
    const all = root.querySelectorAll.bind(root);
    let lookups = 0;
    root.querySelectorAll = ((selector: string) => {
      if (selector.includes('treeitem')) lookups += 1;
      return all(selector);
    }) as typeof root.querySelectorAll;
    try {
      active(el)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, composed: true, cancelable: true }));
    } finally {
      Reflect.deleteProperty(root, 'querySelectorAll');
    }
    expect(lookups).to.be.at.most(1);
    expect(active(el)?.dataset['nodeId']).to.equal('a');
    for (const [key, id] of [['ArrowRight', 'p0'], ['End', 'p59'], ['ArrowUp', 'r']] as const) {
      await sendKeys({ press: key });
      await settle(el);
      expect(active(el)?.dataset['nodeId'], key).to.equal(id);
    }
  });
});
