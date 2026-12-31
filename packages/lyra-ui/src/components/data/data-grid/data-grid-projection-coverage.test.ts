import { expect, html } from '@open-wc/testing';
import { dataGrid } from '../../../../test/data-grid.js';
import type { DataGridColumn, DataGridKey } from './data-grid-types.js';
import { DataGridProjection, type GridColumnState, type GridHost, type GridServices } from './data-grid-projection.js';

interface Item {
  id: number;
  name: string;
  group?: string;
  children?: Item[];
}

interface GridWithModel {
  readonly model: DataGridProjection<Item>;
}

describe('data-grid-projection coverage boundaries', () => {
  it('handles occurrence-key parsing edge cases, non-matching single selection, and FlatDisplayIndexLookup decoding', async () => {
    const rows: Item[] = [
      { id: 1, name: 'Ada' },
      { id: 2, name: 'Lin' },
      { id: 3, name: 'Sam' },
    ];
    const grid = await dataGrid<Item>(html`
      <lr-data-grid label="Unkeyed" selectable .columns=${[{ field: 'name', sortable: true }]} .data=${rows}></lr-data-grid>
    `);
    const model = (grid as unknown as GridWithModel).model;

    // Invalid occurrence keys: zero, leading zero, non-numeric, and unrelated prefix.
    const invalidKeys: DataGridKey[] = ['row-occurrence-0', 'row-occurrence-01', 'row-occurrence-abc', 'other-key', 99];
    expect(model.countSelectedInFlatPage(invalidKeys)).to.equal(0);
    // Single non-existent key hits countKeysInMap single-key false arm.
    expect(model.countSelectedInFlatPage(['row-occurrence-999'])).to.equal(0);
    // Empty slice count returns 0 even with selected keys.
    grid.query = 'zzz-no-match';
    await grid.updateComplete;
    expect(model.countSelectedInFlatPage(['row-occurrence-1'])).to.equal(0);
    grid.query = '';
    await grid.updateComplete;

    // Unkeyed sorted flat grid exercises displayIndexes unkeyed with indices !== null,
    // FlatDisplayIndexLookup.decode() returning undefined for non-row keys, and #flatRowKeyAt without readKey.
    grid.sort = [{ id: 'name', desc: true }];
    await grid.updateComplete;
    const indexes = model.displayIndexes;
    expect(indexes.get('group:root:x')).to.equal(undefined);
    expect(indexes.has('group:root:x')).to.equal(false);
    expect(indexes.get('row:number:1')).to.equal(undefined);
    const firstKey = model.keyForRow(rows[2]!);
    const secondKey = model.keyForRow(rows[0]!);
    expect(model.countSelectedInFlatPage([firstKey])).to.equal(1);
    expect(model.flatSelectionRange(firstKey, 'missing-target', () => true)).to.equal(undefined);
    expect(model.flatSelectionRange('missing-anchor', secondKey, () => true)).to.equal(undefined);
    const range = model.flatSelectionRange(firstKey, secondKey, () => true);
    expect(range?.length).to.equal(3);
  });

  it('handles primitive/null/function rows in flat data, duplicate transferred occurrence IDs in trees, and undefined query', async () => {
    const fnRow = Object.assign(() => undefined, { id: 10, label: 'FnRow' }) as unknown as Item;
    const mixed = [null, 42, fnRow, { id: 1, name: 'Ada' }] as unknown as Item[];
    const grid = await dataGrid<Item>(html`
      <lr-data-grid label="Mixed" .columns=${[{ field: 'name' }]} .data=${[{ id: 1, name: 'Ada' }]}></lr-data-grid>
    `);
    const model = (grid as unknown as GridWithModel).model;
    const directServices: GridServices<Item> = {
      rawData: mixed,
      rowLimit: 100,
      sortLimit: 100,
      effectiveDirection: 'ltr',
      effectiveLocale: 'en',
      requestRender: () => undefined,
      requestChromeRender: () => undefined,
      localize: (() => '') as GridServices<Item>['localize'],
      emit: (() => new CustomEvent('')) as unknown as GridServices<Item>['emit'],
    };
    const directSettings: GridColumnState = {
      visibility: new Map(),
      pinning: new Map(),
      widths: new Map(),
      filterId: null,
      menuId: null,
      resizeId: undefined,
      dragGhost: '',
      chooserOpen: false,
    };
    const direct = new DataGridProjection(grid as unknown as GridHost<Item>, directServices, directSettings);
    expect(direct.allSourceRows.length).to.equal(2);

    // Undefined query falls back cleanly in flat, grouped, and tree modes.
    (grid as unknown as { query: string | undefined }).query = undefined;
    expect(model.flatProcessedIndices()).to.equal(null);

    const grouped = await dataGrid<Item>(html`
      <lr-data-grid label="Grouped" row-key="id" group-by="group" paginate
        .columns=${[{ field: 'name' }, { field: 'group' }]}
        .data=${[{ id: 1, name: 'Ada', group: 'A' }, { id: 2, name: 'Lin', group: 'B' }]}
      ></lr-data-grid>
    `);
    const groupedModel = (grouped as unknown as GridWithModel).model;
    (grouped as unknown as { query: string | undefined }).query = undefined;
    expect(groupedModel.processedRows.length).to.equal(2);

    // Paginated grid with pageSize = 0 returns empty visibleRows.
    grouped.pageSize = 0;
    await grouped.updateComplete;
    expect(groupedModel.visibleRows()).to.deep.equal([]);

    // Tree mode with undefined query and duplicate occurrence ID transferred across distinct objects.
    const original: Item = { id: 1, name: 'Parent' };
    const clone: Item = { id: 2, name: 'Clone' };
    const tree = await dataGrid<Item>(html`
      <lr-data-grid label="Tree" child-rows="children"
        .columns=${[{ field: 'name' }]}
        .data=${[original]}
      ></lr-data-grid>
    `);
    const treeModel = (tree as unknown as GridWithModel).model;
    // Assign an occurrence ID to `original`, transfer it to `clone`, then pass both in tree data.
    expect(treeModel.keyForRow(original)).to.be.a('string');
    treeModel.transferRowIdentity(original, clone);
    (tree as unknown as { query: string | undefined }).query = undefined;
    tree.data = [{ id: 1, name: 'Root', children: [original, clone] }];
    await tree.updateComplete;
    expect(treeModel.allSourceRows.length).to.equal(2);
    expect(treeModel.processedRows.length).to.equal(1);
  });

  it('patches row references in place for grouped and tree grids via updateCells', async () => {
    const columns: DataGridColumn<Item>[] = [{ field: 'name' }, { field: 'group' }];
    const grouped = await dataGrid<Item>(html`
      <lr-data-grid label="GroupedPatch" row-key="id" group-by="group"
        .columns=${columns}
        .data=${[{ id: 1, name: 'Ada', group: 'A' }, { id: 2, name: 'Lin', group: 'B' }]}
      ></lr-data-grid>
    `);
    const expandBtn = grouped.shadowRoot!.querySelector<HTMLButtonElement>('[part="expand-button"]')!;
    expandBtn.click();
    await grouped.updateComplete;
    const patched = grouped.updateCells([{ rowKey: 1, columnId: 'name', value: 'Ada Patched' }]);
    expect(patched).to.equal(1);
    await grouped.updateComplete;
    expect(grouped.shadowRoot!.textContent).to.include('Ada Patched');

    // Tree grid in-place patch hits the non-flat branch of patchRowInPlace as well.
    const tree = await dataGrid<Item>(html`
      <lr-data-grid label="TreePatch" row-key="id" child-rows="children"
        .columns=${[{ field: 'name' }]}
        .data=${[{ id: 1, name: 'Parent', children: [{ id: 2, name: 'Child' }] }]}
      ></lr-data-grid>
    `);
    tree.expandRow(1);
    await tree.updateComplete;
    expect(tree.updateCells([{ rowKey: 1, columnId: 'name', value: 'Parent Patched' }])).to.equal(1);
    const treeModel = (tree as unknown as GridWithModel).model;
    const patchedItem = treeModel.displayItems[0];
    expect(patchedItem?.kind === 'row' ? patchedItem.row.name : '').to.equal('Parent Patched');

    // Direct non-flat patchRowInPlace hits the non-flat branch on grouped and tree projections.
    const groupedModel = (grouped as unknown as GridWithModel).model;
    const pos = groupedModel.patchRowInPlace(1, { id: 1, name: 'Ada Direct', group: 'A' });
    expect(pos).to.be.greaterThan(-1);
    const groupedItem = groupedModel.displayItems[pos];
    expect(groupedItem?.kind === 'row' ? groupedItem.row.name : '').to.equal('Ada Direct');
  });
});
