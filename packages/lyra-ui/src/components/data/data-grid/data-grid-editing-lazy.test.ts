import { expect, html } from '@open-wc/testing';
import type { DataGridColumn } from './data-grid-types.js';
import { dataGrid } from '../../../../test/data-grid.js';

interface Item {
  id: number;
  name: string;
}

const columns: DataGridColumn<Item>[] = [{ field: 'name', label: 'Name' }];
const items = (): Item[] => [{ id: 1, name: 'Bolt' }, { id: 2, name: 'Nut' }];

/** Whether the editing module has been requested by this page. Kept first in its own file, so no
 *  earlier test in the page has loaded it. */
function editingModuleLoaded(): boolean {
  return performance.getEntriesByType('resource').some((entry) => /data-grid-editing\.(?:ts|js)/.test(entry.name));
}

// The page loads hundreds of modules; keep every resource entry so the check below sees the import.
performance.setResourceTimingBufferSize(100_000);

describe('data-grid editing module loading', () => {
  it('never loads editing code for a read-only grid, then loads it once editable is set', async () => {
    const element = await dataGrid<Item>(html`
      <lr-data-grid label="Parts" row-key="id" .columns=${columns} .data=${items()}></lr-data-grid>
    `);
    expect(editingModuleLoaded(), 'a read-only grid imports no editing code').to.equal(false);
    expect(element.canUndo).to.equal(false);
    expect(element.editingCell).to.equal(null);
    expect(element.pasteText('X'), 'editing methods are inert before editable').to.equal(0);
    expect(element.startEditing(1, 'name')).to.equal(false);
    expect(element.stopEditing()).to.equal(true);
    element.editable = true;
    await element.updateComplete;
    expect(editingModuleLoaded()).to.equal(true);
    expect(element.startEditing(1, 'name'), 'the module is ready once the update completes').to.equal(true);
    await element.updateComplete;
    expect(element.shadowRoot!.querySelector('[part="cell-editor"]')).to.exist;
    expect(getComputedStyle(element.shadowRoot!.querySelector('[part="cell-editor"]')!).boxSizing,
      'the editing stylesheet is adopted with the module').to.equal('border-box');
  });
});
