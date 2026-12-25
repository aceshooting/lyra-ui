import { expect } from '@open-wc/testing';
import { MAX_WALL_MS, type GanttModel } from './gantt-model.js';
import { ganttTimeline, rangeText, visibleSpan, wallText } from './gantt-timeline.js';

const DAY = 86_400_000;
const empty: GanttModel = { nodes: new Map(), roots: [], reRooted: 0 };
const utc = (): number => 0;

it('keeps a drawable span when the model starts and ends at the last representable instant', () => {
  const span = ganttTimeline({ ...empty, min: MAX_WALL_MS, max: MAX_WALL_MS }, 'day', 1, '', '', undefined, utc);
  expect(span.end).to.equal(MAX_WALL_MS);
  expect(span.origin).to.be.lessThan(span.end);
  expect(span.units).to.be.at.least(1);
});

it('shows one unit when the explicit start lies after every task', () => {
  const max = Date.UTC(2026, 0, 5);
  const span = ganttTimeline({ ...empty, min: max - DAY, max }, 'day', 1, '9999-12-31', '', undefined, utc);
  expect(span.origin).to.equal(Date.UTC(9999, 11, 31));
  expect(span.end).to.equal(span.origin + DAY);
});

it('drops explicit bounds that describe an empty range', () => {
  const now = Date.UTC(2026, 5, 10);
  const span = ganttTimeline(empty, 'day', 1, '2026-01-10', '2026-01-05', now, utc);
  expect(span.origin).to.equal(now - DAY);
  expect(span.end).to.be.greaterThan(now);
});

it('reports the whole remaining span while the chart has no width', () => {
  const span = ganttTimeline(empty, 'day', 1, '2026-01-01', '2026-01-11', undefined, utc);
  expect(visibleSpan(span, 0, 20, 10)).to.deep.equal({ from: span.origin + 2 * DAY, to: span.end });
});

it('shows the start date alone when the engine cannot format a range', () => {
  const formatRange = Object.getOwnPropertyDescriptor(Intl.DateTimeFormat.prototype, 'formatRange')!;
  const start = Date.UTC(2031, 2, 4);
  Object.defineProperty(Intl.DateTimeFormat.prototype, 'formatRange', {
    configurable: true, value: () => { throw new RangeError('unsupported'); },
  });
  try {
    expect(rangeText('en-US', start, start + 5 * DAY, true)).to.equal(wallText('en-US', start, true));
  } finally {
    Object.defineProperty(Intl.DateTimeFormat.prototype, 'formatRange', formatRange);
  }
  expect(wallText('en-US', start, true)).to.equal('Mar 4, 2031');
});
