import { expect, fixture, html, nextFrame } from '@open-wc/testing';
import '../../lr-virtual-list.js';
import type { LyraVirtualList } from '../../lr-virtual-list.js';

const COUNT = 1000;
const PAGE = 100;

/** Rows of a ranged source: a low placeholder with its index as key, then a higher row with its own key. */
async function mount(): Promise<{ el: LyraVirtualList; reveal: (index: number, frames: number) => Promise<void> }> {
  const pages = new Set([0]);
  const ready = (index: number): boolean => pages.has(Math.floor(index / PAGE));
  const renderer = () => (item: unknown) => html`<div data-row=${Number(item)} style="height:${ready(Number(item)) ? 36 : 28}px">${item}</div>`;
  const source = {
    count: COUNT,
    itemAt: (index: number) => index,
    keyAt: (index: number) => (ready(index) ? `row${index}` : index),
    // Like a ranged source: only the key of a loaded row is found.
    indexOfKey: (key: string | number) => {
      const index = typeof key === 'string' ? Number(key.slice(3)) : -1;
      return index >= 0 && ready(index) ? index : -1;
    },
  };
  const el = await fixture<LyraVirtualList>(html`<lr-virtual-list row-height="auto" style="--lr-virtual-list-height:293px"
    .overscan=${5} .source=${source} .renderItem=${renderer()}></lr-virtual-list>`);
  const settle = async (frames: number): Promise<void> => {
    for (let frame = 0; frame < frames; frame += 1) await nextFrame();
    await el.updateComplete;
  };
  await settle(8);
  return {
    el,
    async reveal(index, frames) {
      el.scrollToIndex(index, { align: 'auto', behavior: 'auto' });
      await settle(frames);
      pages.add(Math.floor(index / PAGE));
      el.renderItem = renderer();
      await settle(12);
    },
  };
}

describe('a jump to rows that load after it', () => {
  for (const frames of [1, 4]) for (const middle of [false, true]) {
    it(`shows the whole last row when its page arrives after ${frames} frame(s)${middle ? ', after a jump to the middle' : ''}`, async () => {
      const { el, reveal } = await mount();
      if (middle) await reveal(COUNT / 2, frames);
      await reveal(COUNT - 1, frames);
      const bottom = el.shadowRoot!.querySelector(`[data-row="${COUNT - 1}"]`)?.getBoundingClientRect().bottom ?? Infinity;
      expect(bottom - el.scrollContainer!.getBoundingClientRect().bottom).to.be.at.most(1);
    });
  }

  it('keeps the place of a page that never loads, also after the reader scrolls', async () => {
    const { el } = await mount();
    el.scrollToIndex(COUNT - 1, { align: 'auto', behavior: 'auto' });
    for (let frame = 0; frame < 12; frame += 1) await nextFrame();
    const scroller = el.scrollContainer!;
    expect(scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop).to.be.at.most(1);
    scroller.scrollTop = 2000;
    for (let frame = 0; frame < 6; frame += 1) await nextFrame();
    // Measured rows above the view may have shifted the position a little.
    const place = scroller.scrollTop;
    expect(place).to.be.within(1800, 2200);
    el.requestUpdate();
    for (let frame = 0; frame < 12; frame += 1) await nextFrame();
    expect(scroller.scrollTop).to.be.closeTo(place, 1);
  });

  it('stays where the reader scrolled before the page arrived', async () => {
    const { el, reveal } = await mount();
    const jump = reveal(COUNT - 1, 6);
    for (let frame = 0; frame < 4; frame += 1) await nextFrame();
    el.scrollContainer!.scrollTop = 2000;
    await jump;
    expect(el.scrollContainer!.scrollTop).to.be.within(1800, 2200);
  });

  for (const lookup of [true, false]) it(`ends the jump at a row whose own key is its index, ${lookup ? 'with' : 'without'} indexOfKey`, async () => {
    const grown = new Set<number>();
    const renderer = () => (item: unknown) => html`<div style="height:${grown.has(Number(item)) ? 200 : 28}px">${item}</div>`;
    const source = { count: COUNT, itemAt: (index: number) => index, keyAt: (index: number) => index, ...(lookup ? { indexOfKey: (key: string | number) => Number(key) } : {}) };
    const el = await fixture<LyraVirtualList>(html`<lr-virtual-list row-height="auto" style="--lr-virtual-list-height:293px"
      .source=${source} .renderItem=${renderer()}></lr-virtual-list>`);
    el.scrollToIndex(500, { align: 'end', behavior: 'auto' });
    for (let frame = 0; frame < 12; frame += 1) await nextFrame();
    const before = el.scrollContainer!.scrollTop;
    grown.add(500);
    el.renderItem = renderer();
    for (let frame = 0; frame < 12; frame += 1) await nextFrame();
    expect(el.scrollContainer!.scrollTop).to.be.closeTo(before, 1);
  });
});
