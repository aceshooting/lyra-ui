import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-data-grid.js';
import type { LyraDataGrid } from '../../lr-data-grid.js';
import { type Person, columns, dataGrid, rows } from '../../../../test/data-grid.js';
import { twoFrames } from '../../../../test/frames.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

const targets = {
  cell: '[data-focus-cell][data-column-id="team"]',
  checkbox: 'input[type="checkbox"]',
  expander: '[part="expand-button"]',
  action: 'button[data-action]',
};

async function focusedGrid(selector: string): Promise<LyraDataGrid<Person>> {
  const grid = await dataGrid(html`
    <lr-data-grid label="People" row-key="id" selection-mode="multiple" paginate page-size="2"
      .columns=${[...columns, { id: 'action', label: 'Action', formatter: (_: unknown, row: Person) =>
        html`<button type="button" data-action>Show ${row.name}</button>` }]}
      .rowDetail=${(row: Person) => row.name} .data=${rows}
    ></lr-data-grid>
  `);
  const target = grid.shadowRoot!.querySelector<HTMLElement>(`[data-visible-index="1"] ${selector}`)!;
  await focusByKeyboard(target);
  await grid.updateComplete;
  expect(grid.shadowRoot!.activeElement === target, 'focus before the change').to.equal(true);
  return grid;
}

async function focusedPooledGrid(): Promise<LyraDataGrid<Person>> {
  const data = Array.from({ length: 120 }, (_, id) => ({ ...rows[0]!, id, name: `Name ${id}` }));
  const grid = await dataGrid(html`
    <lr-data-grid label="People" row-key="id" style="--max-height: 240px; --row-height: 40px"
      .columns=${[{ field: 'name', label: 'Name', formatter: (name: string) => html`<button type="button">${name}</button>` }]}
      .data=${data}
    ></lr-data-grid>
  `);
  await twoFrames();
  const root = grid.shadowRoot!;
  await focusByKeyboard(root.querySelector<HTMLButtonElement>('[data-visible-index="1"] [data-column-id="name"] button')!);
  return grid;
}

async function moveFocusDuringRefresh(
  grid: LyraDataGrid<Person>,
  change: () => void,
  when: 'before repair' | 'after update' = 'after update',
): Promise<void> {
  const outside = await fixture<HTMLButtonElement>(html`<button type="button">Next</button>`);
  // hostUpdated runs before updated() queues focus repair. Waiting for updateComplete
  // instead reaches the later gap before a new tab stop is rendered.
  const rendered = when === 'before repair' ? new Promise<void>((resolve) => {
    grid.addController({ hostUpdated: resolve });
  }) : undefined;
  change();
  await (rendered ?? grid.updateComplete);
  let returned = 0;
  grid.addEventListener('focusin', () => { returned += 1; });
  await focusByKeyboard(outside);
  await twoFrames();
  expect(returned, 'focus returned to the grid').to.equal(0);
  expect(document.activeElement === outside).to.equal(true);
}

const changes: readonly [string, (grid: LyraDataGrid<Person>) => void, string][] = [
  ['a failed refresh replaces the body', (grid) => { grid.error = true; }, 'header'],
  ['the rows are cleared', (grid) => { grid.data = []; }, 'header'],
  ['the row is removed', (grid) => { grid.data = [rows[0]!, rows[2]!]; }, 'Grace'],
  ['a filter removes the row', (grid) => { grid.filters = [{ id: 'team', value: 'Compiler' }]; }, 'Grace'],
  ['the page changes', (grid) => { grid.page = 2; }, 'Grace'],
];

describe('data-grid focus when a row leaves', () => {
  for (const [part, selector] of Object.entries(targets)) {
    for (const [name, change, expected] of changes) {
      it(`keeps focus in the grid from the ${part} when ${name}`, async () => {
        const grid = await focusedGrid(selector);
        change(grid);
        await grid.updateComplete;
        await twoFrames();
        const root = grid.shadowRoot!;
        const active = root.activeElement;
        const place = active?.matches('[role="columnheader"]') ? 'header'
          : active?.closest('[data-visible-index]')?.querySelector('[data-column-id="name"]')?.textContent?.trim();
        expect(place ?? 'outside', 'focused row').to.equal(expected);
        expect(active?.matches('[data-focus-cell][tabindex="0"]'), 'focus at the tab stop').to.equal(true);
        expect(root.querySelectorAll('[data-focus-cell][tabindex="0"]').length, 'one tab stop').to.equal(1);
      });
    }
  }

  for (const [part, selector, id] of [
    ['expander', targets.expander, 'name'],
    ['action', targets.action, 'action'],
  ] as const) {
    it(`follows the same row and column when rows around a focused ${part} move`, async () => {
      const grid = await focusedGrid(selector);
      grid.data = [rows[1]!, rows[0]!, rows[2]!];
      await grid.updateComplete;
      await twoFrames();
      const cell = grid.shadowRoot!.activeElement?.closest('[data-focus-cell]');
      expect([cell?.getAttribute('data-row-position'), cell?.getAttribute('data-column-id')]).to.deep.equal(['0', id]);
    });
  }

  for (const [part, selector] of Object.entries(targets)) {
    it(`lets focus leave while replacing the row of a focused ${part}`, async () => {
      const grid = await focusedGrid(selector);
      await moveFocusDuringRefresh(grid, () => { grid.data = [rows[0]!, rows[2]!]; });
    });
  }

  for (const [part, selector] of Object.entries({ expander: targets.expander, action: targets.action })) {
    it(`lets focus leave while moving the row of a focused ${part}`, async () => {
      const grid = await focusedGrid(selector);
      await moveFocusDuringRefresh(grid, () => { grid.data = [rows[1]!, rows[0]!, rows[2]!]; });
    });
  }

  it('lets focus leave when a focused action moves beyond the mounted rows', async () => {
    const grid = await focusedPooledGrid();
    const data = grid.data;
    await moveFocusDuringRefresh(grid, () => { grid.data = [...data.slice(2), data[0]!, data[1]!]; });
  });

  it('keeps focus in the grid when the columns and rows are cleared together', async () => {
    const grid = await focusedGrid(targets.action);
    grid.data = [];
    grid.columns = [];
    await grid.updateComplete;
    await twoFrames();
    expect(grid.shadowRoot!.activeElement?.getAttribute('role')).to.equal('grid');
    expect(grid.shadowRoot!.activeElement?.getAttribute('tabindex')).to.equal('-1');
  });

  it('moves from a pooled row action to its own cell instead of another row’s action', async () => {
    const grid = await focusedPooledGrid();
    const root = grid.shadowRoot!;
    grid.data = grid.data.slice(1);
    await grid.updateComplete;
    await twoFrames();
    const active = root.activeElement?.closest('[data-focus-cell]');
    expect(active?.getAttribute('data-row-position')).to.equal('0');
    expect(active?.textContent?.trim()).to.equal('Name 1');
  });

  it('leaves focus with the page when an error arrives after the reader left', async () => {
    const grid = await focusedGrid(targets.expander);
    const outside = await fixture<HTMLButtonElement>(html`<button type="button">Next</button>`);
    await focusByKeyboard(outside);
    grid.error = true;
    await grid.updateComplete;
    await twoFrames();
    expect(document.activeElement === outside).to.equal(true);
  });

  it('keeps a focused checkbox while a previous error is covered by loading', async () => {
    const grid = await focusedGrid(targets.checkbox);
    grid.loading = true;
    grid.error = true;
    await grid.updateComplete;
    await twoFrames();
    expect(grid.shadowRoot!.activeElement?.matches(targets.checkbox)).to.equal(true);
    grid.loading = false;
    await grid.updateComplete;
    await twoFrames();
    expect(grid.shadowRoot!.activeElement?.getAttribute('role')).to.equal('columnheader');
  });
});

describe('data-grid focus when a control leaves but its row stays', () => {
  const removals: readonly [string, string, (grid: LyraDataGrid<Person>) => void, string][] = [
    ['the action column is hidden', targets.action, (grid) => grid.toggleColumn('action', false), 'score'],
    ['the action column is removed', targets.action, (grid) => { grid.columns = columns; }, 'score'],
    ['row details are removed', targets.expander, (grid) => { grid.rowDetail = null; }, 'name'],
    ['selection is turned off', targets.checkbox, (grid) => { grid.selectable = 'none'; }, 'name'],
  ];

  for (const [name, selector, change, column] of removals) {
    it(`returns focus to the same row when ${name}`, async () => {
      const grid = await focusedGrid(selector);
      change(grid);
      await grid.updateComplete;
      await twoFrames();
      const root = grid.shadowRoot!;
      const active = root.activeElement;
      expect(active?.closest('[data-virtual-item-key]')?.getAttribute('data-virtual-item-key')).to.equal('row:number:2');
      expect(active?.getAttribute('data-column-id')).to.equal(column);
      expect(active?.matches('[data-focus-cell][tabindex="0"]')).to.equal(true);
      expect(root.querySelectorAll('[data-focus-cell][tabindex="0"]').length).to.equal(1);
    });

    it(`respects focus leaving the grid when ${name}`, async () => {
      const grid = await focusedGrid(selector);
      await moveFocusDuringRefresh(grid, () => change(grid), 'before repair');
    });
  }
});
