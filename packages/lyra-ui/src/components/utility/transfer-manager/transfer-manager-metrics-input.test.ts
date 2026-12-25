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

it('sanitizes hostile allowedActions and actions arrays during transfer normalization', () => {
  const revoked = Proxy.revocable([], {});
  revoked.revoke();
  const rows = normalizeTransfers([
    {
      id: 'safe',
      name: 'Safe.bin',
      status: 'active',
      bytesDone: 0,
      allowedActions: ['pause', 'bogus', 'pause', 'remove'],
      actions: [
        { id: 'inspect', label: 'Inspect', icon: '🔍', disabled: false },
        { id: 'inspect', label: 'Duplicate' },
        { id: '', label: 'Empty id' },
        { id: 'blank-label', label: '   ' },
        null,
      ],
    },
    {
      id: 'hostile',
      name: 'Hostile.bin',
      status: 'active',
      bytesDone: 0,
      allowedActions: unreadable(),
      actions: unreadable(),
    },
    {
      id: 'revoked',
      name: 'Revoked.bin',
      status: 'active',
      bytesDone: 0,
      allowedActions: revoked.proxy,
      actions: revoked.proxy,
    },
  ]);
  expect(rows[0]?.allowedActions).to.deep.equal(['pause', 'remove']);
  expect(rows[0]?.actions).to.deep.equal([{ id: 'inspect', label: 'Inspect', icon: '🔍' }]);
  expect(rows[1]?.allowedActions).to.equal(undefined);
  expect(rows[1]?.actions).to.equal(undefined);
  expect(rows[2]?.allowedActions).to.equal(undefined);
  expect(rows[2]?.actions).to.equal(undefined);
});

it('offers no custom action when none of the supplied ones is usable', () => {
  const [row] = normalizeTransfers([{ id: 'a', name: 'A', status: 'active', actions: [null, { id: '' }, { label: 'No id' }] }]);
  expect(row?.id).to.equal('a');
  expect(row?.actions).to.equal(undefined);
});

it('keeps the named icon and its library on a custom action', () => {
  const [row] = normalizeTransfers([{ id: 'a', name: 'A', status: 'active', actions: [
    { id: 'open', label: 'Open', iconName: 'folder', iconLibrary: 'lucide', iconOnly: true },
    { id: 'share', label: 'Share', iconName: ' ', iconLibrary: 7 },
  ] }]);
  expect(row?.actions).to.deep.equal([
    { id: 'open', label: 'Open', iconName: 'folder', iconLibrary: 'lucide', iconOnly: true },
    { id: 'share', label: 'Share' },
  ]);
});
