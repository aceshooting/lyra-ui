import { expect } from '@open-wc/testing';
import { DAY_MS } from './calendar-event-time.js';
import { normalizeTimeSpan, readOwnString, readOwnValue, recordKeyBase } from './time-records.js';

const utc = () => 0;

describe('time-records', () => {
  it('clamps reversed timed spans to zero length and reversed day spans to one day', () => {
    const start = Date.UTC(2026, 2, 5, 12, 0);
    const earlier = Date.UTC(2026, 2, 5, 10, 0);
    const reversedTimed = normalizeTimeSpan(start, earlier, utc);
    expect(reversedTimed).to.deep.equal({ allDay: false, start, end: start });

    const equalTimed = normalizeTimeSpan(start, start, utc);
    expect(equalTimed).to.deep.equal({ allDay: false, start, end: start });

    const forwardTimed = normalizeTimeSpan(earlier, start, utc);
    expect(forwardTimed).to.deep.equal({ allDay: false, start: earlier, end: start });

    const reversedDay = normalizeTimeSpan('2026-03-05', '2026-03-02', utc);
    expect(reversedDay).to.deep.equal({ allDay: true, start: Math.floor(Date.UTC(2026, 2, 5) / DAY_MS), end: Math.floor(Date.UTC(2026, 2, 6) / DAY_MS) });
  });

  it('clamps a timed span with an earlier ISO-day end to zero length', () => {
    const start = Date.UTC(2026, 2, 5, 14, 0);
    const span = normalizeTimeSpan(start, '2026-03-05', utc);
    expect(span).to.deep.equal({ allDay: false, start, end: start });
  });

  it('handles unparseable and non-finite inputs safely', () => {
    expect(normalizeTimeSpan(Number.NaN, undefined, utc)).to.equal(undefined);
    expect(normalizeTimeSpan(Number.POSITIVE_INFINITY, undefined, utc)).to.equal(undefined);
    expect(normalizeTimeSpan('not-a-date', '2026-03-06', utc)).to.equal(undefined);
    const start = Date.UTC(2026, 2, 5, 12, 0);
    expect(normalizeTimeSpan(start, Number.NaN, utc)).to.deep.equal({ allDay: false, start, end: start });
    const badOffset = () => Number.NaN;
    const resilient = normalizeTimeSpan(start, undefined, badOffset, true);
    expect(resilient === undefined || (Number.isFinite(resilient.start) && resilient.end === resilient.start + 1)).to.equal(true);
  });

  it('reads only own data properties and builds stable key bases', () => {
    const proto = { inherited: 'no' };
    const record = Object.create(proto) as Record<string, unknown>;
    record['own'] = 'yes';
    Object.defineProperty(record, 'getter', { get() { throw new Error('boom'); }, enumerable: true });
    expect(readOwnString(record, 'own')).to.equal('yes');
    expect(readOwnString(record, 'inherited')).to.equal(undefined);
    expect(readOwnValue(record, 'getter')).to.equal(undefined);
    expect(recordKeyBase('abc', 3)).to.equal('id:abc');
    expect(recordKeyBase(42, 3)).to.equal('id:42');
    expect(recordKeyBase('', 3)).to.equal('#3');
    expect(recordKeyBase(Number.NaN, 3)).to.equal('#3');
  });
});
