import { html, ssrFixture } from '../wtr-ssr-fixture.js';
import { expect, oneEvent } from '@open-wc/testing';

interface PaginationHost extends HTMLElement {
  page: number;
  pageSize: number;
  total: number;
  updateComplete: Promise<boolean>;
}

describe('hydrated data', () => {
  it('lr-calendar hydrates a title-only header and follows an external month control', async () => {
    const calendar = await ssrFixture<HTMLElement & { updateComplete: Promise<boolean> }>(
      html`<lr-calendar without-navigation view="agenda" view-date="2026-07-01"></lr-calendar>`,
    );
    const root = calendar.shadowRoot!;
    expect(root.querySelectorAll('[part~="nav"]').length).to.equal(0);
    expect(root.querySelector('[part="title"]')!.textContent).to.equal('July 2026');
    calendar.setAttribute('view-date', '2026-08-01');
    calendar.removeAttribute('without-navigation');
    await calendar.updateComplete;
    expect(root.querySelector('[part="title"]')!.textContent).to.equal('August 2026');
    expect(root.querySelectorAll('[part~="nav"]').length).to.equal(2);
  });

  it('lr-pagination applies a property-bound total, keeps the server page and advances after hydration', async () => {
    const pagination = await ssrFixture<PaginationHost>(html`<lr-pagination page="3" page-size="10" .total=${95}></lr-pagination>`);
    expect(pagination.total).to.equal(95);
    expect(pagination.page).to.equal(3);
    const current = pagination.shadowRoot!.querySelector('[part~="page-current"]')!;
    expect(current.textContent!.trim()).to.equal('3');
    // Controlled: the hydrated control requests the next page, and the consumer applies it.
    const changed = oneEvent(pagination, 'lr-page-change');
    pagination.shadowRoot!.querySelector<HTMLElement>('[part~="next-button"]')!.click();
    const event = (await changed) as CustomEvent<{ page: number; pageSize: number; offset: number }>;
    expect(event.detail).to.deep.equal({ page: 4, pageSize: 10, offset: 30 });
    pagination.page = event.detail.page;
    await pagination.updateComplete;
    expect(pagination.page).to.equal(4);
    expect(pagination.shadowRoot!.querySelector('[part~="page-current"]')!.textContent!.trim()).to.equal('4');
  });

  it('lr-pagination keeps an offset in control unless the page was explicitly supplied', async () => {
    for (const [template, expected] of [
      [html`<lr-pagination total="200" page-size="10" offset="80"></lr-pagination>`, 5],
      [html`<lr-pagination total="200" page-size="10" .offset=${80}></lr-pagination>`, 5],
      [html`<lr-pagination total="200" page-size="10" offset="80" page="9"></lr-pagination>`, 9],
    ] as const) {
      const pager = await ssrFixture<PaginationHost>(template);
      expect(pager.page).to.equal(9);
      pager.pageSize = 20;
      await pager.updateComplete;
      expect(pager.page).to.equal(expected);
      expect(pager.shadowRoot!.querySelector('[part~="page-current"]')!.textContent!.trim()).to.equal(String(expected));
    }
  });

  it('lr-timeline hydrates nested lr-timeline-item hosts without replacing their server trees', async () => {
    const timeline = await ssrFixture(html`<lr-timeline>
      <lr-timeline-item>Order placed</lr-timeline-item>
      <lr-timeline-item>Shipped</lr-timeline-item>
    </lr-timeline>`);
    const base = timeline.shadowRoot!.querySelector('[part~="base"]')!;
    expect(base.getAttribute('role')).to.equal('list');
    expect(timeline.querySelectorAll('lr-timeline-item')).to.have.length(2);
  });
});
