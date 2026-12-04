import { fixture, expect, html } from '@open-wc/testing';
import '../../lr-table.js';
import type { LyraTable, TableColumn } from '../../lr-table.js';
import { installTableTestHooks, type Row, rows } from '../../../../test/table.js';
installTableTestHooks();

const statusOptions = [
  { value: 'a', label: 'On' },
  { value: 'b', label: 'A considerably longer translated status label' },
];

async function make(cols: TableColumn<Row>[], host = ''): Promise<LyraTable<Row>> {
  const wrap = await fixture<HTMLElement>(html`<div style=${host}></div>`);
  wrap.innerHTML = '<lr-table aria-label="Rows"></lr-table>';
  const el = wrap.querySelector('lr-table') as LyraTable<Row>;
  el.columns = cols;
  el.rows = rows;
  el.rowKey = (r: Row) => r.id;
  await el.updateComplete;
  return el;
}

const headerWidth = (el: LyraTable<Row>, key: string): number =>
  el.shadowRoot!.querySelector<HTMLElement>(`[part="header-cell"][data-col-key="${key}"]`)!.getBoundingClientRect().width;

describe('lr-table column minWidth in auto layout', () => {
  it('honours minWidth when no column declares a width', async () => {
    const el = await make([
      { key: 'name', label: 'N', cell: (r) => r.name, minWidth: '260px' },
      { key: 'score', label: 'S', cell: (r) => String(r.score) },
    ]);
    expect(el.shadowRoot!.querySelector('[part="table"]')!.getAttribute('data-layout')).to.equal('auto');
    expect(headerWidth(el, 'name')).to.be.at.least(260);
  });
});

describe('lr-table select-editor column width', () => {
  const selectColumn = (extra: Partial<TableColumn<Row>> = {}): TableColumn<Row>[] => [
    { key: 'name', label: '', editTrigger: 'double-click', editType: 'select', editOptions: statusOptions,
      editValue: () => 'a', cell: () => 'On', ...extra },
    { key: 'score', label: 'Score', cell: (r) => String(r.score) },
  ];

  it('reserves room for the widest option label while resting, so entering edit mode does not shift the layout', async () => {
    const el = await make(selectColumn(), 'width: 900px');
    const before = headerWidth(el, 'name');
    const probe = document.createElement('span');
    probe.textContent = statusOptions[1]!.label;
    probe.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap';
    el.shadowRoot!.append(probe);
    const labelWidth = probe.getBoundingClientRect().width;
    probe.remove();
    expect(before).to.be.at.least(labelWidth);
  });

  it('opts out with reserveEditWidth: false', async () => {
    const reserved = await make(selectColumn(), 'width: 900px');
    const optedOut = await make(selectColumn({ reserveEditWidth: false }), 'width: 900px');
    expect(headerWidth(optedOut, 'name')).to.be.lessThan(headerWidth(reserved, 'name'));
  });

  it('keeps the measuring sizer out of the accessibility tree and the cell text', async () => {
    const el = await make(selectColumn());
    const sizer = el.shadowRoot!.querySelector('[data-edit-sizer]')!;
    expect(sizer.getAttribute('aria-hidden')).to.equal('true');
    expect(sizer.hasAttribute('inert')).to.equal(true);
  });
});

describe('lr-table select cell editor containment', () => {
  const narrow = async (): Promise<LyraTable<Row>> => {
    const el = await make([
      { key: 'name', label: 'N', editTrigger: 'always', editType: 'select', reserveEditWidth: false,
        editOptions: statusOptions, editValue: () => 'b', cell: () => 'x', width: '60px' },
      { key: 'score', label: 'S', cell: (r) => String(r.score) },
    ]);
    return el;
  };

  it('never spills the select out of its cell', async () => {
    const el = await narrow();
    const select = el.shadowRoot!.querySelector('select[part="cell-editor"]') as HTMLElement;
    const cell = select.closest('[part="cell"]') as HTMLElement;
    expect(select.getBoundingClientRect().right).to.be.at.most(cell.getBoundingClientRect().right + 0.5);
    expect(getComputedStyle(select).maxWidth).to.equal('100%');
    expect(getComputedStyle(select).textOverflow).to.equal('ellipsis');
  });

  it('themes the editor radius through --lr-table-cell-editor-radius', async () => {
    const el = await narrow();
    el.style.setProperty('--lr-table-cell-editor-radius', '9px');
    const select = el.shadowRoot!.querySelector('select[part="cell-editor"]')!;
    expect(getComputedStyle(select).borderTopLeftRadius).to.equal('9px');
  });
});
