import { expect } from '@open-wc/testing';
import { snapshotPublicCollection, type CollectionTruncation } from './collection-snapshot.js';

type Result = { invalid: boolean; truncated: boolean };
function snapshot(value: unknown, limits: { nodes?: number; entries?: number } = {}): { value: unknown; result: Result; loss: CollectionTruncation[] } {
  const results: Result[] = [];
  const loss: CollectionTruncation[] = [];
  const copy = snapshotPublicCollection(value, window, {
    limits, onResult: entry => results.push(entry), onTruncate: entry => loss.push(entry),
  } as Parameters<typeof snapshotPublicCollection>[2]);
  expect(results).to.have.length(1);
  return { value: copy, result: results[0]!, loss };
}

describe('collection snapshots of exhausted or unstable values', () => {
  it('marks a nested collection truncated only when entries were left unread', () => {
    for (const [full, bad] of [
      [new Map([['a', 1], ['b', 2], ['c', 3]]), new Map<unknown, unknown>([['a', 1], ['b', new Uint8Array(1)]])],
      [new Set([1, 2, 3]), new Set<unknown>([1, new Uint8Array(1)])],
    ] as const) {
      const cut = snapshot([{ nested: full }], { entries: 2 });
      expect(cut.result.truncated).to.equal(true);
      const complete = snapshot([{ nested: bad }], { entries: 4 });
      expect(complete.result).to.deep.equal({ invalid: true, truncated: false });
    }
  });

  it('never throws for a record whose prototype stops being readable part-way', () => {
    for (let readable = 0; readable < 8; readable++) {
      let reads = 0;
      const unstable = new Proxy({ a: 1, b: 2, c: 3, d: 4 }, {
        getPrototypeOf(target) { if (reads++ >= readable) throw new Error('unreadable'); return Reflect.getPrototypeOf(target); },
      });
      const copy = snapshot(unstable, { nodes: 1 }).value;
      expect(Object.keys(copy as object), `after ${readable} reads`).to.deep.equal([]);
    }
  });
});
