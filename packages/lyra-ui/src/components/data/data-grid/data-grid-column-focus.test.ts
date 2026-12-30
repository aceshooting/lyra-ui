import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-data-grid.js';
import type { LyraDataGrid } from '../../lr-data-grid.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { DataGridColumn } from './data-grid-types.js';

interface Reading {
  id: number;
  name: string;
  site: string;
  status: string;
  value: number;
  note: string;
}
type Columns = DataGridColumn<Reading>[];

const readings = (count: number): Reading[] =>
  Array.from({ length: count }, (_, index) => ({
    id: index + 1,
    name: `Sensor ${index + 1}`,
    site: `Site ${index % 7}`,
    status: index % 3 ? 'Ready' : 'Paused',
    value: index * 10,
    note: `Note ${index + 1}`,
  }));

const columnsOf = (): Columns =>
  (['name', 'site', 'status', 'value', 'note'] as const).map((id) => ({
    id,
    field: id,
    label: id,
    width: 150,
  }));
const change = (id: string, values: Partial<DataGridColumn<Reading>>): Columns =>
  columnsOf().map((column) => (column.id === id ? { ...column, ...values } : column));

/** The changes an app can make to its columns. The focused cell is in the `status` column. */
const changes: readonly [string, () => Columns][] = [
  ['the same content', columnsOf],
  ['another label', () => change('name', { label: 'Sensor' })],
  ['another width', () => change('name', { width: 210 })],
  ['no widths', () => columnsOf().map(({ width: _width, ...column }) => column)],
  ['another alignment', () => change('status', { align: 'end' })],
  ['another formatter', () => change('status', { formatter: (value) => `* ${String(value)}` })],
  ['a pinned column', () => change('name', { pinned: 'start' })],
  ['the focused column pinned', () => change('status', { pinned: 'end' })],
  ['the opposite order', () => columnsOf().reverse()],
  ['a new first column', () => [{ id: 'id', field: 'id', label: 'ID', width: 80 }, ...columnsOf()]],
  ['one column fewer', () => columnsOf().filter(({ id }) => id !== 'note')],
  ['the focused column removed', () => columnsOf().filter(({ id }) => id !== 'status')],
  ['only two columns left', () => columnsOf().slice(0, 2)],
];

async function gridWith(count: number, columns: Columns, selectable = true): Promise<LyraDataGrid<Reading>> {
  const grid = await fixture<LyraDataGrid<Reading>>(html`
    <lr-data-grid
      label="Readings"
      row-key="id"
      selectable=${selectable ? 'multiple' : 'none'}
      style="inline-size: 460px; --max-height: 240px; --row-height: 40px"
      .columns=${columns}
      .data=${readings(count)}
    ></lr-data-grid>
  `);
  await settle(grid);
  return grid;
}

async function settle(grid: LyraDataGrid<Reading>): Promise<void> {
  await grid.updateComplete;
  await nextFrame();
  await nextFrame();
}

const bodyOf = (grid: LyraDataGrid<Reading>) => grid.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
const cellAt = (grid: LyraDataGrid<Reading>, row: number, id: string) =>
  grid.shadowRoot!.querySelector<HTMLElement>(
    `[part~="cell"][data-row-position="${row}"][data-column-id="${id}"]`,
  )!;
const placeOf = (element: Element | null) =>
  element && `${element.getAttribute('data-row-position')}/${element.getAttribute('data-column-id')}`;

/** The first visible row and its distance from the top of the body. Newly measured heights can change `scrollTop` alone. */
function topRowOf(grid: LyraDataGrid<Reading>): { row: string | null; offset: number } {
  const top = bodyOf(grid).getBoundingClientRect().top;
  const [first] = [...bodyOf(grid).querySelectorAll('[role="row"]')]
    .map((element) => ({ element, box: element.getBoundingClientRect() }))
    .filter(({ box }) => box.height > 0 && box.bottom > top + 1)
    .sort((one, other) => one.box.top - other.box.top);
  return { row: first!.element.getAttribute('aria-rowindex'), offset: first!.box.top - top };
}
function expectTopRow(grid: LyraDataGrid<Reading>, before: ReturnType<typeof topRowOf>): void {
  const after = topRowOf(grid);
  expect(after.row, 'the first visible row').to.equal(before.row);
  expect(after.offset, 'its place').to.be.closeTo(before.offset, 1);
}

/** Everything a user or assistive technology gets from the cells, whatever order they are created in. */
function cellsOf(grid: LyraDataGrid<Reading>): string[] {
  const origin = bodyOf(grid).getBoundingClientRect();
  return [...bodyOf(grid).querySelectorAll<HTMLElement>('[part~="cell"][data-column-id]')]
    .map((cell) => {
      const box = cell.getBoundingClientRect();
      const names = ['data-row-position', 'data-column-id', 'aria-colindex', 'data-align', 'data-pin', 'data-last-col', 'title'];
      return [
        ...names.map((name) => cell.getAttribute(name)),
        cell.textContent!.trim(),
        cell.querySelectorAll('[part="pin-indicator"]').length,
        ...[box.left - origin.left, box.top - origin.top, box.width, box.height].map(Math.round),
      ].join('|');
    })
    .sort();
}

for (const count of [20, 200]) {
  describe(`data-grid with ${count} rows whose columns change`, () => {
    for (const [name, next] of changes) {
      it(`keeps the focused cell and shows the new columns: ${name}`, async () => {
        const grid = await gridWith(count, columnsOf());
        const row = cellAt(grid, 2, 'status').closest('[part~="row"]');
        await focusByKeyboard(cellAt(grid, 2, 'status'));
        grid.columns = next();
        await settle(grid);

        const ids = next().map(({ id }) => id);
        const expected = ids.includes('status') ? 'status' : ids[Math.min(2, ids.length - 1)]!;
        const active = grid.shadowRoot!.activeElement;
        expect(placeOf(active)).to.equal(`2/${expected}`);
        // A formatter can return any content, so such rows are drawn in another way.
        if (count === 20 || !next().some(({ formatter }) => formatter)) {
          expect(active!.closest('[part~="row"]') === row, 'same row element').to.equal(true);
        }
        const stops = [...bodyOf(grid).querySelectorAll('[part~="cell"][tabindex="0"]')].map(placeOf);
        expect(stops).to.deep.equal([`2/${expected}`]);

        const shown = cellsOf(grid);
        const fresh = await gridWith(count, next());
        expect(shown).to.deep.equal(cellsOf(fresh));
      });
    }

    it('keeps the focused cell, the selected text and the scroll place through repeated assignments', async () => {
      const grid = await gridWith(count, columnsOf());
      const body = bodyOf(grid);
      body.scrollTop = 200;
      body.scrollLeft = 120;
      await settle(grid);
      const cell = cellAt(grid, 7, 'status');
      await focusByKeyboard(cell);
      await settle(grid);
      const place = [body.scrollTop, body.scrollLeft];
      const text = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
      while (text.nextNode() && !text.currentNode.nodeValue!.trim());
      const node = text.currentNode;
      const content = node.nodeValue;
      let blurred = 0;
      cell.addEventListener('blur', () => (blurred += 1));
      for (let index = 0; index < 5; index += 1) {
        grid.columns = columnsOf();
        await settle(grid);
      }
      expect(cellAt(grid, 7, 'status') === cell, 'same cell').to.equal(true);
      expect(node.isConnected && cell.contains(node), 'same text node').to.equal(true);
      expect(node.nodeValue).to.equal(content);
      expect(blurred).to.equal(0);
      expect([body.scrollTop, body.scrollLeft]).to.deep.equal(place);
    });

    it('keeps the focus on a row checkbox, which still selects its row', async () => {
      const grid = await gridWith(count, columnsOf());
      const box = () => grid.shadowRoot!.querySelector<HTMLInputElement>('[data-visible-index="3"] input')!;
      await focusByKeyboard(box());
      for (const [name, next] of changes) {
        grid.columns = next();
        await settle(grid);
        expect(grid.shadowRoot!.activeElement === box(), name).to.equal(true);
      }
      box().click();
      await settle(grid);
      expect(grid.selectedRowKeys).to.deep.equal([4]);
    });

    it('keeps the focused cell when the rows need another kind of rendering and back', async () => {
      const grid = await gridWith(count, columnsOf());
      await focusByKeyboard(cellAt(grid, 2, 'status'));
      const steps: readonly [string, () => void][] = [
        ['row class', () => (grid.rowClass = () => 'marked')],
        ['no row class', () => (grid.rowClass = null)],
        ['row detail', () => (grid.rowDetail = (row) => html`<p>${row.note}</p>`)],
        ['no row detail', () => (grid.rowDetail = null)],
      ];
      for (const [name, step] of steps) {
        step();
        await settle(grid);
        expect(placeOf(grid.shadowRoot!.activeElement), name).to.equal('2/status');
      }
    });

    it('carries out a key press for which an earlier listener changes the rendering of the rows', async () => {
      const grid = await gridWith(count, columnsOf());
      await focusByKeyboard(cellAt(grid, 2, 'status'));
      const steps: readonly [string, () => void, string][] = [
        ['row detail', () => (grid.rowDetail = (row) => html`<p>${row.note}</p>`), '3/status'],
        ['no row detail', () => (grid.rowDetail = null), '4/status'],
      ];
      for (const [name, step, place] of steps) {
        document.addEventListener('keydown', step, { capture: true, once: true });
        await sendKeys({ press: 'ArrowDown' });
        await settle(grid);
        expect(placeOf(grid.shadowRoot!.activeElement), name).to.equal(place);
      }
    });

    it('does not scroll back to a focused cell outside the visible part', async () => {
      const grid = await gridWith(count, columnsOf());
      await focusByKeyboard(cellAt(grid, 2, 'status'));
      const body = bodyOf(grid);
      body.scrollTop = 160;
      await settle(grid);
      const place = body.scrollTop;
      grid.rowClass = () => 'marked';
      await settle(grid);
      expect(placeOf(grid.shadowRoot!.activeElement)).to.equal('2/status');
      // Only the large grid replaces its rows here.
      if (count === 200) expect(body.scrollTop).to.equal(place);
    });

    it('keeps the focus in a row far out of view when the rows need another kind of rendering and back', async () => {
      const grid = await gridWith(count, columnsOf());
      await focusByKeyboard(cellAt(grid, 2, 'status'));
      const body = bodyOf(grid);
      body.scrollTop = 2400;
      await settle(grid);
      for (const rowClass of [() => 'marked', null, () => 'marked', null]) {
        const place = body.scrollTop;
        grid.rowClass = rowClass;
        await settle(grid);
        expect(placeOf(grid.shadowRoot!.activeElement)).to.equal('2/status');
        expect([...body.querySelectorAll('[tabindex="0"]')].map(placeOf)).to.deep.equal(['2/status']);
        if (count === 200) expect(body.scrollTop).to.equal(place);
      }
    });

    for (const scrolled of [0, 2400]) {
      it(`keeps the focused cell when row selection is turned off and on, scrolled by ${scrolled}`, async () => {
        const grid = await gridWith(count, columnsOf());
        await focusByKeyboard(cellAt(grid, 2, 'status'));
        // WebKit can still reveal the focused cell after focus returns. Let that finish
        // before moving the cell out of view, then verify the starting position.
        if (scrolled) await settle(grid);
        const body = bodyOf(grid);
        body.scrollTop = scrolled;
        await settle(grid);
        if (count === 200) expect(body.scrollTop, 'starting scroll position').to.equal(scrolled);
        for (const selectable of ['none', 'multiple', 'none'] as const) {
          const place = body.scrollTop;
          grid.selectable = selectable;
          await settle(grid);
          expect(placeOf(grid.shadowRoot!.activeElement), selectable).to.equal('2/status');
          expect([...body.querySelectorAll('[tabindex="0"]')].map(placeOf), selectable).to.deep.equal(['2/status']);
          const rows = [...body.querySelectorAll<HTMLElement>('[data-visible-index]')].map((row) => row.dataset['visibleIndex']);
          expect(new Set(rows).size, 'each row once').to.equal(rows.length);
          if (count === 200) expect(body.scrollTop).to.equal(place);
        }
      });
    }

    it('keeps the focus on a row checkbox far out of view, also when the row gets another kind of rendering', async () => {
      const grid = await gridWith(count, columnsOf());
      await focusByKeyboard(cellAt(grid, 6, 'name').closest('[part~="row"]')!.querySelector('input')!);
      bodyOf(grid).scrollTop = 2400;
      await settle(grid);
      const checkbox = (): string | undefined => {
        const active = grid.shadowRoot!.activeElement;
        return active?.localName === 'input' ? active.closest<HTMLElement>('[data-visible-index]')?.dataset['visibleIndex'] : undefined;
      };
      await sendKeys({ press: 'Space' });
      await settle(grid);
      expect(grid.selectedRowKeys, 'the row that Space selects').to.deep.equal([7]);
      expect(checkbox(), 'scrolled').to.equal('6');
      for (const [name, update] of [
        ['one selected row', () => { grid.selectable = 'single'; }],
        ['other columns', () => { grid.columns = columnsOf().reverse(); }],
        ['a row class', () => { grid.rowClass = () => 'marked'; }],
        ['several selected rows', () => { grid.selectable = 'multiple'; }],
        ['no scrolling', () => { bodyOf(grid).scrollTop = 0; }],
        ['scrolling again', () => { bodyOf(grid).scrollTop = 2400; }],
        ['no row class', () => { grid.rowClass = null; }],
      ] as const) {
        update();
        await settle(grid);
        expect(checkbox(), name).to.equal('6');
      }
    });

    it('keeps focus in the same row without scrolling when its checkbox is removed out of view', async () => {
      const grid = await gridWith(count, columnsOf());
      const control = cellAt(grid, 6, 'name').closest('[part~="row"]')!.querySelector('input')!;
      await focusByKeyboard(control);
      bodyOf(grid).scrollTop = 2400;
      await settle(grid);
      const top = bodyOf(grid).scrollTop;
      expect(grid.shadowRoot!.activeElement === control, 'before removal').to.equal(true);
      grid.selectable = 'none';
      await settle(grid);
      expect(placeOf(grid.shadowRoot!.activeElement)).to.equal('6/name');
      expect(bodyOf(grid).scrollTop).to.equal(top);
    });

    it('keeps focus in a group row without scrolling when its checkbox is removed out of view', async () => {
      const grid = await gridWith(count, columnsOf());
      grid.groupBy = 'site';
      grid.expandAllRows();
      await settle(grid);
      const checkbox = () => grid.shadowRoot!.querySelector<HTMLElement>('[part="group-row"] input');
      await waitUntil(checkbox, 'the group rows');
      await focusByKeyboard(cellAt(grid, 2, 'status'));
      await focusByKeyboard(checkbox()!);
      bodyOf(grid).scrollTop = 2400;
      await settle(grid);
      const top = topRowOf(grid);
      grid.selectable = 'none';
      await settle(grid);
      const active = grid.shadowRoot!.activeElement;
      expect(`${active?.getAttribute('part')} ${active?.getAttribute('data-row-position')}`).to.equal('group-value 0');
      expectTopRow(grid, top);
    });

    it('keeps focus in a group row without scrolling when the roving column is not the first', async () => {
      const grid = await gridWith(count, columnsOf());
      grid.groupBy = 'site';
      grid.expandAllRows();
      await settle(grid);
      const checkbox = () => grid.shadowRoot!.querySelector<HTMLElement>('[part="group-row"] input');
      await waitUntil(checkbox, 'the group rows');
      const place = () => {
        const active = grid.shadowRoot!.activeElement;
        return `${active?.getAttribute('part')} ${active?.getAttribute('data-row-position')}`;
      };
      await focusByKeyboard(checkbox()!);
      bodyOf(grid).scrollTop = 2400;
      await settle(grid);
      grid.columns = columnsOf().reverse();
      await settle(grid);
      const top = topRowOf(grid);
      grid.selectable = 'none';
      await settle(grid);
      expect(place()).to.equal('group-value 0');
      expectTopRow(grid, top);
      await sendKeys({ press: 'End' });
      await settle(grid);
      bodyOf(grid).scrollTop = 2400;
      await settle(grid);
      const later = topRowOf(grid);
      for (const rowClass of [() => 'marked', null]) {
        grid.rowClass = rowClass;
        await settle(grid);
        expect(place()).to.equal('group-value 0');
        expectTopRow(grid, later);
      }
    });

    it('leaves focus on the cell when the next column reuses the same button', async () => {
      const formatter = (value: unknown) => html`<button type="button">${String(value)}</button>`;
      const grid = await gridWith(count, columnsOf().map((column) =>
        column.id === 'site' || column.id === 'status' ? { ...column, formatter } : column));
      await focusByKeyboard(cellAt(grid, 2, 'site').querySelector('button')!);
      grid.toggleColumn('site', false);
      await settle(grid);
      const active = grid.shadowRoot!.activeElement;
      expect(placeOf(active)).to.equal('2/status');
      expect(active?.getAttribute('tabindex')).to.equal('0');
    });

    it('does not move the focus to the row checkbox when an editor closes', async () => {
      const grid = await gridWith(count, columnsOf());
      grid.editable = true;
      await settle(grid);
      grid.startEditing(3, 'site');
      await settle(grid);
      grid.shadowRoot!.querySelector<HTMLInputElement>('[part~="cell-editor"]')!.focus();
      grid.stopEditing({ cancel: true });
      await settle(grid);
      expect(grid.shadowRoot!.activeElement?.localName).not.to.equal('input');
    });

    it('has one tab stop, on the focused cell, when columns enter, leave and change places', async () => {
      const grid = await gridWith(count, columnsOf());
      const wide = Array.from({ length: 30 }, (_, index) => ({ id: `c${index}`, field: 'name', label: `C${index}`, width: 150 }));
      const id = { id: 'id', field: 'id', label: 'ID', width: 80 };
      await focusByKeyboard(cellAt(grid, 2, 'note'));
      const steps: readonly [string, Columns, string][] = [
        ['a column put in front', [id, ...columnsOf()], 'note'],
        ['the front column removed', columnsOf(), 'note'],
        ['the opposite order', columnsOf().reverse(), 'note'],
        ['the focused column removed', columnsOf().reverse().slice(1), 'value'],
        ['many columns', [columnsOf()[3]!, ...wide], 'value'],
        ['the focused column moved to the far end', [...wide, columnsOf()[3]!], 'value'],
      ];
      for (const [name, columns, expected] of steps) {
        grid.columns = columns;
        await settle(grid);
        const stops = [...bodyOf(grid).querySelectorAll('[tabindex="0"]')].map(placeOf);
        expect(stops, name).to.deep.equal([`2/${expected}`]);
        expect(placeOf(grid.shadowRoot!.activeElement), name).to.equal(`2/${expected}`);
      }
    });

    for (const withColumns of [false, true]) {
      const together = withColumns ? 'rows and columns change together' : 'rows change';
      const rowOf = (grid: LyraDataGrid<Reading>) =>
        grid.shadowRoot!.activeElement?.closest('[part~="row"]')?.querySelector('[data-column-id="name"]')?.textContent?.trim();
      const update = async (grid: LyraDataGrid<Reading>, rows: Reading[]) => {
        grid.data = rows;
        if (withColumns) grid.columns = columnsOf().reverse();
        await settle(grid);
      };
      const swapped = () => {
        const rows = readings(count);
        [rows[2], rows[3]] = [rows[3]!, rows[2]!];
        return rows;
      };

      it(`keeps the focus on the checkbox of the same row when ${together}`, async () => {
        const grid = await gridWith(count, columnsOf());
        await focusByKeyboard(cellAt(grid, 2, 'name').closest('[part~="row"]')!.querySelector('input')!);
        await update(grid, swapped());
        expect(rowOf(grid)).to.equal('Sensor 3');
        expect(grid.shadowRoot!.activeElement!.localName).to.equal('input');
        await sendKeys({ press: 'Space' });
        await settle(grid);
        expect(grid.selectedRowKeys).to.deep.equal([3]);
      });

      it(`keeps the focus on the cell of the same row when ${together}`, async () => {
        const grid = await gridWith(count, columnsOf());
        await focusByKeyboard(cellAt(grid, 2, 'status'));
        await update(grid, swapped());
        expect(rowOf(grid)).to.equal('Sensor 3');
        expect(placeOf(grid.shadowRoot!.activeElement)).to.equal('3/status');
      });

      it(`follows the row of a focused checkbox out of view, and keeps the place of a removed row, when ${together}`, async () => {
        const grid = await gridWith(count, columnsOf());
        const control = () => cellAt(grid, 2, 'name').closest('[part~="row"]')!.querySelector('input')!;
        await focusByKeyboard(control());
        const rows = readings(count);
        await update(grid, [...rows.slice(0, 2), ...rows.slice(3), rows[2]!]);
        expect(rowOf(grid)).to.equal('Sensor 3');
        bodyOf(grid).scrollTop = 0;
        await settle(grid);
        await focusByKeyboard(control());
        await update(grid, rows.filter(({ id }) => id !== 4));
        expect(rowOf(grid)).to.equal('Sensor 3');
        await update(grid, rows.filter(({ id }) => id !== 3 && id !== 4));
        expect(rowOf(grid)).to.equal('Sensor 5');
        expect(grid.selectedRowKeys).to.deep.equal([]);
      });
    }

    it('leaves the focus where the app moves it during the update', async () => {
      for (const [part, columns] of [['cell', columnsOf()], ['control', columnsOf()], ['cell', [columnsOf()[2]!, ...columnsOf().slice(0, 2)]]] as const) {
        const grid = await gridWith(count, columnsOf());
        const outside = await fixture<HTMLButtonElement>(html`<button>Outside</button>`);
        const cell = cellAt(grid, 2, 'status');
        await focusByKeyboard(part === 'cell' ? cell : cell.closest('[part~="row"]')!.querySelector('input')!);
        let moved = false;
        grid.rowClass = () => {
          if (!moved) outside.focus();
          moved = true;
          return 'marked';
        };
        grid.columns = columns;
        await settle(grid);
        expect(moved).to.equal(true);
        expect(document.activeElement === outside, part).to.equal(true);
      }
    });

    it('moves to the next row or the header while the rows get another template', async () => {
      for (const [key, from, expected] of [['ArrowDown', 2, '3/status'], ['ArrowRight', 2, '2/value'], ['ArrowUp', 0, 'null/status']] as const) {
        const grid = await gridWith(count, columnsOf());
        grid.rowClass = () => 'marked';
        await settle(grid);
        await focusByKeyboard(cellAt(grid, from, 'status'));
        // Both in one turn: a listener between them would let the grid update after the key.
        grid.shadowRoot!.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true }));
        grid.rowDetail = () => html`Detail`;
        await settle(grid);
        const active = grid.shadowRoot!.activeElement!;
        const place = placeOf(active)!.startsWith('null') ? `null/${columnsOf()[Number(active.getAttribute('data-column-position'))]!.id}` : placeOf(active);
        expect(place, key).to.equal(expected);
      }
    });

    it('takes no focus from another element', async () => {
      const grid = await gridWith(count, columnsOf());
      const outside = await fixture<HTMLButtonElement>(html`<button>Outside</button>`);
      await focusByKeyboard(cellAt(grid, 2, 'status'));
      await focusByKeyboard(outside);
      for (const [name, next] of changes) {
        grid.columns = next();
        await settle(grid);
        expect(document.activeElement === outside, name).to.equal(true);
      }
    });

    it('keeps an open editor, its text, selection and focus', async () => {
      const next: readonly [string, () => Columns][] = [
        ['the same content', columnsOf],
        ['the edited column pinned', () => change('site', { pinned: 'start' })],
        ['the opposite order', () => columnsOf().reverse()],
        ['a list as editor', () => change('site', { editor: 'select', editorOptions: ['Harbour', 'Site 2'].map((value) => ({ value, label: value })) })],
        ['a date as editor', () => change('site', { editor: 'date' })],
      ];
      for (const [name, columns] of next) {
        const grid = await gridWith(count, columnsOf(), false);
        grid.editable = true;
        await settle(grid);
        expect(grid.startEditing(3, 'site')).to.equal(true);
        await settle(grid);
        const editor = () => grid.shadowRoot!.querySelector<HTMLInputElement>('[part~="cell-editor"]')!;
        editor().value = 'Harbour';
        editor().dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
        editor().setSelectionRange(1, 4);
        grid.columns = columns();
        await settle(grid);
        expect(grid.shadowRoot!.activeElement === editor(), name).to.equal(true);
        if (editor().type === 'text') {
          expect(editor().value, name).to.equal('Harbour');
          expect([editor().selectionStart, editor().selectionEnd], name).to.deep.equal([1, 4]);
        }
        grid.stopEditing({ cancel: true });
        await settle(grid);
        expect(placeOf(grid.shadowRoot!.activeElement), name).to.equal('2/site');
      }
    });
  });
}

for (const selectable of ['single', 'multiple'] as const) {
  it(`keeps the row height when a small text gets a selection control: ${selectable}`, async () => {
    const grid = await fixture<LyraDataGrid<Reading>>(html`
      <lr-data-grid label="Readings" row-key="id" style="font: 12px / 15px sans-serif; --row-height: 24px"
        .columns=${columnsOf()} .data=${readings(20)}></lr-data-grid>`);
    await settle(grid);
    const height = (): number => bodyOf(grid).scrollHeight;
    const before = height();
    grid.selectable = selectable;
    await settle(grid);
    expect(bodyOf(grid).querySelectorAll('input').length).to.equal(20);
    expect(height()).to.equal(before);
  });
}
