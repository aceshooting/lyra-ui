import { expect } from '@open-wc/testing';
import { normalizeTransfers, sampleTransfers, type TransferSample } from './transfer-manager-metrics.js';

const unreadable = (): unknown => new Proxy([], { getOwnPropertyDescriptor: () => { throw new Error('unreadable'); } });

it('reads no transfers from values that are not readable lists', () => {
  const revoked = Proxy.revocable([], {});
  revoked.revoke();
  for (const value of [null, 'a', { 0: { id: 'a' } }, revoked.proxy, unreadable()]) {
    expect(normalizeTransfers(value)).to.deep.equal([]);
  }
  const rows = normalizeTransfers([{ id: 'a', name: 'A', status: 'active' }, { id: 'b', name: 'B', status: 'active', bytesDone: 5, bytesTotal: 4 }]);
  expect(rows.map(({ id, bytesDone }) => [id, bytesDone])).to.deep.equal([['a', 0], ['b', 4]]);
});

it('keeps no speed for an interval too short to measure', () => {
  const sample = (elapsed: number, bytesDone: number): TransferSample => {
    const [before] = normalizeTransfers([{ id: 'a', name: 'A', status: 'active', bytesDone: 0 }]);
    const start = sampleTransfers([before!], new Map(), 0);
    return sampleTransfers([{ ...before!, bytesDone }], start, elapsed).get('a')!;
  };
  expect(sample(Number.MIN_VALUE, Number.MAX_SAFE_INTEGER).bytesPerSecond).to.equal(undefined);
  expect(sample(1000, 500).bytesPerSecond).to.equal(500);
  expect(sample(500, 500).bytesPerSecond).to.equal(1000);
});
