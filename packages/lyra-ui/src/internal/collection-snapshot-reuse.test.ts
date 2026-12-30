import { expect } from '@open-wc/testing';
import { property } from 'lit/decorators.js';
import { collectionSupport, snapshotEventDetail, snapshotPublicCollection } from './collection-snapshot.js';
import { LyraElement } from './lyra-element.js';
import { tag } from './prefix.js';

type Row = Readonly<Record<string, unknown>>;
const snapshot = (rows: unknown, options?: Parameters<typeof snapshotPublicCollection>[2]) =>
  snapshotPublicCollection(rows, window, options) as readonly Row[];

const REFRESH_ROOT_TAG = tag('snapshot-refresh-root-test');
class RefreshableRoot extends LyraElement {
  protected static override collectionSupport = collectionSupport;
  protected static override readonly ownedCollectionProperties = ['items'];
  readonly updates: unknown[] = [];
  @property({ attribute: false, hasChanged: (next, prev) => next !== prev }) items: readonly Row[] = [];
  override requestUpdate(name?: PropertyKey, oldValue?: unknown): void {
    if (name === 'items') this.updates?.push(oldValue);
    super.requestUpdate(name, oldValue);
  }
}
if (!customElements.get(REFRESH_ROOT_TAG)) customElements.define(REFRESH_ROOT_TAG, RefreshableRoot);

describe('collection snapshots assigned again', () => {
  it('keeps owned flat records and copies only the new ones', () => {
    const first = snapshot([{ id: 'a', count: 1, note: null }, { id: 'b' }]);
    const added = { id: 'c' };
    const second = snapshot([...first, added]);
    expect(second.map((row, index) => row === [...first, added][index])).to.deep.equal([true, true, false]);
    expect(second.map(row => row['id'])).to.deep.equal(['a', 'b', 'c']);
    expect(second.every(row => Object.isFrozen(row))).to.equal(true);
  });

  it('copies records the caller froze (including frozen outer records holding live inner objects) and reuses owned nested records', () => {
    const liveInner = { count: 1 };
    const frozen = Object.freeze({ id: 'a', nested: liveInner });
    const copied = snapshot([frozen]);
    expect(copied[0] === frozen).to.equal(false);
    expect(copied[0]!['nested'] === liveInner).to.equal(false);
    liveInner.count = 2;
    expect((copied[0]!['nested'] as Row)['count']).to.equal(1);
    expect(Object.isFrozen(copied[0]!['nested'])).to.equal(true);

    const nested = snapshot([{ id: 'a', tags: ['x'], meta: { count: 1, when: new Date(1000) } }]);
    const again = snapshot([...nested, { id: 'b', tags: ['y'] }]);
    expect(again[0] === nested[0]).to.equal(true);
    expect(again[0]!['tags'] === nested[0]!['tags']).to.equal(true);
    expect(again[0]!['meta'] === nested[0]!['meta']).to.equal(true);
    expect(again[1]!['id']).to.equal('b');
    expect(Object.isFrozen(again[1]!['tags'])).to.equal(true);
  });

  it('reuses nested owned entries on streaming updates with O(1) freezes and still enforces tighter limits and target realms', () => {
    const initial = snapshot(Array.from({ length: 40 }, (_, i) => ({
      type: 'tool-result',
      id: `p-${i}`,
      result: { callId: `c-${i}`, output: { count: i, rows: [1, 2, 3, 4] } },
    })));
    let freezeCalls = 0;
    const origFreeze = Object.freeze;
    Object.freeze = ((v: unknown) => { freezeCalls += 1; return origFreeze(v); }) as typeof Object.freeze;
    try {
      let current = initial;
      for (let k = 0; k < 20; k += 1) {
        current = snapshot([...current.slice(0, -1), { type: 'text', text: `chunk ${k}` }]);
      }
      expect(current[0] === initial[0]).to.equal(true);
      expect(current[38] === initial[38]).to.equal(true);
    } finally {
      Object.freeze = origFreeze;
    }
    // Each chunk freezes only the new outer array and the 1 new tail record (2 freezes/chunk = 40),
    // never re-cloning the 39 unchanged nested parts (~3,100+ freezes without nested reuse).
    expect(freezeCalls).to.be.lessThan(80);

    // Tighter node, entry and depth limits still apply identically to owned nested snapshots.
    const nestedSource = Array.from({ length: 4 }, (_, id) => ({ id, tags: ['a', 'b', 'c'] }));
    const ownedNested = snapshot(nestedSource);
    for (const limits of [{ nodes: 11 }, { entries: 2 }, { depth: 1 }] as const) {
      const fromRaw = snapshot(nestedSource, { limits });
      const fromOwned = snapshot(ownedNested, { limits });
      expect(fromOwned, JSON.stringify(limits)).to.deep.equal(fromRaw);
    }

    // Event details never share nested owned snapshots with component state.
    const detail = snapshotEventDetail({ entry: ownedNested[0] }, window) as { readonly entry: Row };
    expect(detail.entry === ownedNested[0]).to.equal(false);
    expect(detail.entry['tags'] === ownedNested[0]!['tags']).to.equal(false);

    // Cross-realm snapshots recreate nested arrays and records in the destination realm.
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const realm = frame.contentWindow as Window & typeof globalThis;
      const moved = snapshotPublicCollection(ownedNested, realm) as readonly Row[];
      expect(moved[0] === ownedNested[0]).to.equal(false);
      expect(Object.getPrototypeOf(moved[0]) === realm.Object.prototype).to.equal(true);
      expect(moved[0]!['tags'] instanceof realm.Array).to.equal(true);
    } finally {
      frame.remove();
    }

    // Cyclic and aliased graphs still round-trip cleanly without breaking alias identity or budgets.
    const shared = { k: 1, m: 2 };
    const cyclic: Record<string, unknown> = { id: 'loop' };
    cyclic['self'] = cyclic;
    const graphFirst = snapshot([{ a: shared, b: shared }, cyclic]);
    const graphSecond = snapshot([...graphFirst]);
    expect(graphSecond[0]!['a'] === graphSecond[0]!['b']).to.equal(true);
    expect(graphSecond[1]!['self'] === graphSecond[1]).to.equal(true);
  });

  it('produces a fresh root container on reassignment while reusing owned children, and enforces exact budgets on empty nested objects and sparse arrays', () => {
    const owned = snapshot([{ id: 'a', tags: ['x', 'y'] }]);
    const sameRoot = snapshot(owned);
    expect(sameRoot === owned, 'depth-0 root array stays fresh for custom hasChanged/retry callers').to.equal(false);
    expect(sameRoot[0] === owned[0], 'owned nested child record is reused').to.equal(true);
    expect(sameRoot[0]!['tags'] === owned[0]!['tags'], 'owned nested child array is reused').to.equal(true);

    // A component with a custom `hasChanged: (next, prev) => next !== prev` (like `lr-context-meter`)
    // still sees a fresh root array when an app reassigns the same owned collection.
    const el = document.createElement(REFRESH_ROOT_TAG) as RefreshableRoot;
    el.items = [{ id: 'a', tags: ['x'] }];
    const firstRoot = el.items;
    const countBefore = el.updates.length;
    el.items = firstRoot;
    expect(el.items === firstRoot, 'custom hasChanged property receives fresh root container').to.equal(false);
    expect(el.items[0] === firstRoot[0], 'nested owned child still reused').to.equal(true);
    expect(el.updates.length).to.equal(countBefore + 1);

    // Empty nested objects/arrays, Dates and sparse arrays with trailing holes still honor
    // `budget.remaining <= 0` identically to raw inputs.
    const sparseNumbers = new Array<number>(4);
    sparseNumbers[0] = 1;
    const sparseObjects = new Array<Row>(4);
    sparseObjects[0] = { a: 1 };
    const edgeCases: unknown[] = [
      [{ a: {} }],
      [[{}]],
      [{ a: 1, b: {}, c: 2 }],
      [sparseNumbers],
      [sparseObjects],
      [{ m: new Map([['a', { x: 1 }], ['b', { y: 2 }]]) }],
      [{ a: { x: 1 }, m: new Map([['k', { y: 2 }]]) }],
      [{ s: new Set([{ x: 1 }, { y: 2 }]) }],
      [{ a: { x: 1 }, s: new Set([{ y: 2 }]) }],
      [{ m: new Map([['outer', new Map([['inner', { k: 1, z: 2 }]])]]) }],
    ];
    for (const source of edgeCases) {
      const first = snapshotPublicCollection(source, window);
      for (let nodes = 1; nodes <= 6; nodes += 1) {
        const fromRaw = snapshotPublicCollection(source, window, { limits: { nodes } });
        const fromOwned = snapshotPublicCollection(first, window, { limits: { nodes } });
        expect(fromOwned, `nodes=${nodes}`).to.deep.equal(fromRaw);
      }
      for (const limits of [{ entries: 1 }, { entries: 2 }, { depth: 1 }, { depth: 2 }, { depth: 3 }] as const) {
        const fromRaw = snapshotPublicCollection(source, window, { limits });
        const fromOwned = snapshotPublicCollection(first, window, { limits });
        expect(fromOwned, JSON.stringify(limits)).to.deep.equal(fromRaw);
      }
    }
    // Detached DOMRect snapshots become 8-key plain objects; parents holding a DOMRect must not
    // inherit a sibling's or nested value's owned metadata, and must match an unowned copy across limits.
    for (const source of [[{ r: new DOMRect(1, 2, 3, 4) }], [{ a: { x: 1 }, r: new DOMRect(1, 2, 3, 4) }]]) {
      const first = snapshot(source);
      const unowned = structuredClone(first);
      expect(snapshot(first)[0] === first[0], 'record containing detached DOMRect is not owned-reused').to.equal(false);
      for (let nodes = 1; nodes <= 14; nodes += 1) {
        expect(snapshot(first, { limits: { nodes } }), `domrect nodes=${nodes}`)
          .to.deep.equal(snapshot(unowned, { limits: { nodes } }));
      }
      for (const limits of [{ entries: 1 }, { depth: 1 }, { depth: 2 }, { depth: 3 }] as const) {
        expect(snapshot(first, { limits }), `domrect ${JSON.stringify(limits)}`)
          .to.deep.equal(snapshot(unowned, { limits }));
      }
    }
  });

  it('cuts kept records at a limit exactly where a full copy is cut', () => {
    const dated = [{ when: new Date(1) }];
    const below = [{}, { a: new Date(1) }];
    const raw = { tags: ['x', 'y'], when: new Date(1) };
    const row = snapshot([raw])[0]!;
    const array = [{ a: 1 }];
    const owned = snapshotPublicCollection(array, window) as readonly Row[];
    type Shared = (first: Row, second: Row) => boolean;
    const cases: [string, readonly unknown[], readonly unknown[], Shared?][] = [
      ['a date', snapshot(dated), dated],
      ['a date below another row', snapshot(below), below],
      ['a date referenced again after its record', [row, row['when']], [raw, raw.when],
        (first, second) => first['when'] === second],
      ['a child referenced again after its record', [row, { ref: row['tags'] }], [raw, { ref: raw.tags }],
        (first, second) => first['tags'] === second['ref']],
      ['a child referenced again before its record', [{ ref: row['tags'] }, row], [{ ref: raw.tags }, raw],
        (first, second) => first['ref'] === second['tags']],
      ['a flat child in a kept array', [owned[0], owned], [array[0], array],
        (first, second) => first === second[0]],
    ];
    for (const [name, source, original, shared] of cases) {
      for (const retain of ['oldest', 'newest'] as const) {
        for (const depth of [1, 2, 3, 4]) for (let nodes = 1; nodes <= 12; nodes += 1) {
          const outcome = (input: readonly unknown[]) => {
            const reports: unknown[] = [];
            const copy = snapshot(input, {
              limits: { nodes, depth }, retain,
              onResult: result => reports.push(result),
              onTruncate: cut => reports.push({ cut }),
              onReject: rejected => reports.push({ rejected }),
            });
            const [first, second] = copy;
            return { copy: JSON.stringify(copy), reports, shared: first && second && shared?.(first, second) };
          };
          expect(outcome(source), `${name} ${retain} nodes=${nodes} depth=${depth}`)
            .to.deep.equal(outcome(original));
        }
      }
    }
  });

  it('visits each key once when a record policy copies an owned date near a limit', () => {
    const [when] = snapshotPublicCollection([new Date(1)], window) as readonly Date[];
    const visited: string[] = [];
    const copy = snapshot([{ when }, { n: 1 }], {
      limits: { nodes: 3 },
      recordKey: key => {
        visited.push(key);
        return visited.length === 1 ? 'copy' : 'omit';
      },
    });
    expect(visited).to.deep.equal(['when']);
    expect(copy.length).to.equal(1);
    expect(copy[0]!['when'] === when).to.equal(true);
  });

  it('uses the original retention choice when a shared child makes another row fit', () => {
    const [row] = snapshot([{ tags: ['x', 'y'] }]);
    let reads = 0;
    const copy = snapshot([row, { ref: row!['tags'] }, { id: 3 }], {
      limits: { nodes: 6 },
      get retain(): 'oldest' | 'newest' {
        reads += 1;
        return reads === 1 ? 'oldest' : 'newest';
      },
    });
    expect(reads).to.equal(1);
    expect(copy.length).to.equal(2);
    expect(copy[0]!['tags'] === copy[1]!['ref']).to.equal(true);
  });

  it('keeps a part shared that an unreadable or refused value replaced or left behind', () => {
    const refuse = (): never => { throw new Error('unreadable'); };
    const unreadable = (): unknown => new Proxy([], { getOwnPropertyDescriptor: refuse });
    const cases: [string, unknown][] = [
      ['an unreadable array', unreadable()],
      ['an unreadable array inside an array', [unreadable(), 1]],
      ['an array with an unreadable record', [new Proxy({}, { ownKeys: refuse }), { a: 1 }]],
      ['an array with a value that cannot be copied', [{ a: new Uint8Array(1) }, { a: 1 }]],
      ['a map with an unreadable record', new Map<string, unknown>([['a', new Proxy({}, { ownKeys: refuse })], ['b', { a: 1 }]])],
      ['a record without a prototype', Object.assign(Object.create(null) as object, { a: 1 })],
    ];
    for (const [name, part] of cases) {
      const [row] = snapshot([{ before: { a: 1 }, part, after: { a: 2 } }], { nestedArrayPrefix: true });
      const again = snapshot([row, row!['part'], row!['after']], { nestedArrayPrefix: true }) as readonly unknown[];
      const copied = again[0] as Row;
      expect(copied['part'] === again[1], name).to.equal(true);
      expect(copied['after'] === again[2], name).to.equal(true);
    }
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
    const source = first.map((row) => ({ ...row, timestamp: new Date(1000) }));
    for (const [nodes, kept] of [[4, 0], [5, 1]] as const) {
      expect(snapshot(source, { limits: { nodes } }).length).to.equal(kept);
      expect(snapshot(first, { limits: { nodes } }).length).to.equal(kept);
    }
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
