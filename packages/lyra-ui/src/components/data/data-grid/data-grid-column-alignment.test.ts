import { expect, fixture, html } from '@open-wc/testing';
import { alignmentKeyword } from '../../../../test/computed-alignment.js';
import type { DataGridColumn, LyraDataGrid } from '../../lr-data-grid.js';
import '../../lr-data-grid.js';

type Row = { id: string; team: string; value: number };

const rows: Row[] = [
  { id: 'a', team: 'Borussia Dortmund Football Association', value: 1 },
  { id: 'b', team: 'FC Bayern München and its supporters', value: 2 },
  { id: 'c', team: 'SC Freiburg', value: 3 },
];

function edges(grid: LyraDataGrid<Row>): number[][] {
  const groups = [...grid.shadowRoot!.querySelectorAll('[part="header"], [part~="row"]')];
  return groups.map((group) =>
    [...group.querySelectorAll('[role="columnheader"], [role="gridcell"], [role="rowheader"]')].map((cell) => {
      const box = cell.getBoundingClientRect();
      return Math.round(box.left);
    })
  );
}

describe('data-grid shared column tracks', () => {
  const cases: [string, Partial<DataGridColumn<Row>>][] = [
    ['default columns', {}],
    ['minimum widths', { minWidth: 60 }],
    ['weighted columns', { flex: 2 }],
    ['a maximum width', { maxWidth: 130 }],
  ];
  for (const [name, team] of cases) {
    for (const width of [320, 630, 1600]) {
      for (const direction of ['ltr', 'rtl'] as const) {
        it(`lines up ${name} with long cell text at ${width}px in ${direction}`, async () => {
          const columns: DataGridColumn<Row>[] = [
            { id: 'position', field: 'value', label: '#' },
            { id: 'team', field: 'team', label: 'Team', ...team },
            ...Array.from({ length: 7 }, (_, index) => ({ id: `n${index}`, field: 'value' as const, label: `N${index}` })),
          ];
          const grid = await fixture<LyraDataGrid<Row>>(html`<lr-data-grid label="Standings" dir=${direction}
            style=${`inline-size:${width}px;--lr-size-7rem:112px`} .rowKey=${'id'} .columns=${columns} .data=${rows}></lr-data-grid>`);
          await grid.updateComplete;
          const [header, ...body] = edges(grid);
          expect(header!.length).to.equal(columns.length);
          expect(body.length).to.equal(rows.length);
          for (const row of body) expect(row).to.deep.equal(header);
        });
      }
    }
  }

  for (const width of [420, 782]) {
    for (const direction of ['ltr', 'rtl'] as const) {
      it(`keeps an open filter inside its header cell at ${width}px in ${direction}`, async () => {
        const columns: DataGridColumn<Row>[] = [
          { id: 'position', field: 'value', label: '#' },
          { id: 'team', field: 'team', label: 'Team', filterable: true },
          { id: 'n', field: 'value', label: 'N' },
        ];
        const grid = await fixture<LyraDataGrid<Row>>(html`<lr-data-grid label="Standings" dir=${direction}
          style=${`inline-size:${width}px`} .rowKey=${'id'} .columns=${columns} .data=${rows}></lr-data-grid>`);
        grid.shadowRoot!.querySelector<HTMLButtonElement>('[part~="filter-button"]')!.click();
        await grid.updateComplete;
        const input = grid.shadowRoot!.querySelector<HTMLInputElement>('[part="filter-panel"] input[type="search"]')!;
        input.value = 'clear me';
        input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
        await grid.updateComplete;
        const cell = input.closest('[part~="header-cell"]')!.getBoundingClientRect();
        for (const control of [input, grid.shadowRoot!.querySelector('[part="filter-panel-clear"]')!]) {
          const box = control.getBoundingClientRect();
          expect(box.width).to.be.greaterThan(30);
          expect(box.left).to.be.at.least(cell.left - 0.5);
          expect(box.right).to.be.at.most(cell.right + 0.5);
        }
        const [header, ...body] = edges(grid);
        for (const row of body) expect(row).to.deep.equal(header);
      });
    }
  }
});

it('aligns one cell with cellAlign and keeps the column alignment without a usable answer', async () => {
  const mount = async (cellAlign?: DataGridColumn<Row>['cellAlign']) => {
    const grid = await fixture<LyraDataGrid<Row>>(html`<lr-data-grid label="Mixed" .rowKey=${'id'} .data=${rows}
      .columns=${[{ field: 'value', label: 'N', align: 'center', valueSetter: (row: Row, value: unknown) => ({ ...row, value }) as Row, ...(cellAlign ? { cellAlign } : {}) }]}></lr-data-grid>`);
    const shown = () => [...grid.shadowRoot!.querySelectorAll<HTMLElement>('[role="columnheader"], [role="gridcell"]')].map((cell) => cell.dataset['align']);
    return { grid, shown };
  };
  expect((await mount()).shown()).to.deep.equal(['center', 'center', 'center', 'center']);
  const { grid, shown } = await mount((row) => {
    if (row.value === 2) throw new Error('unreadable');
    return row.value > 2 ? 'end' : undefined;
  });
  expect(shown()).to.deep.equal(['center', 'center', 'center', 'end']);
  grid.updateCells([{ rowKey: 'a', columnId: 'value', value: 9 }]);
  await grid.updateComplete;
  expect(shown()).to.deep.equal(['center', 'end', 'center', 'end']);
  grid.dir = 'rtl';
  grid.columns = grid.columns.map((column) => ({ ...column, align: 'start' }));
  await grid.updateComplete;
  expect([...grid.shadowRoot!.querySelectorAll('[role="gridcell"]')].map((cell) => getComputedStyle(cell).textAlign), 'a side, whatever direction the text has')
    .to.deep.equal(['left', 'right', 'left']);
});

it('keeps the fixed-height fast pool active with cellAlign and updates alignment on patch and scroll', async () => {
  const bigRows: Row[] = Array.from({ length: 120 }, (_, index) => ({
    id: `r${index}`,
    team: `Team ${index}`,
    value: index,
  }));
  const columns: DataGridColumn<Row>[] = [
    { id: 'team', field: 'team', label: 'Team', width: 160 },
    {
      id: 'value',
      field: 'value',
      label: 'N',
      width: 120,
      align: 'center',
      valueSetter: (row, value) => ({ ...row, value: Number(value) }),
      cellAlign: (row) => {
        if (row.value === 1) throw new Error('unreadable');
        return row.value % 2 === 0 ? 'end' : undefined;
      },
    },
  ];
  const grid = await fixture<LyraDataGrid<Row>>(html`<lr-data-grid
    label="Large mixed"
    style="inline-size: 400px; --max-height: 240px"
    .rowKey=${'id'}
    .columns=${columns}
    .data=${bigRows}
  ></lr-data-grid>`);
  await grid.updateComplete;
  const pooledRows = [...grid.shadowRoot!.querySelectorAll<HTMLElement>('[data-pool-fast]')];
  expect(pooledRows.length, 'fixed-height fast pool remains enabled with cellAlign').to.be.greaterThan(0);

  const alignForRow = (index: number) =>
    grid.shadowRoot!.querySelector<HTMLElement>(`[data-row-position="${index}"][data-column-id="value"]`)?.dataset['align'];
  expect(alignForRow(0)).to.equal('end');
  expect(alignForRow(1)).to.equal('center');
  expect(alignForRow(2)).to.equal('end');

  grid.updateCells([{ rowKey: 'r0', columnId: 'value', value: 3 }]);
  await grid.updateComplete;
  expect(alignForRow(0), 'updateCells updates pooled cellAlign').to.equal('center');

  const body = grid.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
  body.scrollTop = 2800;
  body.dispatchEvent(new Event('scroll'));
  await new Promise((resolve) => requestAnimationFrame(resolve));
  await grid.updateComplete;
  const visibleValueCells = [...grid.shadowRoot!.querySelectorAll<HTMLElement>('[data-pool-fast] [data-column-id="value"]')];
  expect(visibleValueCells.length).to.be.greaterThan(0);
  for (const cell of visibleValueCells) {
    const pos = Number(cell.dataset['rowPosition']);
    const expected = pos === 0 ? 'center' : pos % 2 === 0 ? 'end' : 'center';
    expect(cell.dataset['align'], `scrolled row ${pos}`).to.equal(expected);
  }
});

it('keeps physical left/right physical in RTL and resolves logical start/end in LTR for bidi text', async () => {
  const columns: DataGridColumn<Row>[] = [
    { id: 'left', field: 'team', label: 'Left', align: 'left' },
    { id: 'right', field: 'team', label: 'Right', align: 'right' },
    { id: 'start', field: 'team', label: 'Start', align: 'start' },
    { id: 'end', field: 'team', label: 'End', align: 'end' },
  ];
  const grid = await fixture<LyraDataGrid<Row>>(html`<lr-data-grid
    label="Directions"
    dir="ltr"
    style="inline-size: 640px"
    .rowKey=${'id'}
    .columns=${columns}
    .data=${[rows[0]!]}
  ></lr-data-grid>`);
  await grid.updateComplete;

  const cellStyles = (id: string) => {
    const cell = grid.shadowRoot!.querySelector<HTMLElement>(`[role="gridcell"][data-column-id="${id}"]`)!;
    const header = grid.shadowRoot!.querySelector<HTMLElement>(`[role="columnheader"][data-column-id="${id}"]`)!;
    return {
      cellText: getComputedStyle(cell).textAlign,
      cellJustify: alignmentKeyword(getComputedStyle(cell).justifyContent),
      headerText: getComputedStyle(header).textAlign,
      headerJustify: alignmentKeyword(getComputedStyle(header).justifyContent),
    };
  };

  expect(cellStyles('start').cellText, 'LTR start resolves to physical left for bidi children').to.equal('left');
  expect(cellStyles('end').cellText, 'LTR end resolves to physical right for bidi children').to.equal('right');
  expect(cellStyles('left').cellText).to.equal('left');
  expect(cellStyles('right').cellText).to.equal('right');

  grid.dir = 'rtl';
  await grid.updateComplete;

  expect(cellStyles('left').cellText, 'RTL left stays physical left').to.equal('left');
  expect(cellStyles('left').cellJustify, 'RTL left flex aligns to physical left edge (flex-end)').to.equal('flex-end');
  expect(cellStyles('left').headerJustify, 'RTL header left aligns to physical left edge').to.equal('flex-end');
  expect(cellStyles('right').cellText, 'RTL right stays physical right').to.equal('right');
  expect(cellStyles('right').cellJustify, 'RTL right flex aligns to physical right edge (flex-start)').to.equal('flex-start');
  expect(cellStyles('right').headerJustify, 'RTL header right aligns to physical right edge').to.equal('flex-start');
  expect(cellStyles('start').cellText, 'RTL start resolves to physical right').to.equal('right');
  expect(cellStyles('end').cellText, 'RTL end resolves to physical left').to.equal('left');
});

for (const count of [3, 120]) {
  it(`refreshes the cells that depend on a patched field in a grid of ${count} rows`, async () => {
    const data = Array.from({ length: count }, (_, index): Row => ({ id: `r${index}`, team: `Team ${index}`, value: index }));
    const columns: DataGridColumn<Row>[] = [
      { id: 'value', field: 'value', label: 'N', width: 60 },
      { id: 'team', field: 'team', label: 'Team', width: 100, align: 'start',
        cellAlign: (row) => (row.value > 50 ? 'end' : undefined), cellTitle: (row) => `${row.team}: ${row.value}` },
      { id: 'half', label: 'Half', width: 60, value: (row) => row.value / 2 },
      { id: 'text', field: 'team', label: 'Text', width: 100, formatter: (value, row) => `${String(value)}/${row.value}` },
      { id: 'again', field: 'value', label: 'Again', width: 60 },
    ];
    const grid = await fixture<LyraDataGrid<Row>>(html`<lr-data-grid label="Dependent" style="inline-size: 500px; --max-height: 240px"
      .rowKey=${'id'} .columns=${columns} .data=${data}></lr-data-grid>`);
    await grid.updateComplete;
    const cell = (id: string) => grid.shadowRoot!.querySelector<HTMLElement>(`[data-row-position="0"][data-column-id="${id}"]`)!;
    const texts = () => columns.map(({ id }) => cell(id!).textContent!.trim());
    expect(texts()).to.deep.equal(['0', 'Team 0', '0', 'Team 0/0', '0']);
    expect(grid.updateCells([{ rowKey: 'r0', columnId: 'value', value: 90 }])).to.equal(1);
    await grid.updateComplete;
    expect(texts()).to.deep.equal(['90', 'Team 0', '45', 'Team 0/90', '90']);
    expect([cell('team').dataset['align'], cell('team').title]).to.deep.equal(['end', 'Team 0: 90']);
  });
}

it('sorts again and updates the row class when a patched field feeds them', async () => {
  const grid = await fixture<LyraDataGrid<Row>>(html`<lr-data-grid label="Derived" .rowKey=${'id'} .data=${rows}
    .rowClass=${(row: Row) => (row.value > 5 ? 'high' : 'low')}
    .columns=${[{ field: 'id' }, { field: 'value' }, { id: 'twice', value: (row: Row) => row.value * 2 }]}></lr-data-grid>`);
  await grid.updateComplete;
  const row = () => grid.shadowRoot!.querySelector('[data-row-position="0"][data-column-id="id"]')!.closest('[role="row"]')!;
  expect(row().classList.contains('high')).to.equal(false);
  grid.updateCells([{ rowKey: 'a', columnId: 'value', value: 9 }]);
  await grid.updateComplete;
  expect(row().classList.contains('high')).to.equal(true);
  grid.sort = [{ id: 'twice', desc: false }];
  await grid.updateComplete;
  grid.updateCells([{ rowKey: 'b', columnId: 'value', value: 20 }]);
  await grid.updateComplete;
  expect(grid.getProcessedRows().map(({ id }) => id)).to.deep.equal(['c', 'a', 'b']);
});
