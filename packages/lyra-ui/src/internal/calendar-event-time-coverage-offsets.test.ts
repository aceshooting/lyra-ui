import { expect } from '@open-wc/testing';
import { MINUTE_MS, parseEventTime, zoneOffsetReader } from './calendar-event-time.js';

const utc = zoneOffsetReader('UTC');
const wall = Date.UTC(2026, 6, 14, 10, 0);

function instant(text: string): number | undefined {
  const parsed = parseEventTime(text, utc);
  return parsed?.kind === 'instant' ? parsed.instant : undefined;
}

describe('parseEventTime() numeric offsets and end-of-day times', () => {
  it('reads an hour-only offset and both offset signs', () => {
    expect(instant('2026-07-14T10:00+05')).to.equal(wall - 5 * 60 * MINUTE_MS);
    expect(instant('2026-07-14T10:00-03:30')).to.equal(wall + 210 * MINUTE_MS);
    expect(instant('2026-07-14T10:00+0545')).to.equal(wall - 345 * MINUTE_MS);
  });

  it('rejects offsets outside the clock face', () => {
    expect(parseEventTime('2026-07-14T10:00+24:00', utc)).to.equal(undefined);
    expect(parseEventTime('2026-07-14T10:00-05:60', utc)).to.equal(undefined);
  });

  it('accepts midnight written as 24:00 only with no minutes, seconds or fraction', () => {
    expect(instant('2026-07-14T24:00Z')).to.equal(Date.UTC(2026, 6, 15));
    for (const text of ['2026-07-14T24:30Z', '2026-07-14T24:00:01Z', '2026-07-14T24:00:00.5Z', '2026-07-14T25:00Z']) {
      expect(parseEventTime(text, utc), text).to.equal(undefined);
    }
  });
});
