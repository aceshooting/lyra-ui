import { expect, fixture, html, nextFrame } from '@open-wc/testing';
import '../../lr-table.js';
import type { LyraTable } from '../../lr-table.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

interface Row { id: string; name: string }
const rows = (count: number): Row[] => Array.from({ length: count }, (_, index) => ({ id: `r${index}`, name: `Row ${index}` }));

async function mount() {
  const box = await fixture<HTMLDivElement>(html`<div><div id="plain">Results</div><div id="off" inert>Unavailable</div>
    <lr-table aria-label="Rows" has-more .rowKey=${(row: Row) => row.id} .columns=${[{ key: 'name', label: 'Name', cell: (row: Row) => row.name }]} .rows=${rows(2)}></lr-table></div>`);
  const table = box.querySelector('lr-table') as unknown as LyraTable<Row>;
  await table.updateComplete;
  await focusByKeyboard(table.shadowRoot!.querySelector<HTMLElement>('[part="more-button"]')!);
  return { box, table, target: (id: string) => box.querySelector<HTMLElement>(`#${id}`)! };
}
async function finish(table: LyraTable<Row>): Promise<void> {
  table.rows = rows(4);
  table.hasMore = false;
  await table.updateComplete;
  await nextFrame();
}

describe('lr-table focus after the last page', () => {
  it('makes a plain page element focusable when it is the requested target', async () => {
    const { table, target } = await mount();
    table.moreFocusTarget = target('plain');
    await finish(table);
    expect(document.activeElement?.id).to.equal('plain');
    expect(target('plain').tabIndex).to.equal(-1);
  });

  it('focuses the first new row when the requested target cannot take focus', async () => {
    const { table, target } = await mount();
    table.moreFocusTarget = target('off');
    await finish(table);
    expect((table.shadowRoot!.activeElement as HTMLElement | null)?.textContent).to.include('Row 2');
  });

  it('leaves focus on the page when the whole table became inert, and stays operable afterwards', async () => {
    const { box, table, target } = await mount();
    table.moreFocusTarget = target('off');
    box.inert = true;
    await finish(table);
    expect(table.shadowRoot!.activeElement === null).to.equal(true);
    box.inert = false;
    const stop = table.shadowRoot!.querySelector<HTMLElement>('tbody tr[tabindex="0"]')!;
    await focusByKeyboard(stop);
    expect(table.shadowRoot!.activeElement === stop).to.equal(true);
  });
});
