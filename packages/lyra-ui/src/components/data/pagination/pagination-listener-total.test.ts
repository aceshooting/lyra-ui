import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-pagination.js';
import type { LyraPagination } from '../../lr-pagination.js';

const button = (el: LyraPagination, part: string): HTMLButtonElement =>
  el.shadowRoot!.querySelector<HTMLButtonElement>(`[part~="${part}"]`)!;
const events = (el: LyraPagination): string[] => {
  const seen: string[] = [];
  for (const name of ['lr-before-page-change', 'lr-page-change', 'lr-activate']) el.addEventListener(name, () => seen.push(name));
  return seen;
};

it('drops a page request whose before-listener empties the collection', async () => {
  const el = await fixture<LyraPagination>(html`<lr-pagination total="50" page-size="10" format="compact"></lr-pagination>`);
  const seen = events(el);
  el.addEventListener('lr-before-page-change', () => { el.total = 0; }, { once: true });
  button(el, 'next-button').click();
  await el.updateComplete;
  expect(seen).to.deep.equal(['lr-before-page-change']);
  expect(el.totalPages).to.equal(0);
});

it('still reports an accepted request whose listener empties the collection', async () => {
  const el = await fixture<LyraPagination>(html`<lr-pagination total="50" page-size="10" format="compact"></lr-pagination>`);
  const seen = events(el);
  el.addEventListener('lr-page-change', () => { el.total = 0; }, { once: true });
  button(el, 'next-button').click();
  await el.updateComplete;
  expect(seen).to.deep.equal(['lr-before-page-change', 'lr-page-change', 'lr-activate']);
});

it('refuses the next page of an unknown total as soon as the caller withdraws it', async () => {
  const el = await fixture<LyraPagination>(html`<lr-pagination total="-1" page="3"></lr-pagination>`);
  const seen = events(el);
  const next = button(el, 'next-button');
  el.hasNext = false;
  next.click();
  expect(seen).to.deep.equal([]);
  await el.updateComplete;
  expect(next.disabled).to.equal(true);
});

it('drops a page-size request whose before-listener leaves no such page', async () => {
  const el = await fixture<LyraPagination>(html`<lr-pagination total="100" page="10" page-size="10" .pageSizeOptions=${[10, 20]}></lr-pagination>`);
  let accepted = 0;
  el.addEventListener('lr-page-size-change', () => { accepted++; });
  el.addEventListener('lr-before-page-size-change', () => { el.total = 5; }, { once: true });
  const select = el.shadowRoot!.querySelector<HTMLSelectElement>('[part~="page-size"]')!;
  const choose = (): void => {
    select.value = '20';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  };
  choose();
  expect([accepted, select.value]).to.deep.equal([0, '10']);
  await el.updateComplete;
  choose();
  expect(accepted).to.equal(1);
});
