import { expect, html, nextFrame } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import type { LyraDataGrid } from '../../lr-data-grid.js';
import { type Person, columns, dataGrid, rows } from '../../../../test/data-grid.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

function focusedCell(element: LyraDataGrid<Person>): string {
  const active = element.shadowRoot!.activeElement;
  if (!active) return 'none';
  return `${active.getAttribute('part')}:${active.getAttribute('data-row-position')}:${active.getAttribute('data-column-position')}`;
}

describe('data-grid graduation audit', () => {
  it('emits one lr-cell-contextmenu for a real Shift+F10 press', async () => {
    const element = await dataGrid(html`
      <lr-data-grid label="People" row-key="id" .columns=${columns} .data=${rows}></lr-data-grid>
    `);
    let count = 0;
    element.addEventListener('lr-cell-contextmenu', () => { count += 1; });
    // Keep the native menu away from the page under test once the grid has reported the press.
    const suppress = (event: Event): void => event.preventDefault();
    document.addEventListener('contextmenu', suppress);
    try {
      await focusByKeyboard(element.shadowRoot!.querySelector<HTMLElement>('[role="gridcell"][data-row-position="0"][data-column-position="0"]')!);
      await sendKeys({ press: 'Shift+F10' });
      await nextFrame();
      await nextFrame();
      expect(count).to.equal(1);
    } finally {
      document.removeEventListener('contextmenu', suppress);
    }
  });

  it('still reports a right-click that follows a keyboard context menu', async () => {
    const element = await dataGrid(html`
      <lr-data-grid label="People" row-key="id" .columns=${columns} .data=${rows}></lr-data-grid>
    `);
    let count = 0;
    element.addEventListener('lr-cell-contextmenu', () => { count += 1; });
    const target = element.shadowRoot!.querySelector<HTMLElement>('[role="gridcell"][data-row-position="0"][data-column-position="0"]')!;
    target.dispatchEvent(new KeyboardEvent('keydown', { key: 'F10', shiftKey: true, bubbles: true, cancelable: true, composed: true }));
    target.dispatchEvent(new MouseEvent('contextmenu', { button: 2, bubbles: true, cancelable: true, composed: true }));
    expect(count).to.equal(2);
  });

  it('reverses an existing multi-sort column in place instead of demoting it', async () => {
    const sortable = columns.map((column) => ({ ...column, sortable: true }));
    const element = await dataGrid(html`
      <lr-data-grid label="People" row-key="id" .columns=${sortable} .data=${rows}
        .sort=${[{ id: 'team', desc: false }, { id: 'score', desc: false }]}></lr-data-grid>
    `);
    const team = element.shadowRoot!.querySelector<HTMLElement>('[role="columnheader"][data-column-id="team"]')!;
    team.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, shiftKey: true }));
    await element.updateComplete;
    expect(element.sort.map((item) => `${item.id}:${item.desc}`)).to.deep.equal(['team:true', 'score:false']);
  });

  it('announces only the primary sort through aria-sort', async () => {
    const sortable = columns.map((column) => ({ ...column, sortable: true }));
    const element = await dataGrid(html`
      <lr-data-grid label="People" row-key="id" .columns=${sortable} .data=${rows}
        .sort=${[{ id: 'team', desc: true }, { id: 'score', desc: false }]}></lr-data-grid>
    `);
    const values = [...element.shadowRoot!.querySelectorAll('[role="columnheader"][data-column-id]')]
      .map((header) => `${header.getAttribute('data-column-id')}:${header.getAttribute('aria-sort')}`);
    expect(values).to.deep.equal(['name:none', 'team:descending', 'score:none']);
  });

  it('gives grouped leaf rows a tree level and walks ArrowLeft back to their group', async () => {
    const element = await dataGrid(html`
      <lr-data-grid label="People" row-key="id" group-by="team" .columns=${columns} .data=${rows}></lr-data-grid>
    `);
    element.expandAllRows();
    await element.updateComplete;
    const grid = element.shadowRoot!.querySelector('[role="treegrid"]');
    expect(grid, 'grouped grids are treegrids').to.exist;
    const levels = [...element.shadowRoot!.querySelectorAll('[role="row"][data-visible-index], [part="group-row"]')]
      .map((row) => `${row.getAttribute('part')}:${row.getAttribute('aria-level')}`);
    expect(levels.filter((entry) => entry.startsWith('row')).every((entry) => entry === 'row:2'), levels.join()).to.equal(true);
    expect(levels.filter((entry) => entry.startsWith('group-row')).every((entry) => entry === 'group-row:1'), levels.join()).to.equal(true);

    const leaf = element.shadowRoot!.querySelector<HTMLElement>('[role="gridcell"][data-row-position="1"][data-column-position="0"]')!;
    await focusByKeyboard(leaf);
    await sendKeys({ press: 'ArrowLeft' });
    await element.updateComplete;
    expect(focusedCell(element)).to.equal('group-value:0:0');
  });

  it('collapses an expanded nested group with ArrowLeft and then walks to its parent group', async () => {
    const nested = [
      { id: 1, name: 'Ada', team: 'Compiler', score: 7 },
      { id: 2, name: 'Lin', team: 'Compiler', score: 10 },
    ];
    const element = await dataGrid(html`
      <lr-data-grid label="People" row-key="id" group-by="team,score" .columns=${columns} .data=${nested}></lr-data-grid>
    `);
    element.expandAllRows();
    await element.updateComplete;
    const nestedGroup = element.shadowRoot!.querySelector<HTMLElement>('[part="group-value"][data-row-position="1"]')!;
    await focusByKeyboard(nestedGroup);
    await sendKeys({ press: 'ArrowLeft' });
    await element.updateComplete;
    expect(nestedGroup.closest('[role="row"]')!.getAttribute('aria-expanded')).to.equal('false');
    await sendKeys({ press: 'ArrowLeft' });
    await element.updateComplete;
    expect(focusedCell(element)).to.equal('group-value:0:0');
  });
});
