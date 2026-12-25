import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-virtual-list.js';
import type { LyraVirtualList } from '../../lr-virtual-list.js';

const rows = (el: LyraVirtualList): string[] =>
  [...el.shadowRoot!.querySelectorAll('[part="row"]')].map((row) => row.textContent!.trim());
const groups = (el: LyraVirtualList): string[] =>
  [...el.shadowRoot!.querySelectorAll('[part="group"]')].map((group) => group.textContent!.trim());

async function mount(properties: Record<string, unknown>): Promise<LyraVirtualList> {
  const el = await fixture<LyraVirtualList>(html`<lr-virtual-list style="--lr-virtual-list-height:200px" row-height="20"
    .renderItem=${(item: unknown) => html`<span>${item}</span>`}></lr-virtual-list>`);
  Object.assign(el, properties);
  await el.updateComplete;
  return el;
}

describe('lr-virtual-list with values that break its contract', () => {
  it('renders an indexed source whose key methods return unusable values or throw', async () => {
    for (const broken of [
      { keyAt: () => ({}), indexOfKey: () => 'first' },
      { keyAt: () => { throw new Error('key'); }, indexOfKey: () => { throw new Error('index'); } },
      { keyAt: 'no', indexOfKey: 3 },
    ]) {
      const el = await mount({ source: { count: 3, itemAt: (index: number) => `Row ${index}`, ...broken } });
      expect(rows(el)).to.deep.equal(['Row 0', 'Row 1', 'Row 2']);
      el.activeItemId = 'missing';
      await el.updateComplete;
      expect(rows(el)).to.deep.equal(['Row 0', 'Row 1', 'Row 2']);
    }
  });

  it('keys a row by its index when keyFunction returns neither text nor a number', async () => {
    const el = await mount({ items: ['a', 'b'], keyFunction: () => ({}) });
    expect(rows(el)).to.deep.equal(['a', 'b']);
    el.items = ['a', 'b', 'c'];
    await el.updateComplete;
    expect(rows(el)).to.deep.equal(['a', 'b', 'c']);
  });

  it('compares replaced groups entry by entry and survives an unreadable one', async () => {
    const start = { key: 's', label: 'Start', startIndex: 0 };
    const later = { key: 'l', label: 'Later', startIndex: 1 };
    const el = await mount({ items: ['a', 'b'], groups: [start, later] });
    expect(groups(el)).to.deep.equal(['Start', 'Later']);
    el.groups = [start, { ...later, label: 'Then' }];
    await el.updateComplete;
    expect(groups(el)).to.deep.equal(['Start', 'Then']);
    const unreadable = { key: 'x', startIndex: 1, get label(): string { throw new Error('label'); } };
    el.groups = [start, unreadable];
    await el.updateComplete;
    expect(groups(el)[0]).to.equal('Start');
    expect(rows(el)).to.deep.equal(['a', 'b']);
  });
});
