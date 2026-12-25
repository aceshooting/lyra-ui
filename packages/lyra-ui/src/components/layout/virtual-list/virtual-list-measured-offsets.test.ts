import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-virtual-list.js';
import type { LyraVirtualList } from '../../lr-virtual-list.js';

interface Seams {
  indexedOffsetForIndex(index: number): number;
  identityAt(index: number): string;
  groupResizeObserver: ResizeObserver | undefined;
}

describe('lr-virtual-list offsets at extreme indexes', () => {
  it('scales by the row height and saturates instead of overflowing', async () => {
    const el = await fixture<LyraVirtualList>(html`
      <lr-virtual-list style="height: 120px" .items=${{ length: 1000, itemAt: (index: number) => index }} row-height="20"
        .renderItem=${(item: unknown) => html`<span>${String(item)}</span>`}></lr-virtual-list>`);
    await el.updateComplete;
    const seam = el as unknown as Seams;
    const height = seam.indexedOffsetForIndex(1);
    expect(height).to.be.greaterThan(0);
    expect(seam.indexedOffsetForIndex(10)).to.equal(height * 10);
    expect(seam.indexedOffsetForIndex(Number.MAX_VALUE)).to.equal(Number.MAX_VALUE);
  });

  it('gives every unkeyed row its own identity', async () => {
    const el = await fixture<LyraVirtualList>(html`
      <lr-virtual-list style="height: 120px" .items=${['a', 'a', 'b']}
        .renderItem=${(item: unknown) => html`<span>${String(item)}</span>`}></lr-virtual-list>`);
    await el.updateComplete;
    const seam = el as unknown as Seams;
    expect(new Set([0, 1, 2].map((index) => seam.identityAt(index))).size).to.equal(3);
  });

  it('stops watching its group markers through a replaced observer when it leaves the page', async () => {
    const el = await fixture<LyraVirtualList>(html`
      <lr-virtual-list style="height: 120px" .items=${['a', 'b']} .groups=${[{ index: 0, label: 'Group' }]}
        .renderItem=${(item: unknown) => html`<span>${String(item)}</span>`}></lr-virtual-list>`);
    await el.updateComplete;
    let stopped = 0;
    const observer = { observe() {}, unobserve() { stopped++; }, disconnect() { stopped++; } } as ResizeObserver;
    (el as unknown as Seams).groupResizeObserver = observer;
    expect((el as unknown as Seams).groupResizeObserver === observer).to.equal(true);
    el.remove();
    expect(stopped).to.be.greaterThan(0);
  });
});
