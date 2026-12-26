import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraTable, TableColumn } from '../../lr-table.js';
import '../../lr-table.js';

interface Row { id: string; name: string }
const columns: TableColumn<Row>[] = [{ key: 'name', label: 'Name', cell: (row) => row.name }];
const rows: Row[] = [{ id: 'a', name: 'Ada' }, { id: 'b', name: 'Grace' }];

async function focusedRow(withoutHeaderRow: boolean): Promise<LyraTable<Row>> {
  const el = await fixture<LyraTable<Row>>(html`<lr-table aria-label="People" selection-mode="single"
    ?without-header-row=${withoutHeaderRow} .columns=${columns} .rows=${rows} .rowKey=${(row: Row) => row.id}></lr-table>`);
  await el.updateComplete;
  const row = el.shadowRoot!.querySelector<HTMLElement>('tbody tr[data-row-key]')!;
  await focusByKeyboard(row);
  expect(el.shadowRoot!.activeElement === row).to.equal(true);
  return el;
}
const active = (el: LyraTable<Row>): HTMLElement | null => el.shadowRoot!.activeElement as HTMLElement | null;

describe('lr-table focus when the focused row leaves', () => {
  it('moves to the next row, then to the header once a failed reload leaves no row', async () => {
    const el = await focusedRow(false);
    el.rows = rows.slice(1);
    await el.updateComplete;
    expect(active(el)?.textContent).to.contain('Grace');
    el.error = true;
    el.rows = [];
    await el.updateComplete;
    expect(active(el)?.localName).to.equal('th');
    expect(active(el)?.dataset['colKey']).to.equal('name');
  });

  it('stays on the grid when there is neither a row nor a header to take it', async () => {
    const el = await focusedRow(true);
    el.error = true;
    el.rows = [];
    await el.updateComplete;
    expect(active(el)?.getAttribute('role')).to.equal('grid');
    el.error = false;
    el.rows = rows;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('tbody tr[data-row-key][tabindex="0"]').length).to.equal(1);
  });
});

describe('lr-table resize while the columns change', () => {
  it('keeps a drag through a redefined column and ends it once the column stops being resizable', async () => {
    const column = (resizable: boolean): TableColumn<Row>[] => [{ ...columns[0]!, width: '120px', resizable }, { ...columns[0]!, key: 'id' }];
    const el = await fixture<LyraTable<Row>>(html`<lr-table aria-label="People"
      .columns=${column(true)} .rows=${rows} .rowKey=${(row: Row) => row.id}></lr-table>`);
    await el.updateComplete;
    const widths: number[] = [];
    el.addEventListener('lr-column-resize', (event) => widths.push((event as CustomEvent<{ width: number }>).detail.width));
    const handle = el.shadowRoot!.querySelector<HTMLElement>('[part="resize-handle"]')!;
    handle.setPointerCapture = () => {};
    handle.releasePointerCapture = () => {};
    handle.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 4, isPrimary: true, clientX: 100 }));
    const move = (clientX: number): void => {
      window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 4, isPrimary: true, buttons: 1, clientX }));
    };
    move(120);
    el.columns = column(true);
    await el.updateComplete;
    move(140);
    expect(widths.length).to.equal(2);
    expect(widths[1]! - widths[0]!).to.equal(20);
    el.columns = column(false);
    await el.updateComplete;
    move(180);
    expect(widths.length).to.equal(2);
    expect(el.shadowRoot!.querySelectorAll('[data-resizing]').length).to.equal(0);
  });
});

describe('lr-table focus when the last row goes', () => {
  const heading = (el: LyraTable<Row>): HTMLElement =>
    el.shadowRoot!.querySelector<HTMLElement & { shadowRoot: ShadowRoot }>('[part="empty"]')!.shadowRoot.querySelector<HTMLElement>('[part="heading"]')!;
  const deepActive = (): Element | null => {
    let active = document.activeElement;
    while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
    return active;
  };

  it('moves focus from a removed row to the empty state, and back to rows once they return', async () => {
    const el = await focusedRow(false);
    el.rows = [];
    await el.updateComplete;
    await waitUntil(() => deepActive() === heading(el), 'focus never reached the empty state');
    expect(heading(el).getAttribute('tabindex')).to.equal('-1');
    expect(heading(el).textContent).to.equal('No data');
    await expect(el).to.be.accessible();
    el.rows = rows;
    await el.updateComplete;
    expect([...el.shadowRoot!.querySelectorAll('tbody tr[data-row-key][tabindex="0"]')].length).to.equal(1);
    await focusByKeyboard(el.shadowRoot!.querySelector<HTMLElement>('tbody tr[data-row-key][tabindex="0"]')!);
    expect(active(el)?.textContent).to.contain('Ada');
  });

  it('leaves focus elsewhere on the page where it is', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><button>Outside</button>
      <lr-table aria-label="People" .columns=${columns} .rows=${rows} .rowKey=${(row: Row) => row.id}></lr-table></div>`);
    const el = wrapper.querySelector<LyraTable<Row>>('lr-table')!;
    await el.updateComplete;
    const outside = wrapper.querySelector('button')!;
    await focusByKeyboard(outside);
    el.rows = [];
    await el.updateComplete;
    await el.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<unknown> }>('[part="empty"]')!.updateComplete;
    expect(document.activeElement === outside).to.equal(true);
    expect(heading(el).hasAttribute('tabindex')).to.equal(false);
  });

  it('resolves a selector moreFocusTarget inside a cross-realm iframe shadow root', async () => {
    const iframe = document.createElement('iframe');
    const loaded = new Promise<void>((resolve) => iframe.addEventListener('load', () => resolve(), { once: true }));
    document.body.append(iframe);
    await loaded;
    const frameDoc = iframe.contentDocument!;
    let el: LyraTable<Row> | undefined;
    try {
      const host = frameDoc.createElement('div');
      const shadow = host.attachShadow({ mode: 'open' });
      const destination = frameDoc.createElement('button');
      destination.id = 'after-more';
      destination.textContent = 'After';
      el = document.createElement('lr-table') as LyraTable<Row>;
      el.caption = 'People';
      el.columns = columns;
      el.rows = rows;
      el.rowKey = (row: Row) => row.id;
      el.hasMore = true;
      el.moreFocusTarget = '#after-more';
      shadow.append(destination, frameDoc.adoptNode(el));
      frameDoc.body.append(host);
      await el.updateComplete;

      const moreButton = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="more-button"]')!;
      moreButton.focus();
      expect(el.shadowRoot!.activeElement === moreButton).to.equal(true);

      el.hasMore = false;
      await el.updateComplete;
      expect(shadow.activeElement === destination, 'focus moves to the iframe shadow-root selector target').to.equal(true);
    } finally {
      el?.remove();
      iframe.remove();
    }
  });
});
