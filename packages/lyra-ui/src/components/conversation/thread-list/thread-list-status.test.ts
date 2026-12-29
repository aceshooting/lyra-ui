import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-thread-list.js';
import type { LyraChatThread, LyraThreadList } from './thread-list.class.js';

const threads: LyraChatThread[] = [
  { id: 'plain', title: 'Plain' },
  { id: 'busy', title: 'Busy', status: 'running', statusLabel: 'Compiling', elapsed: 65_000 },
];
const fields = (list: LyraThreadList, id: string) => {
  const row = list.itemElement(id)!;
  return [row.status, row.statusLabel, row.elapsed, row.shadowRoot!.querySelector('[part="status"]') !== null];
};

for (const provider of [false, true]) {
  it(`hands the status fields to the row (${provider ? 'data source' : 'threads'})`, async () => {
    const list = await fixture<LyraThreadList>(html`<lr-thread-list
      grouping="none"
      style="block-size: 300px"
      .threads=${provider ? [] : threads}
      .dataSource=${provider ? {
        revision: 1,
        query: async () => ({ total: 2, rows: threads.map((value, order) => ({ key: value.id, order, value })) }),
        lookup: async () => [],
        locate: async () => null,
      } : undefined}
    ></lr-thread-list>`);
    await waitUntil(() => list.itemElement('busy') !== null, 'the rows rendered');
    expect(fields(list, 'plain')).to.deep.equal(['idle', '', undefined, false]);
    expect(fields(list, 'busy')).to.deep.equal(['running', 'Compiling', 65_000, true]);
  });
}

it('updates and clears a row status, ignores foreign values, and styles the exported part', async () => {
  const list = await fixture<LyraThreadList>(html`<lr-thread-list class="themed-status" grouping="none" style="block-size: 300px" .threads=${threads}></lr-thread-list>`);
  await waitUntil(() => list.itemElement('busy') !== null, 'the rows rendered');
  const style = document.createElement('style');
  style.textContent = '.themed-status::part(row-item-status) { letter-spacing: 7px; }';
  document.head.append(style);
  try {
    const status = list.itemElement('busy')!.shadowRoot!.querySelector('[part="status"]')!;
    expect(getComputedStyle(status).letterSpacing).to.equal('7px');
  } finally {
    style.remove();
  }
  list.threads = [threads[0]!, { id: 'busy', title: 'Busy', status: 'nonsense', statusLabel: 4, elapsed: '9' } as unknown as LyraChatThread];
  await list.updateComplete;
  await waitUntil(() => fields(list, 'busy')[3] === false, 'the status is gone');
  expect(fields(list, 'busy').slice(1, 3)).to.deep.equal(['', undefined]);
});

it('draws the search divider from its token and keeps the present one while unset', async () => {
  const border = async (value: string) => {
    const list = await fixture<LyraThreadList>(html`<lr-thread-list searchable style=${value} .threads=${threads}></lr-thread-list>`);
    const { borderBlockEndWidth, borderBlockEndStyle, borderBlockEndColor } = getComputedStyle(list.shadowRoot!.querySelector('[part="search"]')!);
    return [borderBlockEndWidth, borderBlockEndStyle, borderBlockEndColor];
  };
  const probe = await fixture(html`<lr-thread-list></lr-thread-list>`);
  const expected = document.createElement('div');
  expected.style.borderBlockEnd = `${getComputedStyle(probe).getPropertyValue('--lr-border-width-thin')} solid ${getComputedStyle(probe).getPropertyValue('--lr-color-border-subtle')}`;
  document.body.append(expected);
  try {
    const { borderBlockEndWidth, borderBlockEndStyle, borderBlockEndColor } = getComputedStyle(expected);
    expect(await border('')).to.deep.equal([borderBlockEndWidth, borderBlockEndStyle, borderBlockEndColor]);
  } finally {
    expected.remove();
  }
  expect((await border('--lr-thread-list-search-border-block-end: 3px dashed rgb(1, 2, 3)'))).to.deep.equal(['3px', 'dashed', 'rgb(1, 2, 3)']);
  expect((await border('--lr-thread-list-search-border-block-end: none'))[0]).to.equal('0px');
});
