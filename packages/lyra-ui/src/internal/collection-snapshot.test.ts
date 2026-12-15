import { expect } from '@open-wc/testing';
import { LyraElement } from './lyra-element.js';
import { collectionSupport, snapshotEventDetail, snapshotPublicCollection, publicCollectionTruncation, collectionTruncationWarningKey } from './collection-snapshot.js';
import { tag } from './prefix.js';

class BoundedCollections extends LyraElement {
  protected static override collectionSupport = collectionSupport;
  protected static override ownedCollectionProperties = ['rows', 'items', 'registry'];
  protected static override identityCollectionProperties = ['items', 'registry'];
  protected static appendOrderedCollectionProperties = ['items'];
  protected static readonly ownedCollectionLimits = {
    rows: { entries: 2 }, items: { entries: 2 }, registry: { entries: 2 },
  };
  static override properties = { rows: { attribute: false }, items: { attribute: false }, registry: { attribute: false } };
  declare rows: readonly unknown[];
  declare items: readonly unknown[];
  declare registry: ReadonlyMap<number, object>;
}
customElements.define(tag('bounded-collections-test'), BoundedCollections);

class SmallerCollections extends BoundedCollections {
  protected static override readonly ownedCollectionLimits = {
    rows: { entries: 1 }, items: { entries: 1 }, registry: { entries: 1 },
  };
}
customElements.define(tag('smaller-collections-test'), SmallerCollections);

class ReentrantSetterHost extends LyraElement {
  protected static override collectionSupport = collectionSupport;
  protected static override ownedCollectionProperties = ['rows'];
  static override properties = { rows: { attribute: false } };
  private _rows: readonly string[] = Object.freeze([]);
  writes = 0;
  replacement: readonly string[] = ['replaced'];
  get rows(): readonly string[] { return this._rows; }
  set rows(value: readonly string[]) {
    this.writes += 1;
    this._rows = value;
    if (value[0] === 'trigger') this.rows = this.replacement;
  }
}
customElements.define(tag('reentrant-setter-host-test'), ReentrantSetterHost);

class PrototypeEventNameHost extends LyraElement {
  protected static override collectionSupport = collectionSupport;
  protected static override immutableEventDetails = ['toString', 'constructor', 'lr-custom'];
  protected static override identityEventDetailProperties = { 'lr-custom': ['item'] };
  protected static override identityEventDetailCollectionItems = { 'lr-custom': ['items'] };
}
customElements.define(tag('prototype-event-name-host-test'), PrototypeEventNameHost);
const warnings = (globalThis as typeof globalThis & { litIssuedWarnings?: Set<string> }).litIssuedWarnings;
for (const element of ['bounded-collections-test', 'smaller-collections-test'])
  for (const name of ['rows', 'items', 'registry'])
    warnings?.add(collectionTruncationWarningKey(tag(element), name));

it('applies declared ceilings before cloning and retains the enrolled end', () => {
  const el = new BoundedCollections();
  el.rows = [1, 2, 3];
  expect(el.rows).to.deep.equal([1, 2]);
  el.items = [1, 2, 3];
  expect(el.items).to.deep.equal([2, 3]);
  expect(publicCollectionTruncation(el, 'items')).to.deep.equal({ kept: 'newest', retained: 2, source: 3 });
  el.registry = new Map([[1, {}], [2, {}], [3, {}]]);
  expect(el.registry.size).to.equal(2);
});

it('constructs detached records and arrays without per-entry defineProperty calls', () => {
  const original = Object.defineProperty;
  let calls = 0;
  let result: unknown;
  const el = new BoundedCollections();
  try {
    Object.defineProperty = ((...args: Parameters<typeof Object.defineProperty>) => {
      calls += 1;
      return original(...args);
    }) as typeof Object.defineProperty;
    result = snapshotPublicCollection([{ label: 'one' }, { label: 'two' }]);
    el.items = [{ label: 'one' }, { label: 'two' }];
  } finally {
    Object.defineProperty = original;
  }
  expect(calls).to.equal(0);
  expect(result).to.deep.equal([{ label: 'one' }, { label: 'two' }]);
});

it('tracks assigned source objects weakly', () => {
  const original = globalThis.WeakRef;
  const source = [1];
  let sourceReferences = 0;
  try {
    globalThis.WeakRef = class<T extends WeakKey> extends original<T> {
      constructor(value: T) {
        super(value);
        if (value === source) sourceReferences += 1;
      }
    };
    new BoundedCollections().rows = source;
  } finally {
    globalThis.WeakRef = original;
  }
  expect(sourceReferences).to.equal(1);
});

it('does not invoke array accessors or species during identity admission', () => {
  const el = new BoundedCollections();
  let reads = 0;
  const source = [1, 2];
  Object.defineProperty(source, '0', { get() { reads += 1; return 3; } });
  Object.defineProperty(source, 'constructor', { get() { reads += 1; return Array; } });
  el.items = source;
  expect(reads).to.equal(0);
  expect(Object.hasOwn(el.items, 0)).to.equal(false);
  expect(el.items[1]).to.equal(2);
});

it('admits changed nested records on a fresh appended array even with a shared prefix', () => {
  const record = { nested: { value: 1 } };
  const first = snapshotPublicCollection([record]) as typeof record[];
  record.nested.value = 2;
  const next = snapshotPublicCollection([record, { nested: { value: 3 } }]) as typeof record[];
  expect(first[0]!.nested.value).to.equal(1);
  expect(next[0]!.nested.value).to.equal(2);
});

it('keeps prototype-named fields as frozen own data properties', () => {
  const source = JSON.parse('{"__proto__":{"value":1},"constructor":2}');
  const result = snapshotPublicCollection([source]) as Record<string, unknown>[];
  expect(Object.hasOwn(result[0]!, '__proto__')).to.equal(true);
  expect(result[0]!['__proto__']).to.deep.equal({ value: 1 });
  expect(Object.getPrototypeOf(result[0])).to.equal(Object.prototype);
  expect(Object.isFrozen(result[0])).to.equal(true);
  expect(Object.isFrozen(result)).to.equal(true);
});

it('retains genuine Files from either document and rejects an unbranded Blob prototype', () => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  try {
    const view = frame.contentWindow as Window & typeof globalThis;
    const local = new File(['a'], 'local.txt');
    const foreign = new view.File(['b'], 'foreign.txt');
    expect(view.Blob === Blob).to.equal(false);
    for (const owner of [window, view]) {
      const detail = snapshotEventDetail({ files: [local, foreign] }, owner) as { files: readonly File[] };
      expect(detail?.files[0] === local).to.equal(true);
      expect(detail?.files[1] === foreign).to.equal(true);
      expect(snapshotEventDetail({ files: [Object.create(view.Blob.prototype)] }, owner)).to.equal(null);
    }
  } finally {
    frame.remove();
  }
});

it('uses subclass limits for inherited accessors without changing base admission', () => {
  const base = new BoundedCollections();
  const child = new SmallerCollections();
  base.rows = [1, 2, 3];
  child.rows = [1, 2, 3];
  child.items = [1, 2, 3];
  expect(base.rows).to.deep.equal([1, 2]);
  expect(child.rows).to.deep.equal([1]);
  expect(child.items).to.deep.equal([3]);
});

it('fails closed on a revoked Proxy without throwing', () => {
  const { proxy, revoke } = Proxy.revocable({ a: 1 }, {});
  revoke();
  expect(() => snapshotPublicCollection([proxy])).not.to.throw();
  expect(snapshotPublicCollection([proxy])).to.deep.equal([undefined]);
});

it('keeps the newer assignment record when an owned property setter re-entrantly assigns a replacement', () => {
  const el = new ReentrantSetterHost();
  const trigger = ['trigger'];
  const replacement = ['replaced'];
  el.replacement = replacement;

  el.rows = trigger;
  expect(el.rows).to.deep.equal(['replaced']);
  const writesAfterTrigger = el.writes;
  expect(writesAfterTrigger).to.equal(2);

  // Rebinding the inner replacement source is a no-op because its record was not overwritten.
  el.rows = replacement;
  expect(el.writes).to.equal(writesAfterTrigger);

  // Rebinding the superseded outer trigger source is NOT treated as an unchanged rebind.
  el.replacement = ['replaced-again'];
  el.rows = trigger;
  expect(el.writes).to.equal(writesAfterTrigger + 2);
  expect(el.rows).to.deep.equal(['replaced-again']);
});

it('marks budget.truncated when a nested Map or Set loses entries to omission or an interrupted iterator', () => {
  const rejected = new Uint8Array([1]);
  for (const nested of [
    new Map<unknown, unknown>([[rejected, 'bad'], ['ok', 1]]),
    new Set<unknown>([rejected, 'ok']),
  ]) {
    const results: Array<{ invalid: boolean; truncated: boolean }> = [];
    const snapshot = snapshotPublicCollection({ nested }, undefined, {
      onResult: (result) => results.push(result),
    }) as { nested: ReadonlyMap<unknown, unknown> | ReadonlySet<unknown> };
    expect(snapshot.nested.size).to.equal(1);
    expect(results).to.deep.equal([{ invalid: true, truncated: true }]);
  }
});

it('guards identityEventDetailProperties and identityEventDetailCollectionItems against Object.prototype keys', () => {
  const host = new PrototypeEventNameHost();
  for (const name of ['toString', 'constructor']) {
    const detail = collectionSupport.snapshotEvent(host, name, { count: 1 }) as { count: number };
    expect(detail).to.deep.equal({ count: 1 });
    expect(Object.isFrozen(detail)).to.equal(true);
  }
});
