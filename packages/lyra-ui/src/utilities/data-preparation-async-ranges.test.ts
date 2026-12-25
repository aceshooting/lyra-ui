import { expect } from '@open-wc/testing';
import { prepareLyraHistogram } from './data-preparation.js';

async function failure(operation: Promise<unknown>): Promise<string> {
  try { await operation; } catch (error) { return String(error); }
  return 'resolved';
}

describe('asynchronous source ranges', () => {
  it('accepts a complete range and rejects a short or shapeless one', async () => {
    const values = [1, 2, 3, 4];
    const complete = await prepareLyraHistogram({
      revision: 1, count: 4, read: (start: number, count: number) => Promise.resolve(values.slice(start, start + count)),
    }, { binCount: 2 });
    expect([...complete.binCounts]).to.deep.equal([2, 2]);
    for (const reply of [[1, 2], undefined, 'four']) {
      const message = await failure(prepareLyraHistogram({
        revision: 1, count: 4, read: () => Promise.resolve(reply as unknown as number[]),
      }, { binCount: 2 }));
      expect(message).to.equal('TypeError: Invalid source range response');
    }
  });
});
