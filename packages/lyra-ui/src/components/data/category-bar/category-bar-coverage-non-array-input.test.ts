import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-category-bar.js';
import type { LyraCategoryBar, LyraCategoryBarMarker } from '../../lr-category-bar.js';

const count = (el: LyraCategoryBar, part: string): number => el.shadowRoot!.querySelectorAll(`[part~="${part}"]`).length;

describe('<lr-category-bar> non-array caller values', () => {
  it('draws no ranges or comparison markers for non-array values and markers', async () => {
    const el = await fixture<LyraCategoryBar>(html`<lr-category-bar label="Latency"
      .values=${[40, 30, 30]} .markers=${[{ value: 50, label: 'Target' }]}></lr-category-bar>`);
    expect(count(el, 'range')).to.equal(3);
    expect(count(el, 'marker')).to.be.greaterThan(0);

    el.markers = { value: 50, label: 'Target' } as unknown as LyraCategoryBarMarker[];
    await el.updateComplete;
    expect(count(el, 'range')).to.equal(3);
    expect(count(el, 'marker')).to.equal(0);

    el.values = { 0: 40, length: 1 } as unknown as number[];
    await el.updateComplete;
    expect(count(el, 'range')).to.equal(0);
    await expect(el).shadowDom.to.be.accessible();
  });
});
