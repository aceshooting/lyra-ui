import { expect } from '@open-wc/testing';
import { formatSchedulerItemTime, type SchedulerItem } from './scheduler-model.js';

function timedItem(id: number, minuteOffset: number): SchedulerItem {
  const start = Date.UTC(2026, 5, 1, 0, 0) + minuteOffset * 60_000;
  const end = start + 30 * 60_000;
  return {
    key: `item-${id}`,
    source: { id: `item-${id}`, date: start, end, title: `Event ${id}` },
    title: `Event ${id}`,
    start,
    end,
    allDay: false,
    order: id,
  };
}

describe('scheduler time-format LRU cache', () => {
  it('retains hot formatted intervals across the 4,096-entry bound without flushing the cache', () => {
    const nativeFormatRange = Intl.DateTimeFormat.prototype.formatRange;
    let rangeCalls = 0;
    Intl.DateTimeFormat.prototype.formatRange = function (start: number | Date, end: number | Date): string {
      rangeCalls += 1;
      return `${Number(start)}-${Number(end)}`;
    };
    try {
      const hot = timedItem(10_000, 10_000);
      const hotText = formatSchedulerItemTime(hot, false, 'en-US', 'UTC', 30);
      for (let index = 1; index < 4_096; index += 1) {
        formatSchedulerItemTime(timedItem(10_000 + index, 10_000 + index), false, 'en-US', 'UTC', 30);
      }
      // Refresh `hot` at capacity, then push 16 more entries to trigger single-entry evictions.
      rangeCalls = 0;
      expect(formatSchedulerItemTime(hot, false, 'en-US', 'UTC', 30)).to.equal(hotText);
      expect(rangeCalls).to.equal(0);
      for (let index = 0; index < 16; index += 1) {
        formatSchedulerItemTime(timedItem(20_000 + index, 20_000 + index), false, 'en-US', 'UTC', 30);
      }
      rangeCalls = 0;
      expect(formatSchedulerItemTime(hot, false, 'en-US', 'UTC', 30)).to.equal(hotText);
      expect(formatSchedulerItemTime(timedItem(20_015, 20_015), false, 'en-US', 'UTC', 30)).to.be.a('string');
      expect(rangeCalls, 'hot and recent entries must stay cached after single-entry LRU eviction').to.equal(0);
    } finally {
      Intl.DateTimeFormat.prototype.formatRange = nativeFormatRange;
    }
  });
});
