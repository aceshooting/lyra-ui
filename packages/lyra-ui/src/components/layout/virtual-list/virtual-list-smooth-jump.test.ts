import { aTimeout, expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import type { LyraVirtualList } from '../../lr-virtual-list.js';
import '../../lr-virtual-list.js';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import { JumpScroll } from './virtual-list-jump-scroll.js';
import { OwnScrollWatch } from './virtual-list-own-scroll.js';
import { VirtualListScroll } from './virtual-list-scroll.js';

beforeEach(async () => { await setReducedMotion('no-preference'); });
afterEach(async () => { await setReducedMotion('no-preference'); });

it('leaves the scroller alone when the reader takes over before the jump is stopped', async () => {
  const scroller = await fixture<HTMLElement>(html`
    <div style="height:100px;overflow:auto"><div style="height:600px"></div></div>
  `);
  const geometry = new VirtualListScroll({ scrollContainer: scroller }, () => undefined, () => 600);
  const own = new OwnScrollWatch(geometry, () => undefined);
  const noop = () => undefined;
  const jump = new JumpScroll(scroller, geometry, own, {
    pending: noop,
    render: noop,
    moveTo: noop,
    syncMetrics: noop,
    applyMeasurements: noop,
    resumeMeasurements: noop,
    correct: noop,
    end: noop,
    lateStepDone: noop,
    endReplaced: noop,
  });

  // Record native writes without involving the browser's smooth-scroll animation.
  const scrollTo = scroller.scrollTo;
  const positions: number[] = [];
  scroller.scrollTo = (options?: ScrollToOptions | number) => {
    if (typeof options === 'object' && options.top !== undefined) positions.push(options.top);
  };
  try {
    geometry.sentTo = 300;
    jump.sent(3, true);
    expect(own.onItsWay).to.equal(true);
    jump.stop();
    expect(positions).to.deep.equal([1, 0]);

    positions.length = 0;
    geometry.sentTo = 300;
    jump.sent(3, true);
    expect(own.onItsWay).to.equal(true);
    jump.yield();
    jump.stop();
    expect(positions).to.deep.equal([]);
  } finally {
    jump.cancelWait();
    scroller.scrollTo = scrollTo;
  }
});

const COUNT = 400;
const VIEW = 200;
const HEIGHTS = {
  '22 px': () => 22,
  '96 px': () => 96,
  mixed: (index: number) => [22, 130, 40, 64][(index + 40) % 4]!,
  'short, then tall': (index: number) => (index < COUNT / 2 ? 22 : 130),
};

async function mount(rows: keyof typeof HEIGHTS, indexed = false, external = false) {
  const outer = await fixture<HTMLDivElement>(html`<div style="height:${VIEW}px;overflow:auto"></div>`);
  const list = document.createElement('lr-virtual-list') as LyraVirtualList;
  list.style.setProperty('--lr-virtual-list-height', `${VIEW}px`);
  if (indexed) list.source = { count: COUNT, itemAt: index => index, keyAt: index => index };
  else {
    list.items = Array.from({ length: COUNT }, (_, index) => index);
    list.keyFunction = item => item as number;
  }
  const height = HEIGHTS[rows];
  list.renderItem = item => html`<div style="height:${height(item as number)}px">Row ${item}</div>`;
  if (external) list.scrollElement = outer;
  outer.append(list);
  await waitUntil(() => list.renderedRows.length > 0 && list.offsetForIndex(1) === height(0));
  return { list, scroller: external ? outer : list.scrollContainer! };
}

/** The places of the rows in view, and the largest part of the view without one. */
function shown(list: LyraVirtualList, scroller: HTMLElement) {
  const view = scroller.getBoundingClientRect();
  const boxes = list.renderedRows.map(row => ({ index: Number(row.dataset['rowIndex']), box: row.getBoundingClientRect() }))
    .filter(({ box }) => box.bottom > view.top && box.top < view.bottom).sort((a, b) => a.box.top - b.box.top);
  let empty = 0;
  let covered = view.top;
  for (const { box } of boxes) {
    empty = Math.max(empty, box.top - covered);
    covered = Math.max(covered, box.bottom);
  }
  return { rows: new Map(boxes.map(({ index, box }) => [index, box.top - view.top])), empty: Math.max(empty, view.bottom - covered), top: scroller.scrollTop };
}

/** A row that has just been drawn has the room of the estimate, which is taller than the lowest row here. */
const ONE_ROW = 48 - 22 + 1;
const gaps = (frames: { empty: number; time: number }[]): string[] =>
  frames.filter(({ empty }) => empty > ONE_ROW).map(({ empty, time }) => `${Math.round(empty)} px at ${time} ms`);

/** What each painted frame shows until `index` is in view and nothing has moved for a while, or for `limit` milliseconds. */
async function record(list: LyraVirtualList, scroller: HTMLElement, index: number, limit = 6000) {
  const frames: (ReturnType<typeof shown> & { time: number })[] = [];
  const start = performance.now();
  for (let still = 0; still < 20 && performance.now() - start < limit;) {
    await nextFrame();
    // The list renders within the frame, so the task after it sees what was painted.
    await aTimeout(0);
    const frame = { ...shown(list, scroller), time: Math.round(performance.now() - start) };
    still = frame.top === frames.at(-1)?.top && frame.rows.has(index) ? still + 1 : 0;
    frames.push(frame);
  }
  return frames;
}

for (const [rows, indexed, external] of [
  ['22 px', false, false], ['22 px', true, false], ['22 px', false, true], ['96 px', false, false],
  ['mixed', false, false], ['mixed', true, true], ['short, then tall', false, false],
] as const) {
  const name = `${rows}, ${indexed ? 'indexed' : 'array'}, ${external ? 'outer' : 'own'} scroller`;
  for (const [from, to] of [[0, COUNT - 1], [COUNT - 1, 0], [0, 200]] as const) {
    it(`shows rows on the whole way from ${from} to ${to} and lands without a hop (${name})`, async function () {
      this.timeout(15_000);
      const { list, scroller } = await mount(rows, indexed, external);
      if (from) {
        list.scrollToIndex(from, { align: 'end', behavior: 'instant' });
        await record(list, scroller, from);
      }
      list.scrollToIndex(to, { align: to === COUNT - 1 ? 'end' : 'start', behavior: 'smooth' });
      const frames = await record(list, scroller, to);
      const times = (found: typeof frames): number[] => found.map(frame => frame.time);
      expect(gaps(frames), 'frames with a gap').to.deep.equal([]);
      const place = (frame: (typeof frames)[number]): number => frame.rows.get(to) ?? Infinity;
      const end = to === COUNT - 1 ? VIEW - HEIGHTS[rows](to) : 0;
      expect(place(frames.at(-1)!), 'the landing').to.be.closeTo(end, 1.5);
      const moving = frames.findIndex(frame => frame.top !== frames[0]!.top);
      const stopped = frames.findIndex((frame, i) => i > moving && [1, 2, 3].every(next => frames[i + next]?.top === frame.top));
      expect(times(frames.slice(stopped).filter(frame => Math.abs(place(frame) - end) > 1.5)), 'frames after the scroll that show another place').to.deep.equal([]);
    });
  }
}

for (const rows of ['22 px', 'mixed', '96 px'] as const) {
  /** A jump that has gone about a third of its way. */
  const onTheWay = async () => {
    const { list, scroller } = await mount(rows);
    list.scrollToIndex(COUNT - 1, { align: 'end', behavior: 'smooth' });
    await waitUntil(() => [...shown(list, scroller).rows.keys()][0]! > COUNT / 3, undefined, { interval: 1, timeout: 4000 });
    return { list, scroller };
  };

  it(`stays near the rows in view when the reader scrolls during a jump (${rows})`, async () => {
    const { list, scroller } = await mount(rows);
    await focusByKeyboard(scroller);
    list.scrollToIndex(COUNT - 1, { align: 'end', behavior: 'smooth' });
    await waitUntil(() => [...shown(list, scroller).rows.keys()][0]! > COUNT / 4, undefined, { interval: 1, timeout: 4000 });
    await sendKeys({ press: 'ArrowUp' });
    const frames = await record(list, scroller, -1, 1200);
    expect(gaps(frames), 'frames with a gap').to.deep.equal([]);
    const first = [...frames[0]!.rows.keys()][0]!, end = frames.at(-1)!;
    const [index, place] = [...end.rows][0]!;
    expect(index, 'no leap').to.be.within(first - 45, first + 45);
    expect(list.offsetForIndex(index) - scroller.scrollTop, 'offsets are pixels of the scroller again').to.be.closeTo(place, 1.5);
  });

  it(`leaves the scroller to the application during a jump (${rows})`, async () => {
    const { list, scroller } = await onTheWay();
    // This row and those before it have been drawn, so their places are final.
    const target = list.offsetForIndex(4);
    scroller.scrollTo({ top: target, behavior: 'instant' });
    // Chromium adds one more step of the scroll that this replaces.
    await nextFrame();
    scroller.scrollTo({ top: target, behavior: 'instant' });
    // wait-reason: the list judges a smooth jump 150 ms after the last scroll; it must not scroll again after that.
    await aTimeout(500);
    expect(scroller.scrollTop).to.be.closeTo(target, 1.5);
    expect(shown(list, scroller).rows.get(4)).to.be.closeTo(0, 1.5);
  });

  it(`goes on from the rows in view when another jump replaces it (${rows})`, async () => {
    const { list, scroller } = await onTheWay();
    const first = [...shown(list, scroller).rows.keys()][0]!;
    list.scrollToIndex(50, { align: 'start', behavior: 'smooth' });
    const frames = await record(list, scroller, 50);
    expect([...frames[0]!.rows.keys()][0]!, 'the first frame').to.be.within(50, first + 60);
    expect([...frames[0]!.rows.keys()][0]!, 'the first frame').to.be.greaterThan(first - 60);
    expect(gaps(frames), 'frames with a gap').to.deep.equal([]);
    expect(frames.at(-1)!.rows.get(50)).to.be.closeTo(0, 1.5);
  });

  for (const [name, change] of [
    ['added', (items: unknown[]) => [-5, -4, -3, -2, -1, ...items]], ['removed', (items: unknown[]) => items.slice(5)],
  ] as const) {
    it(`shows rows when others are ${name} above them during a jump, and goes on only with keep-position (${rows})`, async () => {
      for (const keepPosition of [true, false]) {
        const { list, scroller } = await onTheWay();
        list.keepPosition = keepPosition;
        await list.updateComplete;
        const items = change([...list.items]);
        list.items = items;
        const last = items.length - 1;
        const frames = await record(list, scroller, keepPosition ? last : -1, 1500);
        expect(gaps(frames), `${keepPosition}: frames with a gap`).to.deep.equal([]);
        const end = frames.at(-1)!;
        if (keepPosition) expect(end.rows.get(last)).to.be.closeTo(VIEW - HEIGHTS[rows](COUNT - 1), 1.5);
        const [index, place] = [...end.rows][0]!;
        expect(list.offsetForIndex(index) - scroller.scrollTop).to.be.closeTo(place, 1.5);
        list.remove();
      }
    });
  }
}
