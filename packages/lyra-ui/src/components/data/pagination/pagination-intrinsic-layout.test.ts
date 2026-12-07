import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-pagination.js';
import type { LyraPagination } from '../../lr-pagination.js';

for (const layout of ['end-aligned grid', 'inline-block', 'fit-content', 'inflexible flex item']) {
  it(`sizes the pagination row to its content in a ${layout} layout and wraps within a narrow allocation`, async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="inline-size: 90rem">
        <lr-pagination total="80" page-size="10" page="3" with-summary></lr-pagination>
      </div>
    `);
    const host = wrapper.querySelector<LyraPagination>('lr-pagination')!;
    if (layout === 'end-aligned grid') {
      wrapper.style.display = 'grid';
      host.style.justifySelf = 'end';
    } else if (layout === 'inline-block') {
      host.style.display = 'inline-block';
    } else if (layout === 'fit-content') {
      host.style.inlineSize = 'fit-content';
    } else {
      wrapper.style.display = 'flex';
      host.style.flex = 'none';
    }
    await host.updateComplete;
    const root = host.shadowRoot!;
    const summary = root.querySelector<HTMLElement>('[part="summary"]')!;
    const controls = root.querySelector<HTMLElement>('[part="controls"]')!;
    const base = root.querySelector<HTMLElement>('[part~="base"]')!;
    const assertOneRow = () => {
      const row = summary.getBoundingClientRect();
      const bounds = [...controls.querySelectorAll('button')].map(button => button.getBoundingClientRect());
      expect(bounds.length).to.be.greaterThan(2);
      for (const button of bounds) {
        expect(button.top).to.be.lessThan(row.bottom);
        expect(button.bottom).to.be.greaterThan(row.top);
      }
    };
    assertOneRow();
    const initialWidth = host.getBoundingClientRect().width;
    host.itemLabel = 'published research articles';
    host.total = 100_000;
    host.page = 3_000;
    await host.updateComplete;
    assertOneRow();
    expect(host.getBoundingClientRect().width).to.be.greaterThan(initialWidth);
    wrapper.style.inlineSize = '18rem';
    expect(host.getBoundingClientRect().width).to.be.at.most(wrapper.clientWidth + 1);
    expect(base.scrollWidth).to.be.at.most(base.clientWidth + 1);
    expect(controls.getBoundingClientRect().top).to.be.at.least(summary.getBoundingClientRect().bottom);
  });
}
