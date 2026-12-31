import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { LyraTable } from '@aceshooting/lyra-ui/components/lr-table.js';
import { dashboardCatalog } from '../../src/catalog.js';
import { LyraGenViewElement } from '../../src/gen-view.js';
import type { JsonObject, LyraGenNode, LyraGenView } from '../../src/types.js';

const catalog = dashboardCatalog();
const view = (root: LyraGenNode, revision = 0): LyraGenView => ({ version: '1', surfaceId: 'table-roles', revision, catalog: { id: catalog.id, version: catalog.version }, root });
const rows: JsonObject[] = [{ c0: 'Alpha', c1: 3 }, { c0: 'Beta', c1: 9 }, { c0: 'Gamma', c1: 5 }];
const columns: JsonObject[] = [{ key: 'c0', label: 'Host', sortable: true, align: 'end', priority: 'low' }, { key: 'c1', label: 'Load', sortable: true }];
const board = (tableProps: JsonObject): LyraGenNode => ({ id: 'page', type: 'stack', children: [
  { id: 'filter', type: 'input', props: { label: 'Filter', name: 'filter', value: '' }, bindings: { value: '/filter' } },
  { id: 'hosts', type: 'table', props: { caption: 'Hosts', columns, rows, ...tableProps } },
] });
const names = (table: LyraTable): (string | undefined)[] => [...table.shadowRoot!.querySelectorAll('tbody tr')].map(row => row.querySelector('td')?.textContent?.trim());
const mounted = async (document: LyraGenView): Promise<LyraGenViewElement> => {
  const host = (await fixture<HTMLElement>(html`<section><lr-gen-view .catalog=${catalog} .document=${document}></lr-gen-view></section>`)).querySelector<LyraGenViewElement>('lr-gen-view')!;
  await waitUntil(() => host.status === 'ready', 'View ready', { timeout: 5000 });
  return host;
};

describe('generated table roles', () => {
  it('keeps short words whole in a table that is wider than its place', async () => {
    const host = await mounted(view(board({ caption: 'Plans',
      columns: [{ key: 'c0', label: 'Plan' }, { key: 'c1', label: 'Clients', align: 'end' }, { key: 'c2', label: 'Current revenue', align: 'end' }],
      rows: [{ c0: 'Enterprise', c1: 128, c2: 1234567.89 }, { c0: 'Premium', c1: 64, c2: 234567.89 }] })));
    host.parentElement!.style.inlineSize = '200px';
    const table = host.elementForNode('hosts') as LyraTable;
    await waitUntil(() => table.shadowRoot?.querySelector('tbody td') != null);
    await table.updateComplete;
    const cell = table.shadowRoot!.querySelector('tbody td')!;
    const text = document.createRange();
    text.selectNodeContents(cell);
    // One line box: a word broken in the middle has two.
    expect(new Set([...text.getClientRects()].filter(box => box.width > 0).map(box => Math.round(box.top))).size).to.equal(1);
    expect(host.getBoundingClientRect().width).to.be.at.most(200);
  });

  it('renders the initial sort, column align and priority, and lets the reader keep a later sort across renders', async () => {
    const host = await mounted(view(board({ sortKey: 'c1', sortDir: 'desc' })));
    const table = host.elementForNode('hosts') as LyraTable;
    await waitUntil(() => table.shadowRoot?.querySelector('tbody tr') != null);
    expect(names(table)).to.deep.equal(['Beta', 'Gamma', 'Alpha']);
    expect(table.shadowRoot!.querySelector('tbody td[data-col-key="c0"]')?.getAttribute('data-align')).to.equal('end');
    // The reader sorts another column, then an unrelated state change re-renders the view.
    table.sortKey = 'c0';
    table.sortDir = 'asc';
    await table.updateComplete;
    const input = host.elementForNode('filter') as HTMLElement & { value: string; updateComplete: Promise<boolean> };
    input.value = 'x';
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await host.updateComplete;
    // wait-reason: the reader's sort must survive; nothing to poll for, so give a stray reset time to land.
    await new Promise(resolve => setTimeout(resolve, 100));
    expect([table.sortKey, table.sortDir]).to.deep.equal(['c0', 'asc']);
    // A new authored sort replaces it.
    host.document = view(board({ sortKey: 'c1', sortDir: 'asc' }), 1);
    await waitUntil(() => table.sortKey === 'c1' && table.sortDir === 'asc', 'Authored sort applied');
    expect(names(table)).to.deep.equal(['Alpha', 'Gamma', 'Beta']);
  });

  it('takes the reader\'s sort back when a revision removes half of the authored one', async () => {
    const host = await mounted(view(board({ sortKey: 'c0', sortDir: 'desc' })));
    const table = host.elementForNode('hosts') as LyraTable;
    table.sortKey = 'c1';
    host.document = view(board({ sortKey: 'c0' }), 1);
    await host.whenSettled();
    expect([table.sortKey, table.sortDir]).to.deep.equal(['c0', 'asc']);
  });

  it('uses the default direction when the author changes only the sort key', async () => {
    const host = await mounted(view(board({ sortKey: 'c1' })));
    const table = host.elementForNode('hosts') as LyraTable;
    await table.updateComplete;
    table.shadowRoot!.querySelector<HTMLElement>('th[data-col-key="c1"]')!.click();
    await table.updateComplete;
    expect(table.sortDir).to.equal('desc');
    host.document = view(board({ sortKey: 'c0' }), 1);
    await host.whenSettled();
    await table.updateComplete;
    expect([table.sortKey, table.sortDir]).to.deep.equal(['c0', 'asc']);
    expect(names(table)).to.deep.equal(['Alpha', 'Beta', 'Gamma']);
  });

  it('shows the authored empty and error text, and the built-in text when none is given', async () => {
    const host = await mounted(view(board({ rows: [], emptyHeading: 'No hosts yet', emptyDescription: 'Add a host to see it here.' })));
    const table = host.elementForNode('hosts') as LyraTable;
    await waitUntil(() => table.shadowRoot?.querySelector('[part~="empty"]') != null);
    expect(table.shadowRoot!.querySelector('[part~="empty"]')!.shadowRoot!.textContent).to.include('No hosts yet');
    expect(table.shadowRoot!.querySelector('[part~="empty"]')!.shadowRoot!.textContent).to.include('Add a host to see it here.');
    host.document = view(board({ rows: [], error: true, errorHeading: 'Hosts unavailable', errorDescription: 'Try again in a minute.' }), 1);
    await waitUntil(() => table.shadowRoot?.querySelector('[part~="error"]') != null);
    const text = table.shadowRoot!.querySelector('[part~="error"]')!.shadowRoot!.textContent!;
    expect(text).to.include('Hosts unavailable');
    expect(text).to.include('Try again in a minute.');
  });

  it('renders a data-grid initial sort the reader can change', async () => {
    const grid = (props: JsonObject): LyraGenNode => ({ id: 'orders', type: 'data-grid', props: { label: 'Orders', columns: [{ field: 'c0', label: 'Host', sortable: true }, { field: 'c1', label: 'Load', sortable: true }], data: rows, ...props } });
    const host = await mounted(view(grid({ sortKey: 'c1', sortDir: 'desc' })));
    const element = host.elementForNode('orders') as HTMLElement & { sort: readonly { id: string; desc: boolean }[]; updateComplete: Promise<boolean> };
    await element.updateComplete;
    expect(element.sort).to.deep.equal([{ id: 'c1', desc: true }]);
    element.sort = [{ id: 'c0', desc: false }];
    host.document = view(grid({ sortKey: 'c1', sortDir: 'desc', paginate: true }), 1);
    await host.updateComplete;
    // wait-reason: the reader's sort must survive; nothing to poll for, so give a stray reset time to land.
    await new Promise(resolve => setTimeout(resolve, 100));
    expect(element.sort).to.deep.equal([{ id: 'c0', desc: false }]);
  });
});
