import { expect, fixture, html } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { twoFrames } from '../../../../test/frames.js';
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
