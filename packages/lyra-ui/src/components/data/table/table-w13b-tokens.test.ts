import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-table.js';
import type { LyraTable, TableColumn } from '../../lr-table.js';
import { installTableTestHooks, type Row, columns, rows, priorityColumns } from '../../../../test/table.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
installTableTestHooks();

async function make(style: string, cols: TableColumn<Row>[] = columns, extra = '', width = ''): Promise<LyraTable<Row>> {
  const host = await fixture<HTMLElement>(html`<div style=${width}></div>`);
  host.innerHTML = `<lr-table aria-label="Rows" ${extra} style="${style}"></lr-table>`;
  const el = host.querySelector('lr-table') as LyraTable<Row>;
  el.columns = cols;
  el.rows = rows;
  el.rowKey = (r: Row) => r.id;
  await el.updateComplete;
  return el;
}
const cs = (el: LyraTable<Row>, selector: string) => getComputedStyle(el.shadowRoot!.querySelector(selector)!);

describe('lr-table header, group and button fill tokens', () => {
  it('paints --lr-table-header-bg on header cells, yielding to the sorted fill', async () => {
    const el = await make('--lr-table-header-bg: rgb(1, 2, 3); --lr-table-header-sorted-bg: rgb(4, 5, 6)', columns, 'sort-key="score"');
    expect(cs(el, '[part="header-cell"]:not([aria-sort="ascending"]):not([aria-sort="descending"])').backgroundColor).to.equal('rgb(1, 2, 3)');
    expect(cs(el, '[part="header-cell"][aria-sort="ascending"], [part="header-cell"][aria-sort="descending"]').backgroundColor).to.equal('rgb(4, 5, 6)');
  });

  it('themes sortable and ordinary headers without changing body typography', async () => {
    const el = await make('--lr-table-header-text-transform: uppercase; --lr-table-header-letter-spacing: 2px; --lr-table-sort-icon-color: rgb(10, 20, 30)', columns, 'sort-key="score" sort-indicators="all"');
    expect(cs(el, '[part="header-cell"]').textTransform).to.equal('uppercase');
    expect(cs(el, '[part="header-cell"]').letterSpacing).to.equal('2px');
    expect(cs(el, '[part~="sort-icon"]:not([part~="sort-icon-inactive"])').color).to.equal('rgb(10, 20, 30)');
    expect(cs(el, '[part~="sort-icon-inactive"]').color).to.equal('rgb(10, 20, 30)');
    expect(cs(el, '[part="cell"]').textTransform).to.equal('none');
  });

  it('paints --lr-table-group-bg on group cells', async () => {
    const el = await make('--lr-table-group-bg: rgb(7, 8, 9)');
    el.groupBy = (r) => (r.score > 2 ? 'Passing' : 'Needs review');
    await el.updateComplete;
    const group = el.shadowRoot!.querySelector('[part="group-cell"]');
    expect(group, 'group cell renders').to.exist;
    expect(getComputedStyle(group!).backgroundColor).to.equal('rgb(7, 8, 9)');
  });

  it('draws the header rule in --lr-table-header-border-color, leaving body rules alone', async () => {
    const el = await make('--lr-table-header-border-color: rgb(10, 20, 30); --lr-table-cell-border-color: rgb(40, 50, 60)');
    expect(cs(el, '[part="header-cell"]').borderBottomColor).to.equal('rgb(10, 20, 30)');
    expect(cs(el, '[part="cell"]').borderBottomColor).to.equal('rgb(40, 50, 60)');
    const fallback = await make('--lr-table-cell-border-color: rgb(40, 50, 60)');
    expect(cs(fallback, '[part="header-cell"]').borderBottomColor).to.equal('rgb(40, 50, 60)');
  });

  it('fills the reveal-columns button from --lr-table-reveal-columns-bg', async () => {
    const el = await make('--lr-table-reveal-columns-bg: rgb(11, 12, 13)', priorityColumns, '', 'width: 300px');
    await waitUntil(() => el.shadowRoot!.querySelector('[part="reveal-columns-button"]') !== null);
    expect(cs(el, '[part="reveal-columns-button"]').backgroundColor).to.equal('rgb(11, 12, 13)');
  });

  it('fills the more button from --lr-table-more-button-bg', async () => {
    const el = await make('--lr-table-more-button-bg: rgb(14, 15, 16)', columns, 'has-more');
    const button = el.shadowRoot!.querySelector('[part="more-button"]');
    expect(button, 'more button renders').to.exist;
    expect(getComputedStyle(button!).backgroundColor).to.equal('rgb(14, 15, 16)');
  });

  it('applies the expanded-cell fill without recoloring ordinary cells', async () => {
    const el = await make('--lr-table-surface: rgb(21, 22, 23); --lr-table-expanded-cell-bg: rgb(31, 32, 33)');
    el.expandedContent = () => html`Details`;
    el.expandedRowKeys = new Set([rows[0]!.id]);
    await el.updateComplete;
    expect(cs(el, '[part="expanded-cell"]').backgroundColor).to.equal('rgb(31, 32, 33)');
    expect(cs(el, '[part="cell"]').backgroundColor).not.to.equal('rgb(31, 32, 33)');
    el.style.removeProperty('--lr-table-expanded-cell-bg');
    expect(cs(el, '[part="expanded-cell"]').backgroundColor).to.equal('rgb(21, 22, 23)');
  });

  it('applies padding to the pagination part and keeps zero padding when unset', async () => {
    const el = await make('--lr-table-pagination-padding: 7px 13px', columns, 'page-size="1"');
    await waitUntil(() => el.shadowRoot!.querySelector('[part="pagination"]') !== null);
    expect(cs(el, '[part="pagination"]').padding).to.equal('7px 13px');
    el.style.removeProperty('--lr-table-pagination-padding');
    expect(cs(el, '[part="pagination"]').padding).to.equal('0px');
  });

  it('styles the more and reveal actions independently and preserves shared fallbacks', async () => {
    const el = await make([
      '--lr-transition-interactive: none',
      '--lr-color-border: rgb(40, 41, 42)',
      '--lr-table-control-hover-bg: rgb(43, 44, 45)',
      '--lr-table-more-button-hover-bg: rgb(46, 47, 48)',
      '--lr-table-reveal-columns-hover-bg: rgb(49, 50, 51)',
      '--lr-table-more-button-border: 3px dashed rgb(52, 53, 54)',
      '--lr-table-reveal-columns-border: 3px dashed rgb(55, 56, 57)',
    ].join('; '), priorityColumns, 'has-more', 'width: 300px');
    await waitUntil(() => el.shadowRoot!.querySelector('[part="reveal-columns-button"]') !== null);
    try {
      for (const [part, hover, border] of [
        ['more-button', 'rgb(46, 47, 48)', 'rgb(52, 53, 54)'],
        ['reveal-columns-button', 'rgb(49, 50, 51)', 'rgb(55, 56, 57)'],
      ] as const) {
        const button = el.shadowRoot!.querySelector(`[part="${part}"]`)!;
        const prefix = part === 'more-button' ? part : 'reveal-columns';
        expect(getComputedStyle(button).borderBlockStartColor).to.equal(border);
        expect(getComputedStyle(button).borderBlockStartWidth).to.equal('3px');
        expect(getComputedStyle(button).borderBlockStartStyle).to.equal('dashed');
        await hoverUntilMatched(button, `Hover the ${part}`);
        expect(getComputedStyle(button).backgroundColor).to.equal(hover);
        el.style.removeProperty(`--lr-table-${prefix}-hover-bg`);
        el.style.removeProperty(`--lr-table-${prefix}-border`);
        expect(getComputedStyle(button).backgroundColor).to.equal('rgb(43, 44, 45)');
        expect(getComputedStyle(button).borderBlockStartColor).to.equal('rgb(40, 41, 42)');
        expect(getComputedStyle(button).borderBlockStartStyle).to.equal('solid');
      }
    } finally {
      await resetMouse();
    }
  });
});

it('uses independent header padding and wrapping while preserving shared cell spacing defaults', async () => {
  const table = await make('--lr-table-cell-padding: 3px 4px', columns, '', 'inline-size:800px');
  expect(cs(table, '[part="header-cell"]').paddingTop).to.equal('3px');
  expect(cs(table, '[part="header-cell"]').whiteSpace).to.equal('nowrap');
  table.style.setProperty('--lr-table-header-cell-padding', '9px 12px');
  table.style.setProperty('--lr-table-header-white-space', 'normal');
  expect(cs(table, '[part="header-cell"]').paddingTop).to.equal('9px');
  expect(cs(table, '[part="header-cell"]').paddingInlineStart).to.equal('12px');
  expect(cs(table, '[part="header-cell"]').whiteSpace).to.equal('normal');
  expect(cs(table, '[part="cell"]').paddingTop).to.equal('3px');
});

it('keeps row, cell and header fills of an outer table out of a table in its cells', async () => {
  const el = await make('--lr-table-row-selected-bg: rgb(1, 2, 3); --lr-table-header-sorted-bg: rgb(4, 5, 6)',
    columns, 'selection-mode="single" sort-key="name"');
  el.selectedRowKeys = [rows[0]!.id];
  await el.updateComplete;
  for (const selector of ['[part="row"][aria-selected="true"] [part="cell"]', '[part="header-cell"][aria-sort="ascending"]']) {
    const inner = document.createElement('lr-table') as LyraTable<Row>;
    inner.columns = [{ ...columns[0]!, sticky: 'start' }];
    inner.rows = rows;
    el.shadowRoot!.querySelector(selector)!.append(inner);
    await inner.updateComplete;
    const alone = await make('', inner.columns as TableColumn<Row>[]);
    for (const part of ['[part="cell"][data-sticky]', '[part="header-cell"]']) {
      expect(cs(inner, part).backgroundColor, `${part} in ${selector}`).to.equal(cs(alone, part).backgroundColor);
    }
  }
});
