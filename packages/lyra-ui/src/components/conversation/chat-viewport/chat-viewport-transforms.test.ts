import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { twoFrames } from '../../../../test/frames.js';
import '../../lr-chat-viewport.js';
import type { LyraChatViewport } from './chat-viewport.class.js';

async function transcript(scale: number, height = 240, count = 20) {
  const parent = await fixture<HTMLDivElement>(html`
    <div style="transform: scale(${scale}); transform-origin: 0 0;">
      <lr-chat-viewport .follow=${false}
        style="block-size:${height}px;--lr-chat-viewport-padding:0px;--lr-chat-viewport-gap:8px">
        ${Array.from({ length: count }, (_, i) => html`<div style="flex:none;block-size:40px">${i}</div>`)}
      </lr-chat-viewport>
    </div>`);
  const el = parent.querySelector<LyraChatViewport>('lr-chat-viewport')!;
  await el.updateComplete;
  await twoFrames();
  const view = el.shadowRoot!.querySelector<HTMLElement>('[part="scroll"]')!;
  const rows = [...el.querySelectorAll('div')];
  return { el, view, rows };
}

for (const scale of [1, 0.5, 1.5]) {
  it(`centres the unread marker and scrolls to the gap at scale ${scale}`, async () => {
    const { el, view, rows } = await transcript(scale);
    el.unreadStartIndex = 12;
    await el.updateComplete;
    expect(el.scrollToUnread({ behavior: 'auto' })).to.equal(true);
    await el.updateComplete;
    const marker = el.shadowRoot!.querySelector('[part="unread-divider"]')!.getBoundingClientRect();
    const gap = (rows[11]!.getBoundingClientRect().bottom + rows[12]!.getBoundingClientRect().top) / 2;
    expect(marker.top + marker.height / 2).to.be.closeTo(gap, 1);
    expect(gap).to.be.closeTo(view.getBoundingClientRect().top, 1);
  });

  it(`aligns message edges and leaves visible messages in place at scale ${scale}`, async () => {
    const { el, view, rows } = await transcript(scale);
    const row = rows[10]!;
    for (const block of ['start', 'end'] as const) {
      expect(el.scrollToMessage(row, { block, behavior: 'auto' })).to.equal(true);
      const edge = block === 'start' ? 'top' : 'bottom';
      expect(row.getBoundingClientRect()[edge], block).to.be.closeTo(view.getBoundingClientRect()[edge], 1);
      const top = view.scrollTop;
      el.scrollToMessage(row, { block: 'nearest', behavior: 'auto' });
      expect(view.scrollTop, 'nearest').to.equal(top);
    }
  });

  it(`aligns distant messages in a fractional-height viewport at scale ${scale}`, async () => {
    const { el, view, rows } = await transcript(scale, 240.375, 120);
    for (const index of [100, 0]) {
      expect(el.scrollToMessage(index, { block: 'start', behavior: 'instant' })).to.equal(true);
      expect(rows[index]!.getBoundingClientRect().top, String(index)).to.be.closeTo(view.getBoundingClientRect().top, 1);
    }
  });

  it(`holds a reading row over a long prepend in a fractional-height viewport at scale ${scale}`, async () => {
    const { el, view, rows } = await transcript(scale, 240.375);
    const top = rows[0]!.getBoundingClientRect().top;
    const older = document.createElement('div');
    older.style.blockSize = '4800px';
    el.prepend(older);
    await waitUntil(() => view.scrollTop > 0, 'history moves the scroll offset');
    await twoFrames();
    expect(rows[0]!.getBoundingClientRect().top).to.be.closeTo(top, 1);
  });

  it(`holds the first reading row when earlier messages arrive at scale ${scale}`, async () => {
    const { el, view, rows } = await transcript(scale);
    const first = rows[0]!;
    const offset = () => first.getBoundingClientRect().top - view.getBoundingClientRect().top;
    const start = offset();
    expect(view.scrollTop).to.equal(0);
    const older = document.createElement('div');
    older.style.blockSize = '160px';
    el.prepend(older);
    await waitUntil(() => view.scrollTop > 0, 'history moves the scroll offset');
    await twoFrames();
    expect(offset()).to.be.closeTo(start, 1);
  });

  it(`preserves the reader's scroll as earlier messages arrive at scale ${scale}`, async () => {
    const { el, view, rows } = await transcript(scale);
    const offset = () => rows[0]!.getBoundingClientRect().top - view.getBoundingClientRect().top;
    const start = offset();
    const older = document.createElement('div');
    older.style.blockSize = '160px';
    el.prepend(older);
    view.dispatchEvent(new WheelEvent('wheel', { bubbles: true, composed: true }));
    view.scrollTop = 24;
    await waitUntil(() => view.scrollTop > 24, 'history adds to the reader’s own scroll');
    await twoFrames();
    expect(offset()).to.be.closeTo(start - 24 * scale, 1);
  });
}
