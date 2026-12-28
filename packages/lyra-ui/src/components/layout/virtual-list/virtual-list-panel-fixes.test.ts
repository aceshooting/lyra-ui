import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { twoFrames as nextFrame } from '../../../../test/frames.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import { setVirtualListCompositionProfile } from '../../../internal/virtual-list-composition.js';
import '../../lr-virtual-list.js';
import type { LyraVirtualList } from '../../lr-virtual-list.js';

const numberKey = (item: unknown): number => item as number;
const text = (item: unknown) => html`<div style="block-size:40px">${item}</div>`;
const base = (el: LyraVirtualList): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;

describe('virtual-list screen-reader-only row text', () => {
  it('clips a .sr-only span rendered by a shadow row', async () => {
    const el = await fixture<LyraVirtualList>(html`<lr-virtual-list style="--lr-virtual-list-height:200px"
      row-height="40" .items=${[1, 2, 3]} .keyFunction=${numberKey}
      .renderItem=${(item: unknown) => html`<span class="sr-only">File ${item}</span>`}></lr-virtual-list>`);
    await nextFrame();
    const span = el.shadowRoot!.querySelector<HTMLElement>('.sr-only')!;
    const rect = span.getBoundingClientRect();
    expect(rect.width <= 1 && rect.height <= 1).to.equal(true);
  });
});

describe('virtual-list hover and focus outline', () => {
  it('keeps the focus ring width while the pointer rests on a keyboard-focused list', async () => {
    const el = await fixture<LyraVirtualList>(html`<lr-virtual-list style="--lr-virtual-list-height:200px"
      row-height="40" .items=${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10]} .keyFunction=${numberKey}
      .renderItem=${text}></lr-virtual-list>`);
    await nextFrame();
    const scroller = base(el);
    try {
      await focusByKeyboard(scroller);
      const focused = getComputedStyle(scroller).outlineWidth;
      await hoverUntilMatched(scroller, 'pointer did not reach the list');
      await nextFrame();
      expect(scroller.matches(':focus-visible')).to.equal(true);
      expect(getComputedStyle(scroller).outlineWidth).to.equal(focused);
    } finally {
      await resetMouse();
    }
  });
});

describe('virtual-list load-more', () => {
  it('asks again when a loaded page still does not fill the viewport', async () => {
    let requests = 0;
    const el = await fixture<LyraVirtualList>(html`<lr-virtual-list style="--lr-virtual-list-height:400px"
      row-height="40" has-more .items=${[1, 2]} .keyFunction=${numberKey}
      @lr-load-more=${() => { requests += 1; }}
      .renderItem=${text}></lr-virtual-list>`);
    await nextFrame();
    expect(requests).to.equal(1);
    el.items = [1, 2, 3];
    await el.updateComplete;
    await nextFrame();
    expect(requests).to.equal(2);
  });
});

describe('virtual-list group markers and sticky group', () => {
  const groups = [{ key: 'a', label: 'Group A', startIndex: 0 }, { key: 'b', label: 'Group B', startIndex: 5 }];
  it('marks group labels presentational so they are not bare children of the list', async () => {
    const el = await fixture<LyraVirtualList>(html`<lr-virtual-list style="--lr-virtual-list-height:200px"
      row-height="40" .items=${Array.from({ length: 10 }, (_, i) => i)} .groups=${groups}
      .keyFunction=${numberKey} .renderItem=${text}></lr-virtual-list>`);
    await nextFrame();
    const marker = el.shadowRoot!.querySelector('[part="group"]')!;
    expect(marker.getAttribute('role')).to.equal('presentation');
  });

  it('paints an opaque sticky group overlay by default', async () => {
    const el = await fixture<LyraVirtualList>(html`<lr-virtual-list style="--lr-virtual-list-height:200px"
      row-height="40" .items=${Array.from({ length: 10 }, (_, i) => i)} .groups=${groups}
      .keyFunction=${numberKey} .renderItem=${text}
      .renderStickyGroup=${() => html`<div>pinned</div>`}></lr-virtual-list>`);
    await nextFrame();
    const sticky = el.shadowRoot!.querySelector<HTMLElement>('[part="sticky-group"]')!;
    expect(getComputedStyle(sticky).backgroundColor).to.not.equal('rgba(0, 0, 0, 0)');
    el.style.setProperty('--lr-virtual-list-sticky-group-bg', 'rgb(7, 11, 13)');
    expect(getComputedStyle(sticky).backgroundColor).to.equal('rgb(7, 11, 13)');
  });
});

describe('virtual-list host label', () => {
  it('ignores a whitespace-only host aria-label', async () => {
    const el = await fixture<LyraVirtualList>(html`<lr-virtual-list aria-label="   " .items=${[1]}
      .keyFunction=${numberKey} .renderItem=${text}></lr-virtual-list>`);
    expect(base(el).hasAttribute('aria-label')).to.equal(false);
  });
});

it('exposes the group description on each row while the group marker is outside the window', async () => {
  const el = await fixture<LyraVirtualList>(html`<lr-virtual-list style="--lr-virtual-list-height:120px" row-height="40"
    .items=${Array.from({ length: 100 }, (_, i) => i)} .keyFunction=${numberKey} .renderItem=${text}
    .groups=${[{ key: 'one', label: 'First', startIndex: 1 }, { key: 'two', label: 'Second', startIndex: 50 }]}></lr-virtual-list>`);
  await nextFrame();
  const row = (index: number) => el.shadowRoot!.querySelector(`[part="row"][data-row-index="${index}"]`)!;
  expect(row(0).hasAttribute('aria-description')).to.equal(false);
  expect(row(2).getAttribute('aria-description')).to.equal('First');
  el.scrollToIndex(80, { align: 'start', behavior: 'auto' });
  await waitUntil(() => row(80) !== null, 'the distant row is rendered');
  expect(el.shadowRoot!.querySelectorAll('[part="group"]').length).to.equal(0);
  expect(row(80).getAttribute('aria-description')).to.equal('Second');
  await expect(el).to.be.accessible();
});

it('keeps a keyboard tab stop on the overflowing local scrollport', async () => {
  const el = await fixture<LyraVirtualList>(html`<lr-virtual-list style="--lr-virtual-list-height:80px"
    row-height="40" .items=${[1, 2, 3, 4]} .keyFunction=${numberKey} .renderItem=${text}></lr-virtual-list>`);
  const scroller = base(el);
  expect(scroller.scrollHeight).to.be.greaterThan(scroller.clientHeight);
  expect(scroller.tabIndex).to.equal(0);
  await focusByKeyboard(scroller);
  expect(el.shadowRoot!.activeElement === scroller).to.equal(true);
});

it('keeps a capped embedded list to one scrollport and shrinks it around short content', async () => {
  const wrapper = await fixture<HTMLElement>(html`<section style="max-block-size:160px;overflow:auto">
    <style>lr-virtual-list.capped::part(base) { block-size:auto; max-block-size:160px }</style>
    <lr-virtual-list class="capped" row-height="40" .items=${Array.from({ length: 100 }, (_, i) => i)}
      .keyFunction=${numberKey} .renderItem=${text}></lr-virtual-list>
  </section>`);
  const list = wrapper.querySelector('lr-virtual-list')!;
  const port = base(list);
  expect(port.clientHeight).to.equal(160);
  expect(port.scrollHeight).to.equal(4000);
  expect(wrapper.scrollHeight).to.equal(wrapper.clientHeight);
  list.items = [0, 1, 2];
  await list.updateComplete;
  expect(port.clientHeight).to.equal(120);
  expect(port.scrollHeight).to.equal(120);
  expect(wrapper.clientHeight).to.equal(120);
});

it('exposes group text to a composing owner when its row wrappers have no semantics', async () => {
  const el = await fixture<LyraVirtualList>(html`<lr-virtual-list .items=${[1, 2]} row-height="40"
    .groups=${[{ key: 'a', label: 'Alpha', startIndex: 0 }]} .renderItem=${text}></lr-virtual-list>`);
  await nextFrame();
  const marker = () => el.shadowRoot!.querySelector('[part="group"]')!;
  expect(marker().getAttribute('aria-hidden')).to.equal('true');
  setVirtualListCompositionProfile(el, { maxRows: 4 });
  await el.updateComplete;
  expect(marker().hasAttribute('aria-hidden')).to.equal(false);
  expect(marker().textContent?.trim()).to.equal('Alpha');
  expect(el.renderedRows[0]!.hasAttribute('aria-description')).to.equal(false);
});

it('keeps subpixel dense-row offsets exact after appending and measuring rows', async () => {
  const el = await fixture<LyraVirtualList>(html`<lr-virtual-list row-height="0.25" .items=${[1, 2]}
    .renderItem=${() => html`<div style="height:0.75px"></div>`}></lr-virtual-list>`);
  expect(el.offsetForIndex(2)).to.equal(0.5);
  el.items = [1, 2, 3];
  await el.updateComplete;
  expect(el.offsetForIndex(3)).to.equal(0.75);
  expect(el.indexAtOffset(0.5)).to.equal(2);
  el.rowHeight = 'auto';
  await waitUntil(() => el.offsetForIndex(3) === 2.25, 'three measured rows occupy 2.25 pixels');
  expect(el.indexAtOffset(1.5)).to.equal(2);
});

it('folds each measured row and group marker into the following offsets', async () => {
  const heightOf = (item: unknown): number => 20 + ((item as number) % 3) * 10;
  const el = await fixture<LyraVirtualList>(html`<lr-virtual-list style="--lr-virtual-list-height:2000px"
    row-height="auto" .items=${Array.from({ length: 12 }, (_, i) => i)}
    .groups=${[{ key: 'late', label: 'Late', startIndex: 6 }]}
    .renderItem=${(item: unknown) => html`<div style=${`height:${heightOf(item)}px`}></div>`}></lr-virtual-list>`);
  const rowsTotal = Array.from({ length: 12 }, (_, i) => heightOf(i)).reduce((a, b) => a + b, 0);
  await waitUntil(() => el.renderedRows.length === 12, 'every row renders');
  await waitUntil(() => {
    const marker = el.shadowRoot!.querySelector<HTMLElement>('[part="group"]');
    return marker !== null && Math.abs(el.offsetForIndex(12) - rowsTotal - marker.getBoundingClientRect().height) < 0.5;
  }, 'row and group heights are folded into the total');
  for (let index = 1; index < 12; index += 1) {
    const slot = el.offsetForIndex(index + 1) - el.offsetForIndex(index);
    expect(slot >= heightOf(index) - 0.5, `row ${index} keeps its measured height`).to.equal(true);
  }
  expect(el.indexAtOffset(el.offsetForIndex(7) + 1)).to.equal(7);
});

it('asks for more after a new list of the same or a smaller length, but not after an updated row', async () => {
  let requests = 0;
  const el = await fixture<LyraVirtualList>(html`<lr-virtual-list style="--lr-virtual-list-height:400px"
    row-height="40" has-more .items=${[{ id: 1 }, { id: 2 }, { id: 3 }]} .keyFunction=${(item: unknown) => (item as { id: number }).id}
    @lr-load-more=${() => { requests += 1; }} .renderItem=${() => text('row')}></lr-virtual-list>`);
  await nextFrame();
  expect(requests).to.equal(1);
  for (const [ids, expected] of [[[1, 2, 3], 1], [[7, 8, 3], 2], [[8, 3], 3], [[4, 5], 4], [[6, 9], 5]] as const) {
    el.items = ids.map((id) => ({ id }));
    await el.updateComplete;
    await nextFrame();
    expect(requests, ids.join()).to.equal(expected);
  }
});

it('measures the group headers that stay when an earlier one leaves', async () => {
  const group = (startIndex: number) => ({ key: `g${startIndex}`, label: `Group ${startIndex}`, startIndex });
  const el = await fixture<LyraVirtualList>(html`<lr-virtual-list style="--lr-virtual-list-height:1200px"
    row-height="40" .items=${Array.from({ length: 20 }, (_, i) => i)} .groups=${[2, 5, 12].map(group)}
    .keyFunction=${numberKey} .renderItem=${text}></lr-virtual-list>`);
  await nextFrame();
  el.groups = [5, 12].map(group);
  await el.updateComplete;
  await nextFrame();
  for (const marker of el.shadowRoot!.querySelectorAll<HTMLElement>('[part="group"]')) {
    marker.style.boxSizing = 'border-box';
    marker.style.blockSize = '90px';
  }
  await waitUntil(() => Math.abs(el.offsetForIndex(12) - (12 * 40 + 2 * 90)) < 1, 'both headers are measured');
});

it('does not ask for more again when rows without keys get a group header', async () => {
  let requests = 0;
  const el = await fixture<LyraVirtualList>(html`<lr-virtual-list style="--lr-virtual-list-height:400px"
    row-height="40" has-more .items=${[1, 2]} .renderItem=${text} @lr-load-more=${() => { requests += 1; }}></lr-virtual-list>`);
  await nextFrame();
  expect(requests).to.equal(1);
  el.groups = [{ key: 'all', label: 'All', startIndex: 0 }];
  await el.updateComplete;
  await nextFrame();
  expect(requests).to.equal(1);
});
