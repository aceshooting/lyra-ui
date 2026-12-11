import { expect } from '@open-wc/testing';
import { snapshotPublicCollection, writeNormalizedOwnedCollection } from './collection-snapshot.js';
import { LyraElement } from './lyra-element.js';
import { tag } from './prefix.js';

class FacadeHost extends LyraElement {}
customElements.define(tag('facade-host-test'), FacadeHost);

describe('collection snapshot facades', () => {
  it('exposes read-only map and set views that mirror their contents', () => {
    const map = snapshotPublicCollection(new Map([['a', 1], ['b', 2]])) as ReadonlyMap<string, number>;
    const seen: unknown[] = [];
    const thisArg = { tag: 'ctx' };
    map.forEach(function (this: unknown, value, key, owner) { seen.push([value, key, owner === map, this === thisArg]); }, thisArg);
    expect(seen).to.deep.equal([[1, 'a', true, true], [2, 'b', true, true]]);
    expect(map.size).to.equal(2);
    expect(map.get('b')).to.equal(2);
    expect(map.has('c')).to.equal(false);
    expect([...map.keys()]).to.deep.equal(['a', 'b']);
    expect([...map.values()]).to.deep.equal([1, 2]);
    expect([...map.entries()]).to.deep.equal([['a', 1], ['b', 2]]);
    expect([...map]).to.deep.equal([['a', 1], ['b', 2]]);

    const set = snapshotPublicCollection(new Set(['x', 'y'])) as ReadonlySet<string>;
    const entries: unknown[] = [];
    set.forEach(function (this: unknown, value, key, owner) { entries.push([value, key, owner === set, this === thisArg]); }, thisArg);
    expect(entries).to.deep.equal([['x', 'x', true, true], ['y', 'y', true, true]]);
    expect(set.size).to.equal(2);
    expect(set.has('y')).to.equal(true);
    expect([...set.keys()]).to.deep.equal(['x', 'y']);
    expect([...set.values()]).to.deep.equal(['x', 'y']);
    expect([...set.entries()]).to.deep.equal([['x', 'x'], ['y', 'y']]);
    expect([...set]).to.deep.equal(['x', 'y']);
  });

  it('does not let a revoked collection cross by identity', () => {
    const { proxy, revoke } = Proxy.revocable([], {});
    revoke();
    expect(snapshotPublicCollection(proxy)).to.deep.equal([]);
    expect(snapshotPublicCollection(null)).to.equal(null);
    expect(snapshotPublicCollection(3)).to.equal(3);
  });

  it('runs a normalized write once per property and clears its tracking', () => {
    const host = document.createElement(tag('facade-host-test')) as FacadeHost;
    const order: string[] = [];
    writeNormalizedOwnedCollection(host, 'rows', () => {
      order.push('outer');
      writeNormalizedOwnedCollection(host, 'rows', () => order.push('inner'));
      writeNormalizedOwnedCollection(host, 'other', () => order.push('other'));
    });
    writeNormalizedOwnedCollection(host, 'rows', () => order.push('again'));
    expect(order).to.deep.equal(['outer', 'inner', 'other', 'again']);
    expect(() => writeNormalizedOwnedCollection(host, 'rows', () => { throw new Error('boom'); })).to.throw('boom');
    writeNormalizedOwnedCollection(host, 'rows', () => order.push('after'));
    expect(order.at(-1)).to.equal('after');
  });
});

it('retains the detached map or set prefix after a later entry exceeds the depth limit', () => {
  const first = { label: 'first' };
  const last = { deep: { nested: { label: 'too far' } } };
  const map = new Map<string, typeof first | typeof last>([['first', first], ['last', last]]);
  const set = new Set([first, last]);
  for (const source of [map, set]) {
    const losses: unknown[] = [];
    const results: unknown[] = [];
    const saved = snapshotPublicCollection(source, undefined, { limits: { depth: 2 },
      onTruncate: loss => losses.push(loss), onResult: result => results.push(result),
    }) as ReadonlyMap<string, typeof first> | ReadonlySet<typeof first>;
    expect(losses).to.deep.equal([{ kept: 'oldest', retained: 1, source: 2 }]);
    expect(results).to.deep.equal([{ invalid: false, truncated: true }]);
    expect(Array.from(saved.values()).map(value => value.label)).to.deep.equal(['first']);
    expect(Array.from(saved.values())[0] === first).to.equal(false);
    expect(Object.isFrozen(Array.from(saved.values())[0])).to.equal(true);
  }
});

it('reapplies a lower nested entry limit to previously snapshotted collections without losing sibling data', () => {
  const members = ['first', 'second', 'third'];
  const map = snapshotPublicCollection(new Map(members.map(key => [key, { key }])));
  const set = snapshotPublicCollection(new Set(members));
  const results: unknown[] = [];
  const rootLosses: unknown[] = [];
  const output = snapshotPublicCollection({ map, set, sameMap: map, sameSet: set, name: 'catalog' }, undefined, {
    limits: { entries: 2 },
    onResult: result => results.push(result),
    onTruncate: loss => rootLosses.push(loss),
  }) as { map: ReadonlyMap<string, { key: string }>; set: ReadonlySet<string>; sameMap: unknown; sameSet: unknown; name: string };
  expect([...output.map.keys()]).to.deep.equal(['first', 'second']);
  expect([...output.set]).to.deep.equal(['first', 'second']);
  expect(output.map === output.sameMap && output.set === output.sameSet).to.equal(true);
  expect(output.name).to.equal('catalog');
  expect(rootLosses).to.deep.equal([]);
  expect(results).to.deep.equal([{ invalid: false, truncated: true }]);
});

it('publishes the retained prefix and reports its size if a collection iterator stops yielding entries', () => {
  for (const kind of ['map', 'set'] as const) {
    const data = [{ label: 'first' }, { label: 'second' }];
    const source = kind === 'map' ? new Map(data.map(item => [item.label, item])) : new Set(data);
    const iterator = kind === 'map' ? Map.prototype.entries.call(source) : Set.prototype.values.call(source);
    const prototype: object = Object.getPrototypeOf(iterator);
    const descriptor = Object.getOwnPropertyDescriptor(prototype, 'next')!;
    const original = descriptor.value as (this: object) => IteratorResult<unknown>;
    const failures: unknown[] = [];
    const losses: unknown[] = [];
    // The truncated native iterator must not break other collection traversals in the same realm.
    let interrupted: object | undefined;
    let retained: ReadonlyMap<string, typeof data[number]> | ReadonlySet<typeof data[number]>;
    try {
      Object.defineProperty(prototype, 'next', { ...descriptor, value: function (this: object) {
        if (this === interrupted) throw new Error('Iterator closed');
        const result = original.call(this);
        if (!result.done && (kind === 'map' ? (result.value as [string, unknown])[1] : result.value) === data[0]) {
          interrupted = this;
        }
        return result;
      } });
      retained = snapshotPublicCollection(source, undefined, {
        onResult: result => failures.push(result),
        onTruncate: loss => losses.push(loss),
      }) as typeof retained;
    } finally { Object.defineProperty(prototype, 'next', descriptor); }
    expect([...retained.values()].map(item => item.label)).to.deep.equal(['first']);
    expect([...retained.values()][0] === data[0]).to.equal(false);
    expect(losses).to.deep.equal([{ kept: 'oldest', retained: 1, source: 2 }]);
    expect(failures).to.deep.equal([{ invalid: false, truncated: true }]);
    expect(source.size).to.equal(2);
  }
});

it('reports when scanning sparse entries exhausts the work available for a nested collection', () => {
  const rows = new Array<unknown>(4);
  rows[2] = ['nested'];
  let laterReads = 0;
  Object.defineProperty(rows, '3', { get() { laterReads++; return 'unreachable'; } });
  const losses: unknown[] = [];
  const results: unknown[] = [];
  const saved = snapshotPublicCollection(rows, undefined, {
    limits: { nodes: 2 },
    onResult: result => results.push(result),
    onTruncate: loss => losses.push(loss),
  }) as unknown[];
  expect(saved.length).to.equal(2);
  expect(Object.keys(saved)).to.deep.equal([]);
  expect(saved).to.be.frozen;
  expect(laterReads).to.equal(0);
  expect(losses).to.deep.equal([{ kept: 'oldest', retained: 2, source: 4 }]);
  expect(results).to.deep.equal([{ invalid: false, truncated: true }]);
});
