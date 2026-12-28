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

it('defers off-screen relative-time nodes and skips vertical scroll-overflow layout on large flow timelines', async () => {
  const baseTs = Date.UTC(2025, 0, 1);
  const el = await fixture<LyraTimeline>(html`<lr-timeline>
    ${Array.from({ length: 240 }, (_, index) => html`<lr-timeline-item .timestamp=${new Date(baseTs + index * 60_000)}>Event ${index}</lr-timeline-item>`)}
  </lr-timeline>`);
  await el.updateComplete;
  await twoFrames();
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
  const items = [...el.children] as LyraTimelineItem[];
  expect(base.hasAttribute('data-large')).to.equal(true);
  expect(base.hasAttribute('data-scroll-overflow')).to.equal(false);
  expect(base.style.getPropertyValue('--_lr-timeline-trailing-extent')).to.equal('');
  expect(items[0]!.shadowRoot!.querySelector('lr-relative-time') !== null).to.equal(true);
  expect(items[200]!.shadowRoot!.querySelector('lr-relative-time') === null).to.equal(true);

  // Revealing an off-screen item via contentvisibilityautostatechange mounts its timestamp immediately.
  const reveal = new Event('contentvisibilityautostatechange');
  Object.defineProperty(reveal, 'skipped', { value: false });
  items[200]!.dispatchEvent(reveal);
  await items[200]!.updateComplete;
  expect(items[200]!.shadowRoot!.querySelector('lr-relative-time')).to.not.equal(null);

  // Removing a deferred item while staying above the large threshold clears its deferred flag cleanly.
  const removed = items[220]!;
  removed.remove();
  await el.updateComplete;
  expect(removed.shadowRoot!.querySelector('lr-relative-time')).to.not.equal(null);

  // Switching to horizontal restores eager timestamps and clears deferred state.
  el.orientation = 'horizontal';
  await el.updateComplete;
  await items[210]!.updateComplete;
  expect(items[210]!.shadowRoot!.querySelector('lr-relative-time')).to.not.equal(null);
});

it('deduplicates cluster marker geometry reads and vertical overhang reads on large timelines', async () => {
  const el = await fixture<LyraTimeline>(html`<lr-timeline scale="time" collision="cluster" style="--lr-timeline-time-extent: 800px">
    ${Array.from({ length: 260 }, (_, index) => html`<lr-timeline-item .timestamp=${Math.floor(index / 6) * 1000}>Event ${index}</lr-timeline-item>`)}
  </lr-timeline>`);
  await el.updateComplete;
  await twoFrames();
  const items = [...el.children] as LyraTimelineItem[];
  const hidden = items.filter((item) => item.hasAttribute('data-lr-timeline-cluster-hidden'));
  expect(hidden.length).to.be.greaterThan(150);
  // Hidden cluster members skip rendering inner shadow DOM until unhidden.
  expect(hidden[0]!.shadowRoot!.querySelector('[part~="base"]') === null).to.equal(true);

  // Deduplicated clusterCollisionThreshold() measures only one marker per digit-length bucket plus author-styled items.
  const probe = el as unknown as {
    managedClusterRepresentatives: Set<LyraTimelineItem>;
    clusterCollisionThreshold(): number;
    invalidateTimeGeometry(item?: Element): void;
    scheduleTimeExtentMeasurement(): void;
  };
  const reps = [...probe.managedClusterRepresentatives];
  expect(reps.length).to.be.greaterThan(10);
  reps[0]!.style.setProperty('--lr-timeline-cluster-size', '44px');
  let markerRectReads = 0;
  const markers = reps.map((rep) => rep.shadowRoot?.querySelector<HTMLElement>('[part="cluster"]')).filter((m): m is HTMLElement => Boolean(m));
  const originals = markers.map((marker) => marker.getBoundingClientRect);
  markers.forEach((marker) => {
    const orig = marker.getBoundingClientRect;
    marker.getBoundingClientRect = function () { markerRectReads++; return orig.call(this); };
  });
  try {
    const threshold = probe.clusterCollisionThreshold();
    expect(threshold).to.be.greaterThan(0);
    expect(markerRectReads, 'unstyled cluster representatives share per-length measurements').to.be.at.most(4);
  } finally {
    markers.forEach((marker, index) => { marker.getBoundingClientRect = originals[index]!; });
  }

  // Unclustering restores hidden items' shadow DOM; the vertical overhang reads every item once and then its cache.
  el.collision = 'overlap';
  await el.updateComplete;
  await twoFrames();
  await hidden[0]!.updateComplete;
  expect(hidden[0]!.shadowRoot!.querySelector('[part~="base"]')).to.not.equal(null);

  let itemRectReads = 0;
  const itemOriginals = items.map((item) => item.getBoundingClientRect);
  items.forEach((item) => {
    const orig = item.getBoundingClientRect;
    item.getBoundingClientRect = function () { itemRectReads++; return orig.call(this); };
  });
  try {
    probe.invalidateTimeGeometry();
    probe.scheduleTimeExtentMeasurement();
    await twoFrames();
    expect(itemRectReads, 'vertical time overhang reads each item once').to.be.at.most(items.length);
    itemRectReads = 0;
    probe.scheduleTimeExtentMeasurement();
    await twoFrames();
    expect(itemRectReads, 'unchanged items are not read again').to.equal(0);
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    expect(Number.parseFloat(base.style.getPropertyValue('--_lr-timeline-trailing-extent'))).to.be.at.least(0);
  } finally {
    items.forEach((item, index) => { item.getBoundingClientRect = itemOriginals[index]!; });
  }

  // A large horizontal stack updates the content height.
  el.orientation = 'horizontal';
  el.collision = 'stack';
  await el.updateComplete;
  await twoFrames();
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
  expect(Number.parseFloat(base.style.getPropertyValue('--_lr-timeline-content-height'))).to.be.greaterThan(0);
});

it('clears stale scroll-overflow attributes when switching from horizontal to vertical on a large timeline', async () => {
  const el = await fixture<LyraTimeline>(html`<lr-timeline orientation="horizontal" style="display: block; max-inline-size: 90px">
    ${Array.from({ length: 40 }, (_, index) => html`<lr-timeline-item style="flex: 0 0 120px">Item ${index}</lr-timeline-item>`)}
  </lr-timeline>`);
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
  await twoFrames();
  expect(base.hasAttribute('data-scroll-overflow')).to.equal(true);
  expect(base.getAttribute('tabindex')).to.equal('0');

  el.orientation = 'vertical';
  await el.updateComplete;
  await twoFrames();
  expect(base.hasAttribute('data-scroll-overflow')).to.equal(false);
  expect(base.hasAttribute('data-scroll-start')).to.equal(false);
  expect(base.hasAttribute('data-scroll-end')).to.equal(false);
  expect(base.getAttribute('tabindex')).to.equal('-1');
});

for (const collision of ['overlap', 'stack'] as const) {
  it(`fits the one tall item of a long horizontal timeline with collision="${collision}"`, async () => {
    const el = await fixture<LyraTimeline>(html`<lr-timeline scale="time" orientation="horizontal" collision=${collision}>
      ${Array.from({ length: 129 }, (_, index) => html`<lr-timeline-item .timestamp=${index * 1000} style="height: ${index === 96 ? 300 : 40}px"></lr-timeline-item>`)}
    </lr-timeline>`);
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    const tall = el.children[96] as HTMLElement;
    const fits = () => Math.abs(base.clientHeight - tall.offsetTop - tall.offsetHeight) < 40;
    await waitUntil(() => tall.offsetHeight === 300 && fits(), 'the tall item is clipped');
    tall.style.height = '500px';
    await waitUntil(() => tall.offsetHeight === 500 && fits(), 'the timeline did not grow with its item');
  });
}
