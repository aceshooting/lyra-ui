import { expect } from '@open-wc/testing';
import { MAX_WALL_MS, type GanttEdge, type GanttModel, type GanttNode } from './gantt-model.js';
import { formatGanttDependencyText } from './gantt-render.js';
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

it('retains hot dependency-list separator entries via single-entry LRU eviction past 64 locales', () => {
  const start = Date.UTC(2026, 0, 1);
  const makeNode = (id: string, order: number): GanttNode => ({
    id,
    rebindKey: `id:${id}`,
    source: { id, title: id },
    title: id,
    order,
    depth: 0,
    children: [],
    start,
    end: start + DAY,
    allDay: true,
    progress: 0,
    milestone: false,
    collapsed: false,
    critical: false,
  });
  const a = makeNode('a', 0);
  const b = makeNode('b', 1);
  const c = makeNode('c', 2);
  const edges: GanttEdge[] = [
    { source: { from: 'a', to: 'b', type: 'finish-to-start' }, from: 'a', to: 'b', type: 'finish-to-start' },
    { source: { from: 'a', to: 'c', type: 'finish-to-start' }, from: 'a', to: 'c', type: 'finish-to-start' },
  ];
  const model: GanttModel = { nodes: new Map([['a', a], ['b', b], ['c', c]]), roots: ['a'], reRooted: 0 };
  const byTask = new Map<string, GanttEdge[]>([['a', edges]]);
  const placementOf = (node: GanttNode) => ({
    start: node.start!,
    end: node.end!,
    progress: node.progress,
    resourceId: node.resourceId,
  });
  const localize = (key: string, values?: Record<string, string | number>) =>
    values ? `${key}:${Object.values(values).join(',')}` : key;

  const descriptor = Object.getOwnPropertyDescriptor(Intl, 'ListFormat')!;
  let formatToPartsCalls = 0;
  const proxy = new Proxy(Intl.ListFormat, {
    construct(target, args, newTarget) {
      const instance = Reflect.construct(target, args, newTarget) as Intl.ListFormat;
      const bound = instance.formatToParts.bind(instance);
      Object.defineProperty(instance, 'formatToParts', {
        configurable: true,
        value: (list: Iterable<string>) => {
          formatToPartsCalls += 1;
          return bound(list);
        },
      });
      return instance;
    },
  });
  Object.defineProperty(Intl, 'ListFormat', { ...descriptor, value: proxy });
  try {
    const hotLocale = 'en-US-x-hot-dep';
    const coldLocale = 'en-US-x-cold-dep-0';
    expect(formatGanttDependencyText(hotLocale, localize, model, byTask, 'a', false, placementOf)).to.include('; ');
    formatGanttDependencyText(coldLocale, localize, model, byTask, 'a', false, placementOf);
    for (let i = 1; i < 70; i += 1) {
      formatGanttDependencyText(`en-US-x-cold-dep-${i}`, localize, model, byTask, 'a', false, placementOf);
      if (i % 16 === 0) formatGanttDependencyText(hotLocale, localize, model, byTask, 'a', false, placementOf);
    }
    const beforeHot = formatToPartsCalls;
    formatGanttDependencyText(hotLocale, localize, model, byTask, 'a', false, placementOf);
    expect(formatToPartsCalls, 'hot dependency separator stayed cached').to.equal(beforeHot);
    formatGanttDependencyText(coldLocale, localize, model, byTask, 'a', false, placementOf);
    expect(formatToPartsCalls, 'oldest cold dependency separator was evicted').to.be.greaterThan(beforeHot);
  } finally {
    Object.defineProperty(Intl, 'ListFormat', descriptor);
  }
});

it('drops only the oldest formatted dates and ranges when its memory is full', () => {
  const locale = 'en-US-x-evict';
  const start = Date.UTC(2020, 0, 1);
  const { prototype } = Intl.DateTimeFormat;
  const format = Object.getOwnPropertyDescriptor(prototype, 'format')!;
  const range = Object.getOwnPropertyDescriptor(prototype, 'formatRange')!;
  let calls = 0;
  Object.defineProperty(prototype, 'format', { ...format, get() { calls++; return format.get!.call(this) as unknown; } });
  Object.defineProperty(prototype, 'formatRange', { ...range, value(this: Intl.DateTimeFormat, from: Date, to: Date) {
    calls++;
    return (range.value as Intl.DateTimeFormat['formatRange']).call(this, from, to);
  } });
  try {
    for (const read of [
      (day: number) => wallText(locale, start + day * DAY, true),
      (day: number) => rangeText(locale, start + day * DAY, start + (day + 3) * DAY, true),
    ]) {
      for (let day = 0; day <= 4_096; day++) read(day);
      calls = 0;
      read(4_095);
      expect(calls, 'a recent value is remembered').to.equal(0);
      read(0);
      expect(calls, 'the oldest value is not').to.equal(1);
    }
  } finally {
    Object.defineProperty(prototype, 'format', format);
    Object.defineProperty(prototype, 'formatRange', range);
  }
});
