import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-virtual-list.js';
import type { LyraVirtualList, LyraVirtualListGroup } from '../../lr-virtual-list.js';

const mount = (): Promise<LyraVirtualList> => fixture<LyraVirtualList>(html`<lr-virtual-list
  row-height="40" style="--lr-virtual-list-height: 200px" .items=${['a', 'b', 'c']}
  .renderItem=${(item: unknown) => html`<span>${String(item)}</span>`}></lr-virtual-list>`);
const keys = (el: LyraVirtualList): (string | undefined)[] => el.renderedRows.map((row) => row.dataset['rowKey']);
const groupCount = (el: LyraVirtualList): number => el.shadowRoot!.querySelectorAll('[part="group"]').length;

it('renders an indexed source whose key members throw or return unusable keys by position', async () => {
  const el = await mount();
  el.source = { count: 3, itemAt: (index: number) => `item ${index}`, keyAt: () => { throw new Error('no key'); } };
  await el.updateComplete;
  const positional = keys(el);
  expect(positional).to.have.length(3);
  expect(new Set(positional).size).to.equal(3);
  expect(el.renderedRows.map((row) => row.textContent!.trim())).to.deep.equal(['item 0', 'item 1', 'item 2']);
  el.source = { count: 3, itemAt: (index: number) => `item ${index}`, keyAt: () => ({}) as string, indexOfKey: () => 'first' as unknown as number };
  await el.updateComplete;
  expect(keys(el)).to.deep.equal(positional);
});

it('keeps rows rendering through unreadable, non-array and holed group lists', async () => {
  const el = await mount();
  const group: LyraVirtualListGroup = { key: 'g', label: 'Group', startIndex: 0 };
  el.groups = [group];
  await el.updateComplete;
  expect(groupCount(el)).to.equal(1);
  const unreadable = { ...group, get key(): string { throw new Error('denied'); } };
  for (const groups of ['none', [unreadable], [, ], [undefined], 'other']) {
    (el as { groups: unknown }).groups = groups;
    await el.updateComplete;
    expect(el.renderedRows).to.have.length(3);
    expect(groupCount(el)).to.equal(0);
  }
  // Equal contents in a new array keep the rendered marker.
  el.groups = [group];
  await el.updateComplete;
  const marker = el.shadowRoot!.querySelector('[part="group"]');
  el.groups = [group];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="group"]') === marker && marker !== null).to.equal(true);
});

it('measures rows when the row height is not a number or numeric text', async () => {
  const el = await mount();
  for (const value of [{}, null, 'tall', -5, NaN]) {
    (el as { rowHeight: unknown }).rowHeight = value;
    expect(el.rowHeight).to.equal('auto');
  }
  (el as { rowHeight: unknown }).rowHeight = '32';
  expect(el.rowHeight).to.equal(32);
  await el.updateComplete;
  expect(el.offsetForIndex(2)).to.equal(64);
});
