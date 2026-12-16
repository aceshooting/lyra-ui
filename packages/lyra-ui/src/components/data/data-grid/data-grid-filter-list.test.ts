import { expect } from '@open-wc/testing';
import { filterList } from './data-grid-processing.js';
import { MAX_DATA_GRID_COLUMN_ENTRIES } from './data-grid-support.js';

describe('data grid filter lists', () => {
  it('bounds a list with its own endless iterator and keeps the prefix of one that throws', () => {
    const endless = Object.assign([0], { *[Symbol.iterator]() { for (let index = 0; ; index++) yield index; } });
    expect(filterList(endless)!.length).to.equal(MAX_DATA_GRID_COLUMN_ENTRIES);
    const failing = Object.assign([0], { *[Symbol.iterator]() { yield 'a'; throw new Error('ended'); } });
    expect(filterList(failing)).to.deep.equal(['a']);
  });

  it('keeps holes, stops before an accessor without reading it, and bounds sets', () => {
    const holed: unknown[] = ['a'];
    holed[2] = 'c';
    expect(filterList(holed)!.length).to.equal(3);
    expect(1 in filterList(holed)!).to.equal(false);
    let reads = 0;
    const guarded: unknown[] = ['a', 'b', 'c'];
    Object.defineProperty(guarded, 1, { get() { reads++; return 'b'; } });
    expect(filterList(guarded)).to.deep.equal(['a']);
    expect(reads).to.equal(0);
    expect(filterList(new Set(['x', 'y']))).to.deep.equal(['x', 'y']);
    expect(filterList({})).to.equal(undefined);
  });
});
