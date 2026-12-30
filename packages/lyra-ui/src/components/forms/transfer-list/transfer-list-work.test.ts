import { expect, fixture, html } from '@open-wc/testing';
import type { LyraTransferList } from './transfer-list.class.js';
import '../../lr-transfer-list.js';

const people = (prefix: string) =>
  Array.from({ length: 400 }, (_, index) => ({ value: `${index}`, label: `${prefix} Élodie ${index}` }));

async function countFolds(run: () => Promise<unknown>): Promise<number> {
  const native = String.prototype.normalize;
  let folds = 0;
  String.prototype.normalize = function (form?: string) {
    folds++;
    return native.call(this, form);
  };
  try {
    await run();
  } finally {
    String.prototype.normalize = native;
  }
  return folds;
}

it('searches a pane again only when its items, its query or the value change', async () => {
  const el = await fixture<LyraTransferList>(html`<lr-transfer-list label="Team" searchable
    .items=${people('A')}></lr-transfer-list>`);
  const pane = el.shadowRoot!.querySelector<HTMLElement>('[part~="available-pane"]')!;
  const list = pane.querySelector<HTMLElement>('[part~="available-list"]')!;
  const labels = () => Array.from(list.querySelectorAll('[part="item"]'), (row) => row.textContent.trim().replace(/\s+/g, ' '));
  const search = pane.querySelector<HTMLInputElement>('[part="search-input"]')!;
  search.value = 'elodie';
  expect(await countFolds(async () => {
    search.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
  }), 'a new query').to.be.at.least(400);
  expect(labels()[0]).to.contain('A Élodie 0');

  expect(await countFolds(async () => {
    const viewport = pane.querySelector<HTMLElement>('[part="list-viewport"]')!;
    viewport.scrollTop = 1;
    viewport.dispatchEvent(new Event('scroll'));
    list.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    await el.updateComplete;
    list.querySelectorAll<HTMLElement>('[part="item"]')[2]!.click();
    await el.updateComplete;
  }), 'a scroll, an arrow key and a click').to.be.below(10);

  el.value = ['0'];
  await el.updateComplete;
  expect(labels()[0], 'a new value').to.contain('A Élodie 1');
  el.items = people('B');
  await el.updateComplete;
  expect(labels()[0], 'new items').to.contain('B Élodie 1');
});
