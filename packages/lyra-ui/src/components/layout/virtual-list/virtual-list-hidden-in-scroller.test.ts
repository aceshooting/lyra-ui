import { expect, fixture, html, nextFrame } from '@open-wc/testing';
import '../../lr-virtual-list.js';
import type { LyraVirtualList } from '../../lr-virtual-list.js';

const rows = (count: number): number[] => Array.from({ length: count }, (_, index) => index);
const frames = async (count: number): Promise<void> => {
  for (let index = 0; index < count; index += 1) await nextFrame();
};

for (const rowHeight of [40, 'auto'] as const) {
  describe(`a list hidden inside its visible outer scroller (${rowHeight} rows)`, () => {
    const mount = async (hidden = true, count = 200) => {
      const scroller = await fixture<HTMLElement>(html`<div style="height:200px;overflow:auto">
        <div style="height:200px"></div><div class="wrap" ?hidden=${hidden}></div><div style="height:480px"></div></div>`);
      const wrap = scroller.querySelector<HTMLElement>('.wrap')!;
      const el = document.createElement('lr-virtual-list') as LyraVirtualList;
      el.scrollElement = scroller;
      el.rowHeight = rowHeight;
      el.items = rows(count);
      el.renderItem = (item) => html`<div style="height:${rowHeight === 'auto' && Number(item) % 2 ? 70 : 40}px">${item}</div>`;
      wrap.append(el);
      await el.updateComplete;
      await frames(6);
      /** Distance of a row from the top of the scroller; `undefined` while it is not rendered. */
      const at = (index: number): number | undefined => {
        const row = el.renderedRows.find((entry) => entry.dataset['rowIndex'] === String(index));
        return row && row.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
      };
      const show = async (): Promise<void> => { wrap.hidden = false; await frames(14); };
      return { scroller, wrap, el, at, show };
    };

    for (const behavior of ['instant', 'smooth'] as const) {
      it(`leaves the scroller alone and carries out a ${behavior} jump once the list is shown`, async () => {
        const { scroller, el, at, show } = await mount();
        scroller.scrollTop = 50;
        await frames(2);
        el.scrollToIndex(100, { align: 'start', behavior });
        expect(scroller.scrollTop).to.equal(50);
        await frames(14);
        expect(scroller.scrollTop).to.equal(50);
        await show();
        expect(at(100)).to.be.closeTo(0, 1.5);
      });
    }

    it('carries out a jump made after a shown list was hidden, also a second time', async () => {
      const { wrap, el, at, show } = await mount(false);
      for (const index of [100, 30]) {
        wrap.hidden = true;
        await frames(3);
        el.scrollToIndex(index, { align: 'start', behavior: 'instant' });
        await frames(3);
        await show();
        expect(at(index)).to.be.closeTo(0, 1.5);
      }
    });

    it('carries out a jump when the list is hidden and shown again in the same task', async () => {
      const { wrap, el, at } = await mount(false);
      wrap.hidden = true;
      el.scrollToIndex(100, { align: 'start', behavior: 'instant' });
      wrap.hidden = false;
      await frames(14);
      expect(at(100)).to.be.closeTo(0, 1.5);
    });

    it('brings the active row into view once the list is shown', async () => {
      const { scroller, el, at, show } = await mount();
      el.activeItemId = 100;
      await frames(3);
      expect(scroller.scrollTop).to.equal(0);
      await show();
      expect(at(100)).to.be.within(-1.5, 200);
    });

    const orders: Record<string, { act: (el: LyraVirtualList, scroller: HTMLElement) => void; row?: number }> = {
      'a newer jump': { act: (el) => el.scrollToIndex(20, { align: 'start', behavior: 'instant' }), row: 20 },
      'data without that row': { act: (el) => { el.items = rows(50); } },
      'a reconnect': { act: (el) => { const parent = el.parentElement!; el.remove(); parent.append(el); } },
      'the wheel': { act: (_el, scroller) => { scroller.dispatchEvent(new WheelEvent('wheel', { deltaY: 0 })); } },
    };
    for (const [name, { act, row }] of Object.entries(orders)) {
      it(`${row === undefined ? 'drops the jump' : `shows row ${row}`} when ${name} follows`, async () => {
        const { scroller, el, at, show } = await mount();
        el.scrollToIndex(100, { align: 'start', behavior: 'instant' });
        await el.updateComplete;
        act(el, scroller);
        await frames(3);
        expect(scroller.scrollTop).to.equal(0);
        await show();
        if (row === undefined) expect(scroller.scrollTop).to.equal(0);
        else expect(at(row)).to.be.closeTo(0, 1.5);
      });
    }

    for (const anchor of ['none', 'auto']) for (const when of ['while it is hidden', 'just before it is shown', 'just after it is shown']) {
      it(`keeps a position that the application writes ${when} (overflow-anchor: ${anchor})`, async () => {
        const { scroller, wrap, el } = await mount();
        scroller.style.overflowAnchor = anchor;
        el.scrollToIndex(100, { align: 'start', behavior: 'instant' });
        await frames(3);
        if (when === 'just after it is shown') wrap.hidden = false;
        scroller.scrollTop = 150;
        expect(scroller.scrollTop).to.equal(150);
        if (when === 'while it is hidden') await frames(3);
        const after = scroller.lastElementChild!;
        const place = after.getBoundingClientRect().top;
        wrap.hidden = false;
        await frames(14);
        // Scroll anchoring can keep what follows the list in its place instead.
        if (anchor === 'none' || scroller.scrollTop === 150) expect(scroller.scrollTop).to.equal(150);
        else expect(after.getBoundingClientRect().top).to.be.closeTo(place, 1.5);
      });
    }

    it('carries out the jump when scroll anchoring has moved the scroller', async () => {
      const { scroller, el, at, show } = await mount();
      scroller.scrollTop = 240;
      await frames(3);
      el.scrollToIndex(100, { align: 'start', behavior: 'instant' });
      await frames(3);
      await show();
      expect(at(100)).to.be.closeTo(0, 1.5);
    });

    it('does not move the scroller when it is shown without a jump, or again after one', async () => {
      const { scroller, wrap, el, show } = await mount();
      await show();
      expect(scroller.scrollTop).to.equal(0);
      wrap.hidden = true;
      el.scrollToIndex(100, { align: 'start', behavior: 'instant' });
      await show();
      scroller.scrollTop = 0;
      await frames(3);
      wrap.hidden = true;
      await frames(3);
      await show();
      expect(scroller.scrollTop).to.equal(0);
    });
  });
}
