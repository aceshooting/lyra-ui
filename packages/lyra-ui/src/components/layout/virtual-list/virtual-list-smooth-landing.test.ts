import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import type { LyraVirtualList } from '../../lr-virtual-list.js';
import '../../lr-virtual-list.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';

beforeEach(async () => { await setReducedMotion('no-preference'); });
afterEach(async () => { await setReducedMotion('no-preference'); });

for (const [height, external, align, otherHeight = height, firstHeight = otherHeight] of [
  [22, true, 'end'], [96, false, 'auto'], [96, false, 'start'],
  [96, false, 'end', 48], [22, true, 'auto', 96], [96, true, 'end', 22],
  [96, false, 'auto', 48, 48.25],
] as const) {
  it(`places a ${height}px row among ${otherHeight}px rows on the first frame after a large smooth step with ${align} alignment`, async () => {
    // At 192px, four 48px estimates also make the fourth row from the end a start-aligned target.
    const target = align === 'start' ? 396 : 399;
    const outer = await fixture<HTMLDivElement>(html`<div style="height:192px;overflow:auto"></div>`);
    const list = document.createElement('lr-virtual-list') as LyraVirtualList;
    list.style.setProperty('--lr-virtual-list-height', '192px');
    list.items = Array.from({ length: 400 }, (_, index) => index);
    const heightAt = (index: number) => index === 0 ? firstHeight : index === target ? height : otherHeight;
    list.renderItem = (item, index) => html`<div style="height:${heightAt(index)}px">${item}</div>`;
    if (external) list.scrollElement = outer;
    outer.append(list);
    await waitUntil(() => list.renderedRows.length > 0 &&
      list.offsetForIndex(list.renderedRows.length) === firstHeight + otherHeight * (list.renderedRows.length - 1));
    const scroller = external ? outer : list.scrollContainer!;
    const distance = (box: DOMRect) => {
      const top = scroller.getBoundingClientRect().top;
      return align === 'start' ? box.top - top : box.bottom - top - scroller.clientHeight;
    };
    const row = (index: number) => list.renderedRows.find(el => el.dataset['rowIndex'] === String(index));
    let first: { distance: number; gap: number } | undefined;
    list.addEventListener('lr-visible-range-change', () => {
      const item = row(target);
      if (first || !item) return;
      const box = item.getBoundingClientRect();
      first = { distance: distance(box), gap: box.top - row(target - 1)!.getBoundingClientRect().bottom };
    });
    // Model one native step from beyond overscan to the destination, before the final rows were measured.
    const scrollTo = scroller.scrollTo.bind(scroller);
    let step = 0;
    scroller.scrollTo = ((options: ScrollToOptions) => {
      if (options.behavior !== 'smooth') return scrollTo(options);
      Reflect.deleteProperty(scroller, 'scrollTo');
      // A full jump in less than 77ms would be treated as the page taking over the scroll.
      step = window.setTimeout(() => scrollTo({ top: options.top!, behavior: 'instant' }), 95);
    }) as typeof scroller.scrollTo;
    try {
      // A busy page can delay the simulated step. Measure from the scroll itself.
      const moved = oneEvent(scroller, 'scroll');
      list.scrollToIndex(target, { align, behavior: 'smooth' });
      await moved;
      await waitUntil(() => first !== undefined && list.offsetForIndex(target + 1) - list.offsetForIndex(target) === height);
      expect(first!.distance, 'edge on arrival').to.be.closeTo(0, 1.5);
      expect(first!.gap, 'at most one row estimate between neighbors').to.be.at.most(27);
      if (align !== 'start') expect(first!.gap, 'end rows meet without overlap').to.be.closeTo(0, 1.5);
      expect(distance(row(target)!.getBoundingClientRect()), 'edge after measurement').to.be.closeTo(0, 1.5);
    } finally {
      window.clearTimeout(step);
      Reflect.deleteProperty(scroller, 'scrollTo');
    }
  });
}
