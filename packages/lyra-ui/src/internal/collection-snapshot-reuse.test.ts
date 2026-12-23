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
});
