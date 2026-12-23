import { expect, fixture, html, aTimeout, waitUntil } from '@open-wc/testing';
import '../../lr-timeline.js';
import type { LyraTimeline } from '../../lr-timeline.js';
import type { LyraTimelineItem } from '../../lr-timeline-item.js';
import { twoFrames } from '../../../../test/frames.js';
import { recordScaleMeasurement } from '../../../../test/scale-budgets.js';

type Probe = { timelineItems(): LyraTimelineItem[]; applyTimeScale(): void; timeRange(values: (number | null)[]): [number, number] | null; scrollOverflow: { replaceExtras(items: Iterable<Element>): void } };
it('does no per-item style reset for a 10000-item flow projection', () => {
  const el = document.createElement('lr-timeline') as LyraTimeline;
  const probe = el as unknown as Probe;
  const items = Array.from({ length: 10_000 }, () => document.createElement('div'));
  probe.timelineItems = () => items as unknown as LyraTimelineItem[];
  let resets = 0;
  items.forEach(item => { item.style.removeProperty = () => { resets++; return ''; }; });
  probe.applyTimeScale();
  expect(resets).to.equal(0);
  recordScaleMeasurement('lr-timeline', '10000 flow items reconciliation', { styleResets: resets });
});
it('does not re-observe every item on an unrelated update', async () => {
  const el = await fixture<LyraTimeline>(html`<lr-timeline><lr-timeline-item></lr-timeline-item></lr-timeline>`);
  await twoFrames();
  const probe = el as unknown as Probe;
  const original = probe.scrollOverflow.replaceExtras;
  let observations = 0;
  probe.scrollOverflow.replaceExtras = items => { observations += [...items].length; };
  try { el.accessibleLabel = 'Changed'; await el.updateComplete; expect(observations).to.equal(0); }
  finally { probe.scrollOverflow.replaceExtras = original; }
});
it('reduces large timestamp ranges without spreading argument lists', () => {
  const el = document.createElement('lr-timeline') as LyraTimeline;
  const probe = el as unknown as Probe;
  const min = Math.min, max = Math.max;
  let largest = 0;
  Math.min = (...values: number[]) => { largest = Math.max(largest, values.length); return min(...values); };
  Math.max = (...values: number[]) => { largest = max(largest, values.length); return max(...values); };
  try {
    expect(probe.timeRange(Array.from({ length: 10_000 }, (_, index) => index))).to.deep.equal([0, 9999]);
    expect(largest).to.be.at.most(2);
  } finally { Math.min = min; Math.max = max; }
});
it('measures only the invalidated time item after a stable extent pass', async () => {
  const el = await fixture<LyraTimeline>(html`<lr-timeline scale="time" orientation="horizontal"><lr-timeline-item></lr-timeline-item><lr-timeline-item></lr-timeline-item></lr-timeline>`);
  await twoFrames(); await el.updateComplete; await aTimeout(60);
  const items = [...el.children] as LyraTimelineItem[];
  const probe = el as unknown as { scheduleTimeExtentMeasurement(): void; invalidateTimeGeometry?(item?: Element): void };
  let reads = 0;
  let clientRectReads = 0;
  const offsetHeightDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')!;
  const originals = items.map(item => item.getClientRects);
  items.forEach(item => {
    const original = item.getClientRects;
    item.getClientRects = function () { clientRectReads++; return original.call(this); };
    Object.defineProperty(item, 'offsetHeight', {
      configurable: true,
      get() { reads++; return offsetHeightDescriptor.get!.call(this); },
    });
  });
  try {
    probe.invalidateTimeGeometry?.(items[0]);
    probe.scheduleTimeExtentMeasurement(); await twoFrames();
    expect(clientRectReads).to.equal(0);
    expect(reads).to.equal(1);
    recordScaleMeasurement('lr-timeline', '2 time items resize extent', { itemMeasurements: reads });
  } finally {
    items.forEach((item, index) => {
      item.getClientRects = originals[index]!;
      delete (item as unknown as Record<string, unknown>)['offsetHeight'];
    });
  }
});
it('recomputes horizontal content height when an item and the allocation grow', async () => {
  const el = await fixture<LyraTimeline>(html`<lr-timeline scale="time" orientation="horizontal"><lr-timeline-item style="height:40px"></lr-timeline-item><lr-timeline-item style="height:60px"></lr-timeline-item></lr-timeline>`);
  await twoFrames(); await aTimeout(60);
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
  const before = Number.parseFloat(base.style.getPropertyValue('--_lr-timeline-content-height'));
  (el.children[0] as HTMLElement).style.height = '180px';
  await twoFrames(); await aTimeout(60);
  const after = Number.parseFloat(base.style.getPropertyValue('--_lr-timeline-content-height'));
  expect(after).to.be.greaterThan(before);
  el.orientation = 'vertical'; await el.updateComplete; await twoFrames(); await aTimeout(60);
  expect(base.style.getPropertyValue('--_lr-timeline-content-height')).to.equal('');
  expect(Number.parseFloat(base.style.getPropertyValue('--_lr-timeline-trailing-extent'))).to.be.at.least(0);
});
it('updates resize targets for a same-count slot replacement without a host-property update', async () => {
  const el = await fixture<LyraTimeline>(html`<lr-timeline scale="time"><lr-timeline-item></lr-timeline-item></lr-timeline>`);
  await twoFrames(); await aTimeout(60);
  const replacement = document.createElement('lr-timeline-item');
  el.children[0]!.replaceWith(replacement);
  await twoFrames();
  const probe = el as unknown as { geometryObservedItems: Set<Element> };
  expect(probe.geometryObservedItems.has(replacement)).to.equal(true);
});
it('bounds geometry reads to one changed entry in a 10000-item time projection', async () => {
  const el = await fixture<LyraTimeline>(html`<lr-timeline scale="time" orientation="horizontal"></lr-timeline>`);
  await twoFrames(); await aTimeout(60);
  const items = Array.from({ length: 10_000 }, () => document.createElement('div'));
  const probe = el as unknown as Probe & { invalidateTimeGeometry(item?: Element): void; scheduleTimeExtentMeasurement(): void };
  const original = probe.timelineItems;
  probe.timelineItems = () => items as unknown as LyraTimelineItem[];
  const offsetHeightDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')!;
  try {
    probe.scheduleTimeExtentMeasurement(); await twoFrames(); await aTimeout(60);
    let reads = 0;
    let clientRectReads = 0;
    items.forEach(item => {
      const originalRead = item.getClientRects;
      item.getClientRects = function () { clientRectReads++; return originalRead.call(this); };
      Object.defineProperty(item, 'offsetHeight', {
        configurable: true,
        get() { reads++; return offsetHeightDescriptor.get!.call(this); },
      });
    });
    probe.invalidateTimeGeometry(items[0]);
    probe.scheduleTimeExtentMeasurement(); await twoFrames();
    expect(clientRectReads).to.equal(0);
    expect(reads).to.equal(1);
    recordScaleMeasurement('lr-timeline', '10000 time items one invalidation', { itemMeasurements: reads });
  } finally { probe.timelineItems = original; el.remove(); }
});

it('skips hidden cluster members during vertical time-extent measurement and resize observation', async () => {
  const el = await fixture<LyraTimeline>(html`<lr-timeline scale="time" collision="cluster" style="--lr-timeline-time-extent: 200px">
    ${Array.from({ length: 20 }, (_, index) => html`<lr-timeline-item .timestamp=${index < 18 ? 1000 : 10_000}>Event ${index}</lr-timeline-item>`)}
  </lr-timeline>`);
  await el.updateComplete;
  await twoFrames();
  await aTimeout(60);
  const items = [...el.children] as LyraTimelineItem[];
  const hidden = items.filter((item) => item.hasAttribute('data-lr-timeline-cluster-hidden'));
  expect(hidden.length).to.be.greaterThan(10);
  const probe = el as unknown as {
    geometryObservedItems: Set<Element>;
    invalidateTimeGeometry(item?: Element): void;
    scheduleTimeExtentMeasurement(): void;
  };
  for (const item of hidden) {
    expect(probe.geometryObservedItems.has(item), 'hidden cluster members should not be resize-observed').to.equal(false);
  }
  let hiddenRectReads = 0;
  const originals = hidden.map((item) => item.getBoundingClientRect);
  hidden.forEach((item) => {
    const original = item.getBoundingClientRect;
    item.getBoundingClientRect = function () { hiddenRectReads++; return original.call(this); };
  });
  try {
    probe.invalidateTimeGeometry();
    probe.scheduleTimeExtentMeasurement();
    await twoFrames();
    expect(hiddenRectReads).to.equal(0);
  } finally {
    hidden.forEach((item, index) => { item.getBoundingClientRect = originals[index]!; });
  }
});
it('updates horizontal overflow and tab reachability after width-only item growth and shrink', async () => {
  const el = await fixture<LyraTimeline>(html`<lr-timeline scale="time" orientation="horizontal" style="--lr-timeline-time-extent:320px;height:100px"><lr-timeline-item style="width:80px;height:40px"></lr-timeline-item></lr-timeline>`);
  await twoFrames(); await aTimeout(60);
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
  base.style.height = '100px';
  await twoFrames(); await aTimeout(60);
  const item = el.children[0] as HTMLElement;
  expect(base.hasAttribute('data-scroll-overflow')).to.equal(false);
  expect(base.tabIndex).to.equal(-1);
  item.style.width = '900px';
  await twoFrames(); await aTimeout(60);
  expect(base.scrollWidth).to.be.greaterThan(base.clientWidth);
  expect(base.hasAttribute('data-scroll-overflow')).to.equal(true);
  expect(base.tabIndex).to.equal(0);
  item.style.width = '80px';
  await twoFrames(); await aTimeout(60);
  expect(base.hasAttribute('data-scroll-overflow')).to.equal(false);
  expect(base.tabIndex).to.equal(-1);
});

it('tracks item growth after a horizontal timeline reconnects', async () => {
  const el = await fixture<LyraTimeline>(html`<lr-timeline orientation="horizontal" style="width:260px">
    <lr-timeline-item>Start</lr-timeline-item><lr-timeline-item>End</lr-timeline-item>
  </lr-timeline>`);
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
  base.style.scrollbarWidth = 'none';
  await twoFrames();
  const parent = el.parentElement!;
  el.remove();
  parent.append(el);
  await twoFrames();
  expect(base.hasAttribute('data-scroll-overflow')).to.equal(false);
  (el.lastElementChild as HTMLElement).style.flex = '0 0 500px';
  await waitUntil(() => base.hasAttribute('data-scroll-overflow'), 'resized item did not update overflow after the move');
});

it('remeasures a time item that grows after its timeline moves', async () => {
  const el = await fixture<LyraTimeline>(html`<lr-timeline scale="time" orientation="horizontal">
    <lr-timeline-item style="height:40px"></lr-timeline-item><lr-timeline-item style="height:60px"></lr-timeline-item>
  </lr-timeline>`);
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
  const height = () => Number.parseFloat(base.style.getPropertyValue('--_lr-timeline-content-height'));
  await waitUntil(() => height() >= 60);
  const parent = el.parentElement!;
  el.remove();
  parent.append(el);
  await twoFrames();
  (el.firstElementChild as HTMLElement).style.height = '180px';
  await waitUntil(() => height() >= 180, 'time extent did not include the resized item');
});

it('places a Date from another realm with its milliseconds and ignores a revoked proxy', async () => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  try {
    const ForeignDate = (frame.contentWindow as Window & typeof globalThis).Date;
    const el = await fixture<LyraTimeline>(html`<lr-timeline scale="time" style="--lr-timeline-time-extent: 400px"
      .rangeStart=${new ForeignDate(0)} .rangeEnd=${new ForeignDate(1000)}>
      <lr-timeline-item .timestamp=${new ForeignDate(500)}>Half</lr-timeline-item>
    </lr-timeline>`);
    const item = el.querySelector<LyraTimelineItem>('lr-timeline-item')!;
    expect(item.style.getPropertyValue('--_lr-timeline-item-offset')).to.equal('50%');
    await el.updateComplete;
    const pendingBefore = el.isUpdatePending;
    el.rangeStart = new ForeignDate(0);
    expect(el.isUpdatePending, 'an equal instant from another realm is no change').to.equal(pendingBefore);
    const { proxy, revoke } = Proxy.revocable({}, {});
    revoke();
    expect(() => { el.rangeEnd = proxy as unknown as Date; }).not.to.throw();
    await el.updateComplete;
    expect(item.style.getPropertyValue('--_lr-timeline-item-offset')).to.not.equal('');
  } finally {
    frame.remove();
  }
});
