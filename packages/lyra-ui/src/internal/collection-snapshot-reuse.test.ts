import { expect } from '@open-wc/testing';
import { snapshotEventDetail, snapshotPublicCollection } from './collection-snapshot.js';

type Row = Readonly<Record<string, unknown>>;
const snapshot = (rows: unknown, options?: Parameters<typeof snapshotPublicCollection>[2]) =>
  snapshotPublicCollection(rows, window, options) as readonly Row[];

describe('collection snapshots assigned again', () => {
  it('keeps owned flat records and copies only the new ones', () => {
    const first = snapshot([{ id: 'a', count: 1, note: null }, { id: 'b' }]);
    const added = { id: 'c' };
    const second = snapshot([...first, added]);
    expect(second.map((row, index) => row === [...first, added][index])).to.deep.equal([true, true, false]);
    expect(second.map(row => row['id'])).to.deep.equal(['a', 'b', 'c']);
    expect(second.every(row => Object.isFrozen(row))).to.equal(true);
  });

  it('copies records the caller froze and owned records holding objects', () => {
    const frozen = Object.freeze({ id: 'a' });
    expect(snapshot([frozen])[0] === frozen).to.equal(false);
    const nested = snapshot([{ id: 'a', tags: ['x'] }]);
    const again = snapshot(nested);
    expect(again[0] === nested[0]).to.equal(false);
    expect(again).to.deep.equal(nested);
  });

  it('gives event details their own copy of owned records', () => {
    const [row] = snapshot([{ id: 'a' }]);
    const detail = snapshotEventDetail({ row }, window) as { readonly row: Row };
    expect(detail.row === row).to.equal(false);
    expect(detail).to.deep.equal({ row: { id: 'a' } });
    expect(Object.isFrozen(detail.row)).to.equal(true);
  });

  it('spends the same value budget for a kept record as for a copied one', () => {
    const source = Array.from({ length: 4 }, (_, id) => ({ id, name: `Row ${id}` }));
    const limits = { nodes: 7 };
    const copied = snapshot(source, { limits });
    expect(copied.length).to.equal(2);
    expect(snapshot(snapshot(source), { limits }).length).to.equal(copied.length);
  });

  it('applies a record policy and the target realm to owned records', () => {
    const owned = snapshot([{ id: 'a', secret: 1 }]);
    const filtered = snapshot(owned, { recordKey: key => (key === 'secret' ? 'omit' : 'copy') });
    expect(filtered).to.deep.equal([{ id: 'a' }]);
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const realm = frame.contentWindow as Window & typeof globalThis;
      const moved = snapshotPublicCollection(owned, realm) as readonly Row[];
      expect(Object.getPrototypeOf(moved[0]) === realm.Object.prototype).to.equal(true);
    } finally {
      frame.remove();
    }
  });

  it('reuses owned flat records carrying readonly Date snapshots without re-cloning them on append', () => {
    const first = snapshot([
      { id: '1', text: 'hello', timestamp: new Date(1_700_000_000_000) },
      { id: '2', text: 'world', timestamp: new Date(1_700_000_001_000) },
    ]);
    const added = { id: '3', text: 'next', timestamp: new Date(1_700_000_002_000) };
    const second = snapshot([...first, added]);
    expect(second[0] === first[0]).to.equal(true);
    expect(second[1] === first[1]).to.equal(true);
    expect(second[0]!['timestamp'] === first[0]!['timestamp']).to.equal(true);
    expect(second[2] === added).to.equal(false);
    expect((second[2]!['timestamp'] as Date).getTime()).to.equal(1_700_000_002_000);
    expect(() => (second[0]!['timestamp'] as Date).setTime(0)).to.throw(TypeError);

    // Event details still receive their own detached copies.
    const detail = snapshotEventDetail({ entry: first[0] }, window) as { readonly entry: Row };
    expect(detail.entry === first[0]).to.equal(false);
    expect(detail.entry['timestamp'] === first[0]!['timestamp']).to.equal(false);
    expect((detail.entry['timestamp'] as Date).getTime()).to.equal(1_700_000_000_000);

    // Standalone owned Date snapshots reuse identity inside owned collections too.
    const dates = snapshotPublicCollection([new Date(1000)], window) as readonly Date[];
    const datesAgain = snapshotPublicCollection([...dates, new Date(2000)], window) as readonly Date[];
    expect(datesAgain[0] === dates[0]).to.equal(true);
    expect(datesAgain[1]!.getTime()).to.equal(2000);

    // Budget accounting matches copied records, and cross-realm snapshots re-instantiate in the target realm.
    const budgetTest = snapshot(first, { limits: { nodes: 4 } });
    expect(budgetTest.length).to.equal(1);
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const realm = frame.contentWindow as Window & typeof globalThis;
      const moved = snapshotPublicCollection(first, realm) as readonly Row[];
      expect(moved[0] === first[0]).to.equal(false);
      expect(Object.getPrototypeOf(moved[0]) === realm.Object.prototype).to.equal(true);
      expect(moved[0]!['timestamp'] instanceof realm.Date).to.equal(true);
    } finally {
      frame.remove();
    }
  });
});
