import { expect } from '@open-wc/testing';
import { RowSlotPool } from './row-slot-pool.js';

const rows = (...identities: string[]): Array<{ identity: string; slotId: number }> =>
  identities.map((identity) => ({ identity, slotId: -1 }));
const assign = (pool: RowSlotPool, identities: string[], focused?: Element): number[] => {
  const next = rows(...identities);
  pool.assign(next, focused);
  return next.map((row) => row.slotId);
};

it('keeps surviving rows in place and reuses freed slots in order', () => {
  const pool = new RowSlotPool();
  expect(assign(pool, ['a', 'b', 'c'])).to.deep.equal([0, 1, 2]);
  expect(assign(pool, ['c', 'd', 'e'])).to.deep.equal([2, 0, 1]);
  pool.clear();
  expect(assign(pool, ['c'])).to.deep.equal([0]);
});

it('does not recycle a focused departing row, and stays bounded when that repeats', () => {
  const pool = new RowSlotPool();
  let [slot] = assign(pool, ['row-0']);
  for (let index = 1; index <= 50; index += 1) {
    const element = document.createElement('div');
    pool.ref(slot!)(element);
    const previous = slot!;
    [slot] = assign(pool, [`row-${index}`], element);
    expect(slot, 'the focused row unmounts').to.not.equal(previous);
    pool.ref(previous)(undefined);
    expect(slot, 'two slots alternate').to.be.lessThan(2);
  }
});
