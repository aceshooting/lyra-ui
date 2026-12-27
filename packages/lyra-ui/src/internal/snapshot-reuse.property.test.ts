import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../test/property-options.js';
import { snapshotPublicCollection } from './collection-snapshot.js';
import { reuseSnapshot, sameSnapshot } from './snapshot-reuse.js';

const snapshot = (value: unknown): unknown => snapshotPublicCollection([value], window);
const json = fc.jsonValue({ maxDepth: 4 });

/** Replaces the last leaf or empty container below `value`, however deep, with a value it cannot equal. */
function changeDeepest(value: unknown): unknown {
  if (Array.isArray(value) && value.length > 0) return [...value.slice(0, -1), changeDeepest(value.at(-1))];
  const keys = value && typeof value === 'object' && !Array.isArray(value) ? Object.keys(value) : [];
  if (keys.length === 0) return { changed: value };
  const record = value as Record<string, unknown>;
  return { ...record, [keys.at(-1)!]: changeDeepest(record[keys.at(-1)!]) };
}

describe('snapshot reuse properties', () => {
  it('keeps the previous snapshot of a value that was copied without a change', async () => {
    await fc.assert(fc.property(json, (value) => {
      const previous = snapshot(value);
      const next = snapshot(structuredClone(value));
      expect(reuseSnapshot(previous, next) === previous).to.equal(true);
    }), propertyRuns());
  });

  it('takes the next snapshot after a change at any depth, in either direction', async () => {
    await fc.assert(fc.property(json, (value) => {
      const previous = snapshot(value);
      const next = snapshot(changeDeepest(structuredClone(value)));
      expect(reuseSnapshot(previous, next) === next, 'changed').to.equal(true);
      expect(reuseSnapshot(next, previous) === previous, 'changed back').to.equal(true);
    }), propertyRuns());
  });

  it('compares dates by value, and never treats a Map, a Set or a hole as unchanged', () => {
    const same = (left: unknown, right: unknown): boolean => sameSnapshot(snapshot(left), snapshot(right));
    const sparse = new Array<unknown>(2);
    sparse[1] = 1;
    expect(same({ at: new Date(5) }, { at: new Date(5) })).to.equal(true);
    expect(same({ at: new Date(5) }, { at: new Date(6) })).to.equal(false);
    expect(same({ at: new Date(5) }, { at: {} })).to.equal(false);
    expect(same({ at: 5 }, { at: new Date(5) })).to.equal(false);
    expect(same(new Map([['a', 1]]), new Map([['a', 2]]))).to.equal(false);
    expect(same(new Set([1]), new Set([2]))).to.equal(false);
    expect(same([undefined, 1], sparse)).to.equal(false);
    expect(same([], {})).to.equal(false);
    expect(reuseSnapshot(undefined, 1)).to.equal(1);
  });
});

it('treats a record that refuses reflection as changed', () => {
  for (const handler of [{ ownKeys: () => { throw new Error('keys'); } }, { getOwnPropertyDescriptor: () => { throw new Error('descriptor'); } }]) {
    expect(sameSnapshot({ a: 1 }, new Proxy({ a: 1 }, handler))).to.equal(false);
  }
});

it('treats records whose reflection throws as changed', () => {
  const opaque = () => new Proxy({ a: 1 }, { ownKeys: () => { throw new Error('keys'); } });
  const guarded = () => new Proxy({ a: 1 }, { getOwnPropertyDescriptor: () => { throw new Error('descriptor'); } });
  for (const make of [opaque, guarded]) expect(sameSnapshot(make(), make())).to.equal(false);
});

it('treats a record that stops answering as changed', () => {
  for (let answered = 0; answered < 6; answered += 1) {
    let reads = 0;
    const record = new Proxy({ a: 1 }, {
      getOwnPropertyDescriptor(target, key) {
        if (reads++ >= answered) throw new Error('hostile');
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    // Whether every read was answered decides the result; it never throws.
    expect(sameSnapshot(record, { a: 1 }), String(answered)).to.equal(reads <= answered);
  }
});
