import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-chip-group.js';
import type { LyraChipGroup } from '../../lr-chip-group.js';

const throwing = { toString() { throw new Error('no text'); } };

it('reads values from any iterable and survives hostile input', async () => {
  const el = await fixture<LyraChipGroup>(html`<lr-chip-group selection="multiple"></lr-chip-group>`);
  const read = (value: unknown): string[] => {
    el.value = value as string[];
    return [...(el.value as readonly string[] ?? [])];
  };
  expect(read(new Set(['a', 'b']))).to.deep.equal(['a', 'b']);
  expect(read(['a', throwing, 'c'])).to.deep.equal(['a', 'c']);
  expect(read((function* () { yield 'x'; yield throwing; throw new Error('stop'); })())).to.deep.equal(['x']);
  const sparse: string[] = [];
  sparse[4_000_000] = 'far';
  sparse[2] = 'near';
  expect(read(sparse)).to.deep.equal(['near', 'far']);
  const revoked = Proxy.revocable([], {});
  revoked.revoke();
  for (const hostile of [
    revoked.proxy, {}, [],
    { get [Symbol.iterator]() { throw new Error('no iterator'); } },
    { [Symbol.iterator]() { throw new Error('no start'); } },
    { [Symbol.iterator]: () => ({}) },
  ]) expect(read(hostile)).to.deep.equal([]);
  await el.updateComplete;
});
