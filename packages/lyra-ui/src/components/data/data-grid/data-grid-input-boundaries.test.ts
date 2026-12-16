import { expect, html } from '@open-wc/testing';
import '../../lr-data-grid.js';
import { sameFilterState } from './data-grid-support.js';
import type { DataGridColumn, DataGridKey } from './data-grid-types.js';
import { type Person, columns, dataGrid, rows } from '../../../../test/data-grid.js';

describe('lr-data-grid untrusted column input', () => {
  it('admits a column with an own undefined member or a numeric undefined-sort policy and drops unusable ones', async () => {
    const grid = await dataGrid(html`<lr-data-grid label="People" .data=${rows}></lr-data-grid>`);
    grid.columns = [
      { field: 'name', label: undefined },
      { field: 'team', sortUndefined: 1 },
      { field: 'score', sortUndefined: -1 },
      { id: 'policy', field: 'id', sortUndefined: 0 },
      { field: 5 },
      { id: '   ', field: 'name' },
      null,
      'name',
      [],
    ] as unknown as DataGridColumn<Person>[];
    const admitted = grid.columns;
    expect(admitted.map((column) => column.id ?? column.field)).to.deep.equal(['name', 'team', 'score', 'policy']);
    expect(admitted[0]!.label).to.equal(undefined);
    expect(admitted[1]!.sortUndefined).to.equal(1);
    expect(admitted[2]!.sortUndefined).to.equal(-1);
    expect(admitted[3]!.sortUndefined, 'an unknown policy is dropped while the column stays').to.equal(undefined);
  });

  it('treats columns that are not a list as no columns and recovers when a list is assigned', async () => {
    const grid = await dataGrid(html`<lr-data-grid label="People" .columns=${columns} .data=${rows}></lr-data-grid>`);
    expect(grid.columns.length).to.equal(columns.length);
    for (const value of [null, 5, 'name', { length: 1, 0: { field: 'name' } }]) {
      grid.columns = value as unknown as DataGridColumn<Person>[];
      expect(grid.columns.length, String(value)).to.equal(0);
    }
    grid.columns = columns;
    expect(grid.columns.length).to.equal(columns.length);
  });
});

describe('lr-data-grid selected key snapshots', () => {
  it('reads keys from any iterable, skipping unusable ones, and clears them for a value that is not iterable', async () => {
    const grid = await dataGrid(html`<lr-data-grid label="People" .columns=${columns} .data=${rows}></lr-data-grid>`);
    grid.selectedRowKeys = new Set<unknown>([2, 'x', 2, '', '   ', Number.NaN, null, {}]) as unknown as DataGridKey[];
    expect([...grid.selectedRowKeys]).to.deep.equal([2, 'x']);
    for (const value of [5, null, undefined, {}, 'text']) {
      grid.selectedRowKeys = [2, 'x'];
      expect([...grid.selectedRowKeys], 'primed').to.deep.equal([2, 'x']);
      grid.selectedRowKeys = value as unknown as DataGridKey[];
      expect([...grid.selectedRowKeys], String(value)).to.deep.equal([]);
    }
  });
});

describe('lr-data-grid bounded, descriptor-safe input copies', () => {
  it('snapshots select editor options as a bounded, frozen, descriptor-safe copy', async () => {
    const option = { value: 's', label: 'Small' };
    let reads = 0;
    const huge = new Proxy(new Array<unknown>(200_000), {
      get(target, key, receiver) {
        reads += 1;
        return Reflect.get(target, key, receiver);
      },
      getOwnPropertyDescriptor(target, key) {
        reads += 1;
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    const revoked = Proxy.revocable([option], {});
    revoked.revoke();
    const grid = await dataGrid(html`<lr-data-grid label="People" .data=${rows}></lr-data-grid>`);
    grid.columns = [
      { field: 'name', editor: 'select', editorOptions: [option] },
      { field: 'team', editor: 'select', editorOptions: huge as never },
      { field: 'score', editor: 'select', editorOptions: revoked.proxy },
    ];
    expect(grid.columns.map((column) => column.field)).to.deep.equal(['name', 'team', 'score']);
    const kept = grid.columns[0]!.editorOptions!;
    option.label = 'Mutated';
    expect(kept[0]!.label).to.equal('Small');
    expect(Object.isFrozen(kept[0])).to.equal(true);
    expect(reads).to.be.at.most(10_010);
    expect(grid.columns[1]!.editorOptions!.length).to.equal(0);
  });

  it('keeps open-ended number ranges, ignores non-numeric facets, and tolerates Symbol cells', async () => {
    const scoreRange: DataGridColumn<Person>[] = [
      { field: 'name', label: 'Name' },
      { field: 'score', label: 'Score', filterType: 'number-range' },
    ];
    const grid = await dataGrid(html`<lr-data-grid label="People" .columns=${scoreRange} .data=${rows}></lr-data-grid>`);
    grid.filters = [{ id: 'score', value: [8, undefined] }];
    await grid.updateComplete;
    expect(grid.filteredCount).to.equal(2);
    grid.setState(grid.getState());
    await grid.updateComplete;
    expect(grid.filteredCount, 'a persisted open upper bound stays open').to.equal(2);

    type Loose = { id: number; v: unknown };
    const looseColumns: DataGridColumn<Loose>[] = [{ field: 'v', label: 'V' }];
    const loose = await dataGrid<Loose>(html`<lr-data-grid label="Loose" .columns=${looseColumns}
      .data=${[{ id: 1, v: '' }, { id: 2, v: null }, { id: 3, v: 5 }, { id: 4, v: '9' }, { id: 5, v: true }, { id: 6, v: Symbol('s') }]}></lr-data-grid>`);
    const facets = loose.getColumnFacets('v');
    expect(facets.minMax).to.deep.equal([5, 9]);
    expect(facets.uniqueValues.size).to.equal(6);
  });

  it('ignores malformed persisted key lists and reads only known own data fields of state maps', async () => {
    const grid = await dataGrid(html`<lr-data-grid label="People" row-key="id" selectable="multiple"
      child-rows="children" .columns=${columns} .data=${rows}></lr-data-grid>`);
    grid.selectedRowKeys = [2];
    grid.expandedRowKeys = [1];
    await grid.updateComplete;
    grid.setState({ selectedRowKeys: 'bad' as never, expandedRowKeys: { 0: 3 } as never });
    expect(grid.selectedRowKeys).to.deep.equal([2]);
    expect(grid.expandedRowKeys).to.deep.equal([1]);

    let getterCalls = 0;
    const widths = { team: 140, ['__proto__']: 1 } as Record<string, number>;
    Object.defineProperty(widths, 'name', {
      enumerable: true,
      get() {
        getterCalls += 1;
        throw new Error('hostile width');
      },
    });
    grid.setState({ widths });
    expect(getterCalls).to.equal(0);
    expect(grid.getState().widths).to.deep.equal({ team: 140 });
  });

  it('bounds selectedRows and filter-list copies and survives revoked proxies', async () => {
    const grid = await dataGrid(html`<lr-data-grid label="People" row-key="id" selectable="multiple"
      .columns=${columns} .data=${rows}></lr-data-grid>`);
    let reads = 0;
    const backing = new Array<unknown>(250_000);
    backing[0] = rows[1];
    const counted = new Proxy(backing, {
      get(target, key, receiver) {
        reads += 1;
        return Reflect.get(target, key, receiver);
      },
      getOwnPropertyDescriptor(target, key) {
        reads += 1;
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
      has(target, key) {
        reads += 1;
        return Reflect.has(target, key);
      },
    });
    grid.selectedRows = counted as never;
    expect(grid.selectedRowKeys).to.deep.equal([2]);
    expect(reads).to.be.at.most(200_010);

    const revoked = Proxy.revocable([rows[0]], {});
    revoked.revoke();
    expect(() => { grid.selectedRows = revoked.proxy as never; }).not.to.throw();

    reads = 0;
    const values = new Array<unknown>(50_000);
    values[0] = 'Runtime';
    const countedValues = new Proxy(values, {
      get(target, key, receiver) {
        reads += 1;
        return Reflect.get(target, key, receiver);
      },
      getOwnPropertyDescriptor(target, key) {
        reads += 1;
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
      has(target, key) {
        reads += 1;
        return Reflect.has(target, key);
      },
    });
    grid.filters = [{ id: 'team', value: countedValues }];
    expect(reads).to.be.at.most(10_010);
    const kept = grid.filters[0]!.value as readonly unknown[];
    expect(kept.length).to.equal(10_000);
    expect(kept[0]).to.equal('Runtime');
    expect(Object.isFrozen(kept)).to.equal(true);
    await grid.updateComplete;
    expect(grid.filteredCount).to.equal(1);
  });
});

describe('lr-data-grid open-ended filter ranges', () => {
  const scoreRange: DataGridColumn<Person>[] = [
    { field: 'name', label: 'Name' },
    { field: 'score', label: 'Score', filterType: 'number-range' },
  ];

  it('applies a range whose open bound gets closed, or whose closed bound gets opened', async () => {
    const grid = await dataGrid(html`<lr-data-grid label="People" .columns=${scoreRange} .data=${rows}></lr-data-grid>`);
    const shown = (): number => grid.shadowRoot!.querySelectorAll('[part~="row"]').length;
    // eslint-disable-next-line no-sparse-arrays
    grid.filters = [{ id: 'score', value: [, 9] }];
    await grid.updateComplete;
    expect([grid.filteredCount, shown()]).to.deep.equal([2, 2]);
    const held = grid.filters;
    // eslint-disable-next-line no-sparse-arrays
    grid.filters = [{ id: 'score', value: [, 9] }];
    expect(grid.filters === held, 'an equal sparse range is not a change').to.equal(true);

    grid.filters = [{ id: 'score', value: [8, 9] }];
    expect(grid.filters[0]!.value).to.deep.equal([8, 9]);
    await grid.updateComplete;
    expect([grid.filteredCount, shown()]).to.deep.equal([1, 1]);

    // eslint-disable-next-line no-sparse-arrays
    grid.filters = [{ id: 'score', value: [, 9] }];
    await grid.updateComplete;
    expect([grid.filteredCount, shown()]).to.deep.equal([2, 2]);
  });

  it('compares filter lists position by position, holes included', () => {
    const state = (value: unknown) => [{ id: 'score', value }];
    expect(sameFilterState(state(new Array(2)), state([1, 2]))).to.equal(false);
    expect(sameFilterState(state([1, 2]), state(new Array(2)))).to.equal(false);
    expect(sameFilterState(state(new Array(2)), state([undefined, undefined]))).to.equal(false);
    expect(sameFilterState(state(new Array(2)), state(new Array(2)))).to.equal(true);
    expect(sameFilterState(state([1, Number.NaN]), state([1, Number.NaN]))).to.equal(true);
  });

  it('falls back to the alias key list when the canonical persisted one is malformed', async () => {
    const grid = await dataGrid(html`<lr-data-grid label="People" row-key="id" selectable="multiple"
      .columns=${columns} .data=${rows}></lr-data-grid>`);
    grid.setState({ selectedRowKeys: 'corrupt' as never, selectedKeys: [1] });
    await grid.updateComplete;
    expect([...grid.selectedRowKeys]).to.deep.equal([1]);
  });
});
