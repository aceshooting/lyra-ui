import { expect, fixture, html } from '@open-wc/testing';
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
