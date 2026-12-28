import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { twoFrames } from '../../../../test/frames.js';
import type { LyraVirtualList, LyraVirtualListGroup } from '../../lr-virtual-list.js';
import '../../lr-virtual-list.js';

// Rows are 20px and a group starts every 10 rows, so group N's first row sits at N * 200px. The
// groups are anchor-only (`label: ''`), so no marker height shifts any offset.
const ROW = 20;
const BAND = 24;
const OFFSET = 53;
const groups: LyraVirtualListGroup[] = Array.from({ length: 10 }, (_, index) => ({
  key: `g${index}`,
  label: '',
  startIndex: index * 10,
}));
const renderSticky = (group: LyraVirtualListGroup) =>
  html`<div style=${`block-size:${BAND}px;box-sizing:border-box`}>Section ${group.key}</div>`;

async function settle(list: LyraVirtualList): Promise<void> {
  await list.updateComplete;
  await twoFrames();
  await list.updateComplete;
}

function band(list: LyraVirtualList): HTMLElement {
  return list.shadowRoot!.querySelector<HTMLElement>('[part~="sticky-group"]')!;
}

function contentTop(scroller: HTMLElement): number {
  return scroller.getBoundingClientRect().top + scroller.clientTop;
}

async function mountInScroller(offset?: string): Promise<{ list: LyraVirtualList; scroller: HTMLElement }> {
  const scroller = await fixture<HTMLElement>(html`<div
    style="block-size:200px;inline-size:320px;overflow:auto"
  ><lr-virtual-list
    aria-label="Records"
    row-height="20"
    .items=${Array.from({ length: 100 }, (_, index) => index)}
    .groups=${groups}
    .renderItem=${(value: unknown) => html`Record ${value}`}
    .renderStickyGroup=${renderSticky}
  ></lr-virtual-list></div>`);
  const list = scroller.querySelector<LyraVirtualList>('lr-virtual-list')!;
  if (offset !== undefined) list.style.setProperty('--lr-virtual-list-sticky-header-offset', offset);
  list.scrollElement = scroller;
  await settle(list);
  await waitUntil(() => Math.abs(band(list).getBoundingClientRect().height - BAND) < 0.5, 'the band is measured');
  await settle(list);
  return { list, scroller };
}

async function scrollTo(list: LyraVirtualList, scroller: HTMLElement, top: number): Promise<void> {
  scroller.scrollTop = top;
  await waitUntil(() => Math.abs(scroller.scrollTop - top) < 1);
  await settle(list);
  await settle(list);
}

async function expectStartAlignment(list: LyraVirtualList, scroller: HTMLElement, index: number, inset: number): Promise<void> {
  list.scrollToIndex(index, { align: 'start', behavior: 'auto' });
  await waitUntil(() => list.renderedRows.some(row => row.dataset['rowIndex'] === String(index)),
    'the target row is rendered');
  await settle(list);
  const row = list.renderedRows.find(candidate => candidate.dataset['rowIndex'] === String(index))!;
  expect(row.getBoundingClientRect().top - contentTop(scroller), 'row lands just below the offset band').to.be.closeTo(inset, 1);
  expect(scroller.scrollTop).to.be.closeTo(list.offsetForIndex(index) - inset, 1);
}

describe('sticky group header offset under an external scroller', () => {
  it('pins the band at the offset and picks the group under the offset line', async () => {
    const { list, scroller } = await mountInScroller(`${OFFSET}px`);
    // The offset line is at list offset 413, past group 2's start (400) while the scroller top
    // (360) is still inside group 1.
    await scrollTo(list, scroller, 360);
    expect(band(list).textContent).to.contain('Section g2');
    expect(band(list).getBoundingClientRect().top - contentTop(scroller)).to.be.closeTo(OFFSET, 1);
    // Mid-group, nowhere near a boundary: still pinned at the offset.
    await scrollTo(list, scroller, 500);
    expect(band(list).textContent).to.contain('Section g2');
    expect(band(list).getBoundingClientRect().top - contentTop(scroller)).to.be.closeTo(OFFSET, 1);
  });

  it('pushes the pinned band out at the offset line, not at the scroller top', async () => {
    const { list, scroller } = await mountInScroller(`${OFFSET}px`);
    // Offset line at 383: group 2 (400) is 17px below it, inside the 24px band.
    await scrollTo(list, scroller, 330);
    expect(band(list).textContent).to.contain('Section g1');
    expect(band(list).getBoundingClientRect().top - contentTop(scroller)).to.be.closeTo(OFFSET + 17 - BAND, 1.5);
    // Offset line at 353: 47px above group 2, so no push at all.
    await scrollTo(list, scroller, 300);
    expect(band(list).getBoundingClientRect().top - contentTop(scroller)).to.be.closeTo(OFFSET, 1);
  });

  it('scrollToIndex and active-item-id land the target below the offset and the band', async () => {
    const { list, scroller } = await mountInScroller(`${OFFSET}px`);
    await expectStartAlignment(list, scroller, 40, OFFSET + BAND);
    await expectStartAlignment(list, scroller, 75, OFFSET + BAND);
    // 'auto' alignment scrolling upward treats the offset as covered, too.
    list.activeItemId = 60;
    await waitUntil(() => Math.abs(scroller.scrollTop - (60 * ROW - OFFSET - BAND)) <= 1,
      'active-item-id parks the row below the offset band');
    await settle(list);
    const row = list.renderedRows.find(candidate => candidate.dataset['rowIndex'] === '60')!;
    expect(row.getBoundingClientRect().top - contentTop(scroller)).to.be.closeTo(OFFSET + BAND, 1);
  });

  it('resolves rem and calc() offsets and re-reads a changed offset', async () => {
    const { list, scroller } = await mountInScroller('calc(3rem + 5px)');
    const rootFont = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
    const resolved = rootFont * 3 + 5;
    await expectStartAlignment(list, scroller, 40, resolved + BAND);
    await scrollTo(list, scroller, 500);
    expect(band(list).getBoundingClientRect().top - contentTop(scroller)).to.be.closeTo(resolved, 1);

    list.style.setProperty('--lr-virtual-list-sticky-header-offset', '20px');
    await settle(list);
    await expectStartAlignment(list, scroller, 70, 20 + BAND);
    expect(band(list).getBoundingClientRect().top - contentTop(scroller)).to.be.closeTo(20, 1);
  });

  it('leaves the band at the scroller top while the offset is unset', async () => {
    const { list, scroller } = await mountInScroller();
    await scrollTo(list, scroller, 360);
    expect(band(list).textContent).to.contain('Section g1');
    expect(band(list).getBoundingClientRect().top - contentTop(scroller)).to.be.closeTo(0, 1);
    await scrollTo(list, scroller, 390);
    expect(band(list).getBoundingClientRect().top - contentTop(scroller), 'push-out at the scroller top').to.be.closeTo(10 - BAND, 1.5);
    await expectStartAlignment(list, scroller, 40, BAND);
  });

  it('ignores the offset while the list scrolls its own viewport', async () => {
    const list = await fixture<LyraVirtualList>(html`<lr-virtual-list
      aria-label="Records"
      style=${`--lr-virtual-list-height:200px;inline-size:320px;--lr-virtual-list-sticky-header-offset:${OFFSET}px`}
      row-height="20"
      .items=${Array.from({ length: 100 }, (_, index) => index)}
      .groups=${groups}
      .renderItem=${(value: unknown) => html`Record ${value}`}
      .renderStickyGroup=${renderSticky}
    ></lr-virtual-list>`);
    await settle(list);
    await waitUntil(() => Math.abs(band(list).getBoundingClientRect().height - BAND) < 0.5);
    const viewport = list.scrollContainer!;
    viewport.scrollTop = 360;
    await settle(list);
    await settle(list);
    expect(band(list).textContent).to.contain('Section g1');
    expect(band(list).getBoundingClientRect().top - contentTop(viewport)).to.be.closeTo(0, 1);
    await expectStartAlignment(list, viewport, 40, BAND);
  });

  it('applies the offset against a Window scroller', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Sticky offset realm" style="width:320px;height:240px"></iframe>`);
    const view = frame.contentWindow!;
    const doc = frame.contentDocument!;
    doc.body.style.margin = '0';
    // Created in this realm (where lr-virtual-list is defined), then adopted into the frame.
    const list = document.createElement('lr-virtual-list') as LyraVirtualList;
    list.rowHeight = ROW;
    list.items = Array.from({ length: 100 }, (_, index) => index);
    list.groups = groups;
    list.renderItem = (value) => html`Record ${value}`;
    list.renderStickyGroup = renderSticky;
    list.style.setProperty('--lr-virtual-list-sticky-header-offset', `${OFFSET}px`);
    list.scrollElement = view;
    doc.body.append(list);
    await settle(list);
    await waitUntil(() => Math.abs(band(list).getBoundingClientRect().height - BAND) < 0.5, 'the band is measured');
    await settle(list);
    const listTop = list.getBoundingClientRect().top + view.scrollY;
    list.scrollToIndex(40, { align: 'start', behavior: 'auto' });
    await waitUntil(() => Math.abs(view.scrollY - (listTop + list.offsetForIndex(40) - OFFSET - BAND)) <= 1,
      'the Window scrolls the row below the offset band');
    await settle(list);
    await settle(list);
    const row = list.renderedRows.find(candidate => candidate.dataset['rowIndex'] === '40')!;
    expect(row.getBoundingClientRect().top).to.be.closeTo(OFFSET + BAND, 1);
    expect(band(list).textContent).to.contain('Section g3');
    expect(band(list).getBoundingClientRect().top).to.be.closeTo(OFFSET, 1);
    list.remove();
  });
});

it('uses an offset set on the sticky-group part, in the font size of the band', async () => {
  const sheet = document.createElement('style');
  sheet.textContent = 'lr-virtual-list::part(sticky-group) { font-size: 20px; --lr-virtual-list-sticky-header-offset: 2em; }';
  document.head.append(sheet);
  try {
    const { list, scroller } = await mountInScroller();
    await scrollTo(list, scroller, 370);
    await waitUntil(() => band(list).textContent!.includes('Section g2'), 'the group under the 40px line');
    await expectStartAlignment(list, scroller, 45, 40 + BAND);
  } finally {
    sheet.remove();
  }
});
