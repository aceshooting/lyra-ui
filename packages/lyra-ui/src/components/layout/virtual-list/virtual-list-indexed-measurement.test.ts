import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-virtual-list.js';
import type { LyraVirtualList } from './virtual-list.class.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';

expectDevWarning('virtual-list-scroll-scaling');

interface MeasurementSeam {
  rowResizeObserver?: ResizeObserver;
  identityAt(index: number): string;
  pendingRowMeasurements: Map<string, { index: number; height: number }>;
  measuredIndices: Map<string, number>;
  measuredHeights: Map<string, number>;
  applyPendingRowMeasurements(): void;
}

async function measuredSourceFixture(readyHeight = 60) {
  let ready = false;
  const source = { count: 2, itemAt: (index: number) => index,
    keyAt: (index: number) => ready ? `row-${index}` : index };
  const el = await fixture<LyraVirtualList>(html`<lr-virtual-list row-height="auto"
    style="--lr-virtual-list-height:120px" .source=${source}
    .renderItem=${() => html`<div style=${`height:${ready ? readyHeight : 24}px`}></div>`}></lr-virtual-list>`);
  const seam = el as unknown as MeasurementSeam;
  // Deliver the actual observation-fold seam deterministically, before or after key replacement.
  // Native observer timing is tested separately; no global observer or clock is replaced here.
  const observer = seam.rowResizeObserver;
  observer?.disconnect();
  seam.rowResizeObserver = undefined;
  seam.pendingRowMeasurements.clear();
  const loadingKey = seam.identityAt(0);
  const measure = (key: string, height: number) => {
    seam.pendingRowMeasurements.set(key, { index: 0, height });
    seam.applyPendingRowMeasurements();
  };
  measure(loadingKey, 24);
  await el.updateComplete;
  expect(el.offsetForIndex(1)).to.equal(24);
  return { el, seam, loadingKey, measure,
    async resolve() { ready = true; el.requestUpdate('renderItem'); await el.updateComplete; return seam.identityAt(0); },
    restore() { seam.rowResizeObserver = observer; },
  };
}

for (const readyHeight of [24, 60]) it(`replaces an indexed placeholder measurement with a ${readyHeight}px semantic row`, async () => {
  const test = await measuredSourceFixture(readyHeight);
  try {
    const readyKey = await test.resolve();
    expect(readyKey).not.to.equal(test.loadingKey);
    test.measure(readyKey, readyHeight);
    await test.el.updateComplete;
    const keys = [...test.seam.measuredIndices].filter(([, index]) => index === 0).map(([key]) => key);
    expect(keys).to.deep.equal([readyKey]);
    expect(test.seam.measuredHeights.has(test.loadingKey)).to.equal(false);
    expect(test.el.offsetForIndex(1)).to.equal(readyHeight);
    expect(test.el.offsetForIndex(2)).to.be.greaterThan(test.el.offsetForIndex(1));
  } finally { test.restore(); }
});

it('ignores a queued indexed placeholder observation after the ready identity replaces it', async () => {
  const test = await measuredSourceFixture();
  try {
    const readyKey = await test.resolve();
    test.measure(readyKey, 60);
    await test.el.updateComplete;
    test.measure(test.loadingKey, 8);
    await test.el.updateComplete;
    expect(test.seam.measuredHeights.has(test.loadingKey)).to.equal(false);
    expect(test.seam.measuredHeights.get(readyKey)).to.equal(60);
    expect(test.el.offsetForIndex(1)).to.equal(60);
  } finally { test.restore(); }
});

it('preserves untouched measurements and remaps shifted rows across keyed indexed-source updates with indexOfKey', async () => {
  const makeSource = (keys: readonly string[]) => {
    const indexMap = new Map(keys.map((key, index) => [key, index]));
    return {
      count: keys.length,
      itemAt: (index: number) => keys[index]!,
      keyAt: (index: number) => keys[index]!,
      indexOfKey: (key: string | number) => (typeof key === 'string' ? (indexMap.get(key) ?? -1) : -1),
    };
  };
  const initialKeys = ['a', 'b', 'c', 'd', 'e'];
  const el = await fixture<LyraVirtualList<string>>(html`<lr-virtual-list
    row-height="auto"
    style="--lr-virtual-list-height:200px"
    .source=${makeSource(initialKeys)}
    .renderItem=${(item: string) => html`<div style="height:36px">${item}</div>`}
  ></lr-virtual-list>`);
  const seam = el as unknown as MeasurementSeam & { observedRows: Map<string, HTMLElement> };
  const observer = seam.rowResizeObserver;
  observer?.disconnect();
  seam.rowResizeObserver = undefined;
  seam.pendingRowMeasurements.clear();
  try {
    const keyA = seam.identityAt(0);
    const keyB = seam.identityAt(1);
    const keyC = seam.identityAt(2);
    const keyD = seam.identityAt(3);
    seam.pendingRowMeasurements.set(keyA, { index: 0, height: 30 });
    seam.pendingRowMeasurements.set(keyB, { index: 1, height: 42 });
    seam.pendingRowMeasurements.set(keyC, { index: 2, height: 55 });
    seam.pendingRowMeasurements.set(keyD, { index: 3, height: 64 });
    seam.applyPendingRowMeasurements();
    await el.updateComplete;
    expect(el.offsetForIndex(1)).to.equal(30);
    expect(el.offsetForIndex(4)).to.equal(30 + 42 + 55 + 64);

    // Insert two rows after 'a' and drop 'b': 'a' stays at 0, 'c' shifts 2->3, 'd' shifts 3->4.
    el.source = makeSource(['a', 'x1', 'x2', 'c', 'd', 'e']);
    await el.updateComplete;
    const remappedC = seam.identityAt(3);
    const remappedD = seam.identityAt(4);
    expect(seam.measuredHeights.get(keyA)).to.equal(30);
    expect(seam.measuredHeights.has(keyB)).to.equal(false);
    expect(seam.measuredHeights.get(remappedC)).to.equal(55);
    expect(seam.measuredHeights.get(remappedD)).to.equal(64);
    expect(seam.measuredIndices.get(keyA)).to.equal(0);
    expect(seam.measuredIndices.get(remappedC)).to.equal(3);
    expect(seam.measuredIndices.get(remappedD)).to.equal(4);
    expect(el.offsetForIndex(1)).to.equal(30);
    // Row 4 ('d') sits after a(30) + x1(est) + x2(est) + c(55).
    expect(el.offsetForIndex(4) - el.offsetForIndex(3)).to.equal(55);
    expect(el.offsetForIndex(5) - el.offsetForIndex(4)).to.equal(64);
  } finally {
    seam.rowResizeObserver = observer;
  }
});

it('hydrates shifted row measurements lazily when a keyed indexed source omits indexOfKey', async () => {
  const makeSource = (keys: readonly string[]) => ({
    count: keys.length,
    itemAt: (index: number) => keys[index]!,
    keyAt: (index: number) => keys[index]!,
  });
  const el = await fixture<LyraVirtualList<string>>(html`<lr-virtual-list
    row-height="auto"
    style="--lr-virtual-list-height:200px"
    .source=${makeSource(['k0', 'k1', 'k2', 'k3'])}
    .renderItem=${(item: string) => html`<div style="height:36px">${item}</div>`}
  ></lr-virtual-list>`);
  const seam = el as unknown as MeasurementSeam;
  const observer = seam.rowResizeObserver;
  observer?.disconnect();
  seam.rowResizeObserver = undefined;
  seam.pendingRowMeasurements.clear();
  try {
    const k0 = seam.identityAt(0);
    const k2 = seam.identityAt(2);
    seam.pendingRowMeasurements.set(k0, { index: 0, height: 32 });
    seam.pendingRowMeasurements.set(k2, { index: 2, height: 70 });
    seam.applyPendingRowMeasurements();
    await el.updateComplete;

    // Shift k2 from index 2 to index 3 without providing indexOfKey.
    el.source = makeSource(['k0', 'inserted', 'k1', 'k2', 'k3']);
    await el.updateComplete;
    const remappedK2 = seam.identityAt(3);
    expect(seam.measuredHeights.get(k0)).to.equal(32);
    expect(seam.measuredIndices.get(k0)).to.equal(0);
    expect(seam.measuredHeights.get(remappedK2)).to.equal(70);
    expect(seam.measuredIndices.get(remappedK2)).to.equal(3);
    expect(el.offsetForIndex(4) - el.offsetForIndex(3)).to.equal(70);
  } finally {
    seam.rowResizeObserver = observer;
  }
});

it('answers with the final offsets right after rows came in front, without indexOfKey', async () => {
  const makeSource = (keys: readonly string[]) => ({ count: keys.length, itemAt: (index: number) => keys[index]!, keyAt: (index: number) => keys[index]! });
  const keys = Array.from({ length: 40 }, (_, index) => `k${index}`);
  const el = await fixture<LyraVirtualList<string>>(html`<lr-virtual-list style="--lr-virtual-list-height:200px" .source=${makeSource(keys)}
    .renderItem=${(item: string) => html`<div style="height:80px">${item}</div>`}></lr-virtual-list>`);
  await waitUntil(() => el.offsetForIndex(3) === 240);
  // More rows than the list draws, so that none of the measured ones is drawn right after the change.
  el.source = makeSource([...Array.from({ length: 20 }, (_, index) => `n${index}`), ...keys]);
  expect(el.offsetForIndex(22) - el.offsetForIndex(21), 'before the render').to.equal(80);
  await el.updateComplete;
  expect(el.offsetForIndex(22) - el.offsetForIndex(21), 'after the render').to.equal(80);
});

it('reads each ordinary row key only for rendering when there is no previous load request', async () => {
  let reads = 0;
  const source = () => ({
    count: 100,
    itemAt: (index: number) => index,
    keyAt(index: number) {
      // A middle row is neither the scroll anchor nor the end of the sequence.
      if (index === 2) reads += 1;
      return `row-${index}`;
    },
  });
  const el = await fixture<LyraVirtualList<number>>(html`<lr-virtual-list row-height="40" style="--lr-virtual-list-height:200px"
    .source=${source()} .renderItem=${(item: number) => html`${item}`}></lr-virtual-list>`);
  await waitUntil(() => el.renderedRows.some(row => row.dataset['rowIndex'] === '2'));
  reads = 0;
  el.source = source();
  await el.updateComplete;
  expect(reads).to.equal(1);
});

it('asks for more rows again when other rows of the same length end with the same key', async () => {
  const makeSource = (prefix: string, loaded = true) => ({
    count: 4, itemAt: (index: number) => index, keyAt: (index: number) => (index === 3 ? 'last' : loaded ? `${prefix}${index}` : index),
  });
  const el = await fixture<LyraVirtualList>(html`<lr-virtual-list row-height="40" has-more style="--lr-virtual-list-height:200px"
    .source=${makeSource('a', false)} .renderItem=${(item: unknown) => html`${item}`}></lr-virtual-list>`);
  let asked = 0;
  el.addEventListener('lr-load-more', () => { asked += 1; });
  const show = async (source: ReturnType<typeof makeSource>): Promise<number> => {
    el.source = source;
    await el.updateComplete;
    return asked;
  };
  expect(await show(makeSource('a')), 'rows that have loaded').to.equal(0);
  expect(await show(makeSource('a')), 'the same rows').to.equal(0);
  expect(await show(makeSource('b')), 'other rows').to.equal(1);

  el.hasMore = false;
  await el.updateComplete;
  expect(await show(makeSource('c')), 'requests temporarily disabled').to.equal(1);
  el.hasMore = true;
  await el.updateComplete;
  expect(asked, 'replacement re-arms the previous end').to.equal(2);
});

it('clears cached row heights on replacement of an unkeyed indexed source', async () => {
  const makeSource = (count: number) => ({
    count,
    itemAt: (index: number) => `row-${index}`,
  });
  const el = await fixture<LyraVirtualList<string>>(html`<lr-virtual-list
    row-height="auto"
    style="--lr-virtual-list-height:160px"
    .source=${makeSource(4)}
    .renderItem=${(item: string) => html`<div style="height:36px">${item}</div>`}
  ></lr-virtual-list>`);
  const seam = el as unknown as MeasurementSeam;
  const observer = seam.rowResizeObserver;
  observer?.disconnect();
  seam.rowResizeObserver = undefined;
  seam.pendingRowMeasurements.clear();
  try {
    const key0 = seam.identityAt(0);
    seam.pendingRowMeasurements.set(key0, { index: 0, height: 84 });
    seam.applyPendingRowMeasurements();
    await el.updateComplete;
    expect(seam.measuredHeights.get(key0)).to.equal(84);

    el.source = makeSource(5);
    await el.updateComplete;
    expect(seam.measuredHeights.size).to.equal(0);
  } finally {
    seam.rowResizeObserver = observer;
  }
});

it('remaps numeric and signed-zero indexed keys via indexOfKey without losing measurements', async () => {
  const keys: number[] = [-0, 10, 20];
  const makeSource = (list: readonly number[]) => ({
    count: list.length,
    itemAt: (index: number) => list[index]!,
    keyAt: (index: number) => list[index]!,
    indexOfKey: (key: string | number) => list.findIndex((entry) => Object.is(entry, key)),
  });
  const el = await fixture<LyraVirtualList<number>>(html`<lr-virtual-list
    row-height="auto"
    style="--lr-virtual-list-height:160px"
    .source=${makeSource(keys)}
    .renderItem=${(item: number) => html`<div style="height:36px">${item}</div>`}
  ></lr-virtual-list>`);
  const seam = el as unknown as MeasurementSeam;
  const observer = seam.rowResizeObserver;
  observer?.disconnect();
  seam.rowResizeObserver = undefined;
  seam.pendingRowMeasurements.clear();
  try {
    const kNegZero = seam.identityAt(0);
    const kTen = seam.identityAt(1);
    seam.pendingRowMeasurements.set(kNegZero, { index: 0, height: 40 });
    seam.pendingRowMeasurements.set(kTen, { index: 1, height: 52 });
    seam.applyPendingRowMeasurements();
    await el.updateComplete;

    el.source = makeSource([99, -0, 10, 20]);
    await el.updateComplete;
    expect(seam.measuredHeights.get(seam.identityAt(1))).to.equal(40);
    expect(seam.measuredHeights.get(seam.identityAt(2))).to.equal(52);
  } finally {
    seam.rowResizeObserver = observer;
  }
});

it('keeps a height that was measured just before a keyed indexed source is replaced', async () => {
  const makeSource = (count: number) => ({
    count,
    itemAt: (index: number) => `row-${index}`,
    keyAt: (index: number) => `row-${index}`,
  });
  const el = await fixture<LyraVirtualList<string>>(html`<lr-virtual-list
    row-height="auto"
    style="--lr-virtual-list-height:200px"
    .source=${makeSource(6)}
    .renderItem=${(item: string) => html`<div style="height:90px">${item}</div>`}
  ></lr-virtual-list>`);
  const seam = el as unknown as MeasurementSeam & { observedRows: Map<string, HTMLElement> };
  const row = seam.observedRows.get(seam.identityAt(0))!;
  // A later observer is delivered in the same round, after the list queued its own heights.
  const queued = await new Promise<number>((resolve) => {
    const observer = new ResizeObserver(() => {
      observer.disconnect();
      const size = seam.pendingRowMeasurements.size;
      el.source = makeSource(7);
      resolve(size);
    });
    observer.observe(row);
  });
  expect(queued).to.be.greaterThan(0);
  await el.updateComplete;
  for (let frame = 0; frame < 6; frame += 1) await new Promise((resolve) => requestAnimationFrame(resolve));
  expect(el.offsetForIndex(1)).to.be.closeTo(90, 1);
});

it('reads keys only of the rows it renders while it searches a measured indexed source', async () => {
  const read = new Set<number>();
  const source = { count: 1_000_000, itemAt: (index: number) => index,
    keyAt: (index: number) => { read.add(index); return `row-${index}`; } };
  const el = await fixture<LyraVirtualList<number>>(html`<lr-virtual-list row-height="auto"
    style="--lr-virtual-list-height:200px" .source=${source}
    .renderItem=${() => html`<div style="height:30px"></div>`}></lr-virtual-list>`);
  const seam = el as unknown as MeasurementSeam;
  await waitUntil(() => seam.measuredIndices.size > 0, 'the first rows are measured');
  read.clear();
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  base.scrollTop = 60;
  await waitUntil(() => read.size > 0, 'the scroll renders rows');
  await el.updateComplete;
  expect(Math.max(...read), 'highest row whose key was read').to.be.lessThan(100);
});
