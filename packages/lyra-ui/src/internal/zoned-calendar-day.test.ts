import { expect } from '@open-wc/testing';
import { offsetReader } from './zoned-calendar-day.js';

const HALF_DAY = 43_200_000;

describe('zoned-calendar-day offset cache', () => {
  it('evicts one entry at a time via LRU past 32,768 half-days instead of flushing the cache', () => {
    const nativeFormatToParts = Intl.DateTimeFormat.prototype.formatToParts;
    let partsCalls = 0;
    Intl.DateTimeFormat.prototype.formatToParts = function () {
      partsCalls += 1;
      return [{ type: 'timeZoneName', value: 'UTC' }];
    };
    try {
      const read = offsetReader('UTC');
      const hotTimestamp = 0;
      expect(read(hotTimestamp)).to.equal(0);
      // Fill up to exact capacity (boundaries 0..32,767 = 32,768 entries).
      for (let index = 1; index <= 32_766; index += 1) {
        read(index * HALF_DAY);
      }
      // Refresh the hot timestamp at capacity so LRU promotes boundaries 0 and 1.
      partsCalls = 0;
      expect(read(hotTimestamp)).to.equal(0);
      expect(partsCalls).to.equal(0);
      // Push past the 32,768-entry bound.
      read(32_770 * HALF_DAY);
      read(32_772 * HALF_DAY);

      partsCalls = 0;
      expect(read(hotTimestamp)).to.equal(0);
      expect(read(32_770 * HALF_DAY)).to.equal(0);
      expect(partsCalls, 'promoted and recent half-day offsets stay cached after overflow').to.equal(0);
    } finally {
      Intl.DateTimeFormat.prototype.formatToParts = nativeFormatToParts;
    }
  });
});
