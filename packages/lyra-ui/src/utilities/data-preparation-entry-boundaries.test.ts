import { expect } from '@open-wc/testing';
import { prepareLyraCategoryData, prepareLyraHistogram, prepareLyraSeriesData, type LyraIndexedInput } from './data-preparation.js';

const rejection = (promise: Promise<unknown>): Promise<unknown> => promise.then(() => undefined, (error: unknown) => error);
const input = <T>(values: readonly T[]): LyraIndexedInput<T> => ({
  revision: 1, count: values.length, read: (start, count) => values.slice(start, start + count),
});

describe('data preparation entries', () => {
  it('rejects entries and inputs that are not records', async () => {
    for (const entry of [null, 'series', 7]) {
      const series = await rejection(prepareLyraSeriesData([entry] as never));
      expect((series as Error).message, String(entry)).to.equal('Invalid series entry');
      const category = await rejection(prepareLyraCategoryData(input([{ kind: 'a' }]), {
        seriesId: 's', seriesLabel: 'S', aggregation: 'count', categories: [entry] as never, categoryOf: () => 'a',
      } as never));
      expect((category as Error).message, String(entry)).to.equal('Invalid category entry');
    }
    const missing = await rejection(prepareLyraHistogram(null as never, { edges: [0, 1] }));
    expect((missing as Error).message).to.equal('Invalid source input');
  });

  it('stops between batches with the abort reason and reads nothing more', async () => {
    const controller = new AbortController();
    const reason = new Error('superseded');
    const originalNow = performance.now;
    let fakeClock = 0;
    performance.now = () => fakeClock;
    let reads = 0;
    const source: LyraIndexedInput<number> = { revision: 1, count: 1_000, read: (start, count) => {
      reads++;
      fakeClock += 15;
      // A task later than the read: the preparation is then waiting between two batches.
      if (reads === 2) queueMicrotask(() => controller.abort(reason));
      return Array.from({ length: count }, (_, index) => start + index);
    } };
    try {
      const result = rejection(prepareLyraHistogram(source, { edges: [0, 1_000], batchSize: 1, signal: controller.signal }));
      expect(await result === reason).to.equal(true);
      expect(reads).to.be.lessThan(1_000);
    } finally {
      performance.now = originalNow;
    }
  });
});
