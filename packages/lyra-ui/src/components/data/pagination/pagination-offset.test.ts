import { expect, fixture, html, oneEvent } from '@open-wc/testing';
import '../../lr-pagination.js';
import type { LyraPagination } from '../../lr-pagination.js';

const pageButton = (el: LyraPagination, page: number) =>
  Array.from(el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="page"]')).find((b) => b.textContent?.trim() === String(page))!;

describe('lr-pagination offset', () => {
  it('reports the zero-based offset with every page and page-size proposal', async () => {
    const el = await fixture<LyraPagination>(html`<lr-pagination total="200" page-size="20" .pageSizeOptions=${[20, 50]}></lr-pagination>`);
    const before = oneEvent(el, 'lr-before-page-change');
    const change = oneEvent(el, 'lr-page-change');
    pageButton(el, 3).click();
    expect({ ...(await before).detail }).to.deep.equal({ page: 3, pageSize: 20, offset: 40 });
    expect({ ...(await change).detail }).to.deep.equal({ page: 3, pageSize: 20, offset: 40 });
    el.page = 4;
    await el.updateComplete;
    const select = el.shadowRoot!.querySelector<HTMLSelectElement>('[part~="page-size"]')!;
    const sized = oneEvent(el, 'lr-page-size-change');
    select.value = '50';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    expect({ ...(await sized).detail }).to.deep.equal({ page: 2, pageSize: 50, offset: 50 });
  });

  it('derives the page from an offset attribute, flooring a non-multiple', async () => {
    const el = await fixture<LyraPagination>(html`<lr-pagination total="200" page-size="20" offset="40"></lr-pagination>`);
    expect(el.page).to.equal(3);
    expect(el.getAttribute('page')).to.equal('3');
    expect(pageButton(el, 3).getAttribute('aria-current')).to.equal('page');
    el.offset = 59;
    await el.updateComplete;
    expect(el.page).to.equal(3);
    el.offset = 60;
    await el.updateComplete;
    expect(el.page).to.equal(4);
    el.pageSize = 50;
    await el.updateComplete;
    expect(el.page).to.equal(2);
  });

  it('lets page win in the same update and ignores negative or non-finite offsets', async () => {
    const el = await fixture<LyraPagination>(html`<lr-pagination total="200" page-size="20" page="5" offset="40"></lr-pagination>`);
    expect(el.page).to.equal(5);
    el.offset = 100;
    el.page = 2;
    await el.updateComplete;
    expect(el.page).to.equal(2);
    for (const bad of [-20, Number.NaN, Number.POSITIVE_INFINITY]) {
      el.offset = bad;
      await el.updateComplete;
      expect(el.offset).to.equal(undefined);
      expect(el.page).to.equal(2);
    }
    el.setAttribute('offset', '');
    await el.updateComplete;
    expect(el.offset).to.equal(undefined);
    el.pageSize = 0;
    el.offset = 40;
    await el.updateComplete;
    expect(el.page).to.equal(2);
  });

  it('keeps a page written on its own when only pageSize changes afterwards', async () => {
    const el = await fixture<LyraPagination>(html`<lr-pagination total="200" page-size="20" offset="0"></lr-pagination>`);
    el.page = 4;
    await el.updateComplete;
    el.pageSize = 25;
    await el.updateComplete;
    expect(el.page, 'the stale offset no longer drives the page').to.equal(4);
    el.offset = 100;
    await el.updateComplete;
    expect(el.page).to.equal(5);
  });

  it('leaves page alone while offset is unset', async () => {
    const el = await fixture<LyraPagination>(html`<lr-pagination total="200" page-size="20" page="4"></lr-pagination>`);
    el.pageSize = 50;
    await el.updateComplete;
    expect(el.offset).to.equal(undefined);
    expect(el.page).to.equal(4);
  });

  it('carries page, pageSize and offset on every lr-page-change path: numbered, prev/next, page jump', async () => {
    const el = await fixture<LyraPagination>(html`<lr-pagination total="200" page-size="20" page="3"></lr-pagination>`);
    const seen: Array<Record<string, number>> = [];
    el.addEventListener('lr-page-change', (event) => seen.push({ ...(event as CustomEvent).detail }));
    el.shadowRoot!.querySelector<HTMLElement>('[part~="next-button"]')!.click();
    el.shadowRoot!.querySelector<HTMLElement>('[part~="previous-button"]')!.click();
    pageButton(el, 5).click();
    const compact = await fixture<LyraPagination>(html`<lr-pagination format="compact" total="200" page-size="20"></lr-pagination>`);
    compact.addEventListener('lr-page-change', (event) => seen.push({ ...(event as CustomEvent).detail }));
    const input = compact.shadowRoot!.querySelector<HTMLInputElement>('[part~="page-input"]')!;
    input.value = '7';
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true }));
    expect(seen).to.deep.equal([
      { page: 4, pageSize: 20, offset: 60 },
      { page: 2, pageSize: 20, offset: 20 },
      { page: 5, pageSize: 20, offset: 80 },
      { page: 7, pageSize: 20, offset: 120 },
    ]);
  });
});

describe('lr-pagination page and offset in one step', () => {
  const pager = () => fixture<LyraPagination>(html`<lr-pagination total="200" page-size="10" page="3"></lr-pagination>`);

  it('lets page win, also with the value it already has', async () => {
    const el = await pager();
    el.page = 3;
    el.offset = 80;
    await el.updateComplete;
    expect(el.page).to.equal(3);
    el.offset = 80;
    await el.updateComplete;
    expect(el.page).to.equal(9);
  });

  it('forgets an unchanged page write after its own update', async () => {
    const el = await pager();
    el.page = 3;
    await el.updateComplete;
    el.offset = 80;
    await el.updateComplete;
    expect(el.page).to.equal(9);
  });

  for (const [name, attributes, write, expected] of [
    ['the marker first', 'data-generated-page="9" page="9"', undefined, 5],
    ['the page first', 'page="9" data-generated-page="9"', undefined, 5],
    ['a later property write', 'data-generated-page="9" page="9"', (el: LyraPagination) => { el.page = 9; }, 9],
    ['a later attribute write', 'page="9" data-generated-page="9"', (el: LyraPagination) => {
      el.removeAttribute('page');
      el.setAttribute('page', '9');
    }, 9],
    ['no marker', 'page="9"', undefined, 9],
  ] as const) {
    for (const order of ['before', 'after'] as const) {
      it(`reads server markup with ${name}, defined ${order} it is parsed`, async () => {
        const host = await fixture<HTMLDivElement & { setHTMLUnsafe(value: string): void }>(html`<div></div>`);
        const markup = `<lr-pagination total="200" page-size="10" offset="80" ${attributes}><template shadowrootmode="open"></template></lr-pagination>`;
        if (order === 'before') host.setHTMLUnsafe(markup);
        else {
          // Elements of an inert document upgrade once they are adopted.
          const parsed = document.implementation.createHTMLDocument('').body as HTMLElement & { setHTMLUnsafe(value: string): void };
          parsed.setHTMLUnsafe(markup);
          host.append(parsed.firstElementChild!);
        }
        const el = host.firstElementChild as LyraPagination;
        write?.(el);
        await el.updateComplete;
        expect([el.page, el.hasAttribute('data-generated-page')]).to.deep.equal([9, false]);
        el.pageSize = 20;
        await el.updateComplete;
        expect(el.page).to.equal(expected);
      });
    }
  }

  for (const [explicit, expected] of [[true, 1], [false, 9]] as const) {
    it(`starts on page ${expected} ${explicit ? 'with' : 'without'} an explicit page 1 beside an offset`, async () => {
      const host = await fixture<HTMLDivElement>(html`<div></div>`);
      const el = document.createElement('lr-pagination');
      Object.assign(el, { total: 200, pageSize: 10, offset: 80 }, explicit ? { page: 1 } : {});
      host.append(el);
      await el.updateComplete;
      expect(el.page).to.equal(expected);
    });
  }
});
