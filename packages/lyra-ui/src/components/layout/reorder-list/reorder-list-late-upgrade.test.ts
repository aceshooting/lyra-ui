import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-reorder-list.js';
import type { LyraReorderItem } from './reorder-item.class.js';

describe('<lr-reorder-list> upgraded before its items', () => {
  it('waits for the items to upgrade, then resolves their boundaries', async () => {
    // Nodes parsed in an inert document upgrade in tree order when connected: the list connects
    // (and syncs) while its items are still un-upgraded elements.
    const parsed = document.implementation.createHTMLDocument('');
    parsed.body.innerHTML = `<lr-reorder-list label="Priorities">
      <lr-reorder-item value="a">Alpha</lr-reorder-item>
      <lr-reorder-item value="b">Beta</lr-reorder-item>
    </lr-reorder-list>`;
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    host.append(...parsed.body.childNodes);
    const items = [...host.querySelectorAll<LyraReorderItem>('lr-reorder-item')];
    await Promise.resolve();
    await Promise.all(items.map((item) => item.updateComplete));
    expect(items.map((item) => [item.atStart, item.atEnd])).to.deep.equal([[true, false], [false, true]]);
  });
});
