import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-thread-list.js';
import type { LyraThreadList } from './thread-list.class.js';

const threads = [{ id: 'release:one', title: 'Release notes', timestamp: 0 }];

const stacked = (list: LyraThreadList): boolean =>
  list.shadowRoot!.querySelector('lr-virtual-list')!.hasAttribute('data-stacked-actions');

describe('lr-thread-list row action stacking', () => {
  it('counts the rename control toward stacking only while rename is offered', async () => {
    const list = await fixture<LyraThreadList>(html`
      <lr-thread-list grouping="none" .threads=${threads} .rowActions=${['pin', 'archive']}></lr-thread-list>
    `);
    await waitUntil(() => list.itemElement('release:one') !== null, 'the row rendered');
    expect(stacked(list), 'rename plus two row actions stack').to.equal(true);

    list.withoutRename = true;
    await list.updateComplete;
    expect(list.hasAttribute('without-rename')).to.equal(true);
    expect(stacked(list), 'two row actions alone stay inline').to.equal(false);
    const row = list.itemElement('release:one')!;
    expect(row.querySelectorAll('[part="row-action"]')).to.have.lengthOf(2);

    list.rowActions = ['pin', 'archive', 'delete'];
    await list.updateComplete;
    expect(stacked(list), 'three row actions stack without rename').to.equal(true);
  });
});
