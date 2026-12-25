import { expect } from '@open-wc/testing';
import { projectPromptQueueItems, toPromptQueueItem } from './prompt-queue-projection.js';

it('keeps one row per id when an exported row comes back twice', () => {
  const [item] = projectPromptQueueItems([{ id: 'a', value: 'First' }]);
  const exported = toPromptQueueItem(item!);
  const edited = toPromptQueueItem(item!, 'Changed');
  const rows = projectPromptQueueItems([exported, exported, edited, { id: 'a', value: 'Other' }, { id: 'b', value: 'Second' }]);
  expect(rows.map(({ id, value }) => [id, value])).to.deep.equal([['a', 'First'], ['b', 'Second']]);
  expect(rows[0]).to.equal(item);
});
