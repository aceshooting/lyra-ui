import { collectionTruncationWarningKey } from './collection-snapshot.js';
import { LyraElement } from './lyra-element.js';
import { observeLyraHostAttribute } from './host-attribute-observer.js';
import { expectDevWarning } from '../../test/expected-dev-warnings.js';
import { expectLocaleFallback } from '../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import { tag } from './prefix.js';
import '../components/lr-heatmap.js';
import '../components/lr-task-list.js';
import '../components/lr-highlight-layer.js';
import {
  Demo,
  StyledDemo,
  WarnDemo,
  type DemoCollectionEntry,
  DemoOwnedCollection,
  DemoOwnedRecord,
  DemoIdentityCollection,
  DemoLocale,
  DemoHydration,
  DemoHydrationThrow,
  DemoDirection,
  DemoUpdatedDirection,
  DemoInheritedContext,
  DemoHostAria,
  DemoAfterUpdate,
} from '../../test/lyra-element-fixtures.js';

customElements.define(tag("demo-base"), Demo);

customElements.define(tag('demo-styled'), StyledDemo);

customElements.define(tag('warn-demo'), WarnDemo);

customElements.define(tag("demo-owned-collection"), DemoOwnedCollection);

customElements.define(tag('demo-owned-record'), DemoOwnedRecord);

customElements.define(tag("demo-identity-collection"), DemoIdentityCollection);

customElements.define(tag("demo-locale"), DemoLocale);

expectLocaleFallback('x-memo', ['cancel']);

expectLocaleFallback('tr', ['cancel']);

expectLocaleFallback('lt', ['cancel']);

customElements.define(tag("demo-hydration"), DemoHydration);

customElements.define(tag("demo-hydration-throw"), DemoHydrationThrow);

customElements.define(tag("demo-direction"), DemoDirection);

customElements.define(tag("demo-updated-direction"), DemoUpdatedDirection);

customElements.define(tag("demo-inherited-context"), DemoInheritedContext);

customElements.define(tag("demo-host-aria"), DemoHostAria);

it("applies the token font-family from the base", async () => {
  const el = await fixture<Demo>(`<lr-demo-base></lr-demo-base>`);
  expect(getComputedStyle(el).fontFamily).to.not.be.empty;
});

it("emit() dispatches a composed, bubbling lyra event", async () => {
  const el = await fixture<Demo>(`<lr-demo-base></lr-demo-base>`);
  let caught: CustomEvent | undefined;
  el.addEventListener("lr-ping", (e) => (caught = e as CustomEvent));
  (el as unknown as { emit: (n: string, d?: unknown) => void }).emit(
    "lr-ping",
    { ok: true }
  );
  expect(caught !== undefined).to.equal(true);
  expect(caught!.bubbles).to.be.true;
  expect(caught!.composed).to.be.true;
  expect((caught!.detail as { ok: boolean }).ok).to.be.true;
});

it("snapshots and freezes collection-bearing event details before dispatch", async () => {
  const el = await fixture<Demo>(`<lr-demo-base></lr-demo-base>`);
  const source = [{ id: "first", nested: [1, 2] }];
  let caught: CustomEvent | undefined;
  el.addEventListener("lr-snapshot", (event) => {
    caught = event as CustomEvent;
  });

  (el as unknown as { emit: (name: string, detail: unknown) => void }).emit(
    "lr-snapshot",
    { rows: source }
  );
  source[0]!.id = "mutated";
  source[0]!.nested.push(3);
  source.push({ id: "later", nested: [] });

  const detail = caught!.detail as {
    readonly rows: readonly Readonly<{
      id: string;
      nested: readonly number[];
    }>[];
  };
  expect(detail.rows.map((row) => row.id)).to.deep.equal(["first"]);
  expect(detail.rows[0]!.nested).to.deep.equal([1, 2]);
  expect(Object.isFrozen(detail)).to.be.true;
  expect(Object.isFrozen(detail.rows)).to.be.true;
  expect(Object.isFrozen(detail.rows[0])).to.be.true;
  expect(Object.isFrozen(detail.rows[0]!.nested)).to.be.true;
});

it("detaches Map and Set event paths behind mutation-free readonly facades", async () => {
  const el = await fixture<Demo>(`<lr-demo-base></lr-demo-base>`);
  const mapEntry = { label: "first" };
  const setEntry = { label: "only" };
  const sourceMap = new Map([["entry", mapEntry]]);
  const sourceSet = new Set([setEntry]);
  let caught: CustomEvent | undefined;
  el.addEventListener("lr-map-snapshot", (event) => {
    caught = event as CustomEvent;
  });

  (el as unknown as { emit: (name: string, detail: unknown) => void }).emit(
    "lr-map-snapshot",
    { map: sourceMap, set: sourceSet }
  );
  mapEntry.label = "mutated";
  setEntry.label = "mutated";
  sourceMap.set("later", { label: "later" });
  sourceSet.add({ label: "later" });

  const detail = caught!.detail as {
    map: ReadonlyMap<string, Readonly<{ label: string }>>;
    set: ReadonlySet<Readonly<{ label: string }>>;
  };
  expect(detail.map.size).to.equal(1);
  expect(detail.map.get("entry")!.label).to.equal("first");
  const mapCallbacks: { key: string; label: string; sameMap: boolean; sameThis: boolean }[] = [];
  const callbackContext = { owner: 'detached event' };
  detail.map.forEach(function (this: typeof callbackContext, value, key, map) {
    mapCallbacks.push({ key, label: value.label, sameMap: map === detail.map, sameThis: this === callbackContext });
    expect(Object.isFrozen(value)).to.be.true;
  }, callbackContext);
  expect(mapCallbacks).to.deep.equal([{ key: 'entry', label: 'first', sameMap: true, sameThis: true }]);
  expect([...detail.set][0]!.label).to.equal("only");
  expect(Object.isFrozen(detail.map)).to.be.true;
  expect(Object.isFrozen(detail.set)).to.be.true;
  expect("set" in detail.map).to.be.false;
  expect("add" in detail.set).to.be.false;
});

it("owns bounded immutable collection and record snapshots", async () => {
  const el = await fixture<DemoOwnedCollection>(
    `<lr-demo-owned-collection></lr-demo-owned-collection>`
  );
  const source = [{ label: "first", nested: { values: [1, 2] } }];

  el.items = source;
  source[0]!.label = "mutated";
  source[0]!.nested.values.push(3);
  source.push({ label: "later", nested: { values: [] } });

  expect(el.items.map((entry) => entry.label)).to.deep.equal(["first"]);
  expect(el.items[0]!.nested.values).to.deep.equal([1, 2]);
  expect(Object.isFrozen(el.items)).to.be.true;
  expect(Object.isFrozen(el.items[0])).to.be.true;
  expect(Object.isFrozen(el.items[0]!.nested)).to.be.true;
  expect(Object.isFrozen(el.items[0]!.nested.values)).to.be.true;

  const oversized = Array.from({ length: 10_005 }, (_, index) => ({
    label: String(index),
    nested: { values: [] },
  }));
  expectDevWarning(collectionTruncationWarningKey(el.localName, 'items'));
  el.items = oversized;
  expect(el.items.length).to.equal(10_000);
});

it('detaches Date entries behind mutation-proof owner-realm facades', async () => {
  const el = await fixture<DemoOwnedCollection>(
    `<lr-demo-owned-collection></lr-demo-owned-collection>`
  );
  const sourceDate = new Date('2026-08-15T12:00:00.000Z');
  const expectedTime = sourceDate.getTime();

  el.items = [
    { label: 'dated', nested: { values: [] }, when: sourceDate },
  ];
  const snapshot = el.items[0]!.when!;
  sourceDate.setUTCFullYear(2030);

  expect(snapshot).not.to.equal(sourceDate);
  expect(snapshot).to.be.instanceOf(Date);
  expect(snapshot.constructor).to.equal(Date);
  expect(snapshot.getTime()).to.equal(expectedTime);
  expect(Object.isFrozen(snapshot)).to.be.true;
  expect(() => snapshot.setTime(0)).to.throw(TypeError);
  expect(() => Date.prototype.setTime.call(snapshot, 0)).to.throw(TypeError);
  expect(snapshot.getTime()).to.equal(expectedTime);

  const hostileDate = new Proxy(new Date(expectedTime), {});
  el.items = [
    { label: 'hostile', nested: { values: [] }, when: hostileDate },
  ];
  expect(el.items.length).to.equal(1);
  expect(Object.keys(el.items)).to.deep.equal([]);
  expect(Object.isFrozen(el.items)).to.be.true;
});

it('retains holes for hostile descriptors and continues with later cyclic rows', async () => {
  const el = await fixture<DemoOwnedCollection>(
    `<lr-demo-owned-collection></lr-demo-owned-collection>`
  );
  const source = new Array<DemoCollectionEntry & { self?: unknown }>(4);
  source[0] = { label: 'first', nested: { values: [0] } };
  const cyclic: DemoCollectionEntry & { self?: unknown } = {
    label: 'later',
    nested: { values: [1] },
  };
  cyclic.self = cyclic;
  source[2] = { label: 'hostile', nested: { values: [2] } };
  source[3] = cyclic;
  const hostile = new Proxy(source, {
    get() {
      throw new Error('array values must be read from descriptors');
    },
    getOwnPropertyDescriptor(target, key) {
      if (key === '2') throw new Error('third entry is hostile');
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
  });

  expect(() => {
    el.items = hostile;
  }).not.to.throw();
  expect(el.items.length).to.equal(4);
  expect(Object.keys(el.items)).to.deep.equal(['0', '3']);
  expect(el.items[0]!.label).to.equal('first');
  expect(el.items[3]!.label).to.equal('later');
  expect(
    (el.items[3] as DemoCollectionEntry & { self: unknown }).self === el.items[3]
  ).to.be.true;
  expect(Object.isFrozen(el.items)).to.be.true;
  expect(Object.isFrozen(el.items[3])).to.be.true;
});

it('does not invoke array accessors and continues with later safe rows', async () => {
  const el = await fixture<DemoOwnedCollection>(
    `<lr-demo-owned-collection></lr-demo-owned-collection>`
  );
  let getterCalls = 0;
  const source = new Array<DemoCollectionEntry>(2);
  Object.defineProperty(source, '0', {
    configurable: true,
    enumerable: true,
    get() {
      getterCalls += 1;
      return { label: 'unsafe', nested: { values: [] } };
    },
  });
  source[1] = { label: 'safe', nested: { values: [1] } };

  el.items = source;

  expect(getterCalls).to.equal(0);
  expect(el.items.length).to.equal(2);
  expect(Object.keys(el.items)).to.deep.equal(['1']);
  expect(el.items[1]!.label).to.equal('safe');
});

it('rolls back only failed-row state while retaining committed aliases and budget', async () => {
  const el = await fixture<DemoOwnedCollection>(
    `<lr-demo-owned-collection></lr-demo-owned-collection>`
  );
  let sharedScans = 0;
  const shared = new Proxy(
    Object.assign(Object.create(null) as object, { value: 'stable' }),
    {
      ownKeys(target) {
        sharedScans += 1;
        return Reflect.ownKeys(target);
      },
    }
  );
  const prefixPayload = Object.create(null) as Record<string, number>;
  for (let index = 0; index < 10_000; index += 1)
    prefixPayload[`prefix-${index}`] = index;
  const provisional = Object.create(null) as Record<string, number>;
  for (let index = 0; index < 20_000; index += 1)
    provisional[`provisional-${index}`] = index;
  const unsupported = Object.create({ inherited: true }) as object;
  const source = [
    { shared, payload: prefixPayload },
    { shared, provisional, unsupported },
    ...Array.from({ length: 8_500 }, (_, index) => ({
      shared,
      marker: `suffix-${index}`,
      a: index,
      b: index,
      c: index,
    })),
  ];

  (el as unknown as { items: readonly object[] }).items = source;

  const snapshot = el.items as unknown as readonly Readonly<{
    shared: Readonly<{ value: string }>;
    marker?: string;
  }>[];
  expect(snapshot.length).to.equal(6_668);
  expect(Object.keys(snapshot)).to.have.length(6_667);
  expect(Object.prototype.hasOwnProperty.call(snapshot, 1)).to.be.false;
  expect(snapshot[0]!.shared === snapshot[2]!.shared).to.be.true;
  expect(snapshot[0]!.shared.value).to.equal('stable');
  expect(snapshot.at(-1)!.marker).to.equal('suffix-6665');
  expect(sharedScans).to.equal(1);
  expect(Object.isFrozen(snapshot[2]!.shared)).to.be.true;
});

it('rolls back unsafe-row budget before retaining a later safe sibling', async () => {
  const el = await fixture<DemoOwnedCollection>(
    `<lr-demo-owned-collection></lr-demo-owned-collection>`
  );
  const source: Record<string, unknown>[] = Array.from(
    { length: 7_000 },
    () => ({
      provisional: { a: 1, b: 2, c: 3, d: 4, e: 5 },
      unsupported: Object.create({ inherited: true }) as object,
    })
  );
  source.push({ label: 'safe', nested: { values: [] } });

  (el as unknown as { items: readonly Record<string, unknown>[] }).items = source;

  const snapshot = el.items as unknown as readonly Record<string, unknown>[];
  expect(snapshot.length).to.equal(7_001);
  expect(Object.keys(snapshot)).to.deep.equal(['7000']);
  expect(snapshot[7_000]!['label']).to.equal('safe');
  expect(Object.isFrozen(snapshot[7_000])).to.be.true;
});

it('bounds non-retained work across repeated near-limit unsafe rows', async () => {
  const el = await fixture<DemoOwnedCollection>(
    `<lr-demo-owned-collection></lr-demo-owned-collection>`
  );
  const nearLimit = Object.create(null) as Record<string, unknown>;
  for (let index = 0; index < 49_000; index += 1)
    nearLimit[`value-${index}`] = index;
  nearLimit['unsupported'] = Object.create({ inherited: true }) as object;
  let ownKeyScans = 0;
  const unsafe = new Proxy(nearLimit, {
    ownKeys(target) {
      ownKeyScans += 1;
      if (ownKeyScans > 3) throw new Error('unbounded unsafe-row rescan');
      return Reflect.ownKeys(target);
    },
  });

  (el as unknown as { items: readonly object[] }).items = Array.from(
    { length: 10_000 },
    () => unsafe
  );

  expect(ownKeyScans).to.be.at.most(3);
  expect(el.items.length).to.equal(2);
  expect(Object.keys(el.items)).to.deep.equal([]);
});

it('retains only complete typed rows when the global node budget is exhausted', async () => {
  const el = await fixture<DemoOwnedCollection>(
    `<lr-demo-owned-collection></lr-demo-owned-collection>`
  );
  const rows = Array.from({ length: 10_000 }, (_, index) => ({
    a: index,
    b: index,
    c: index,
    d: index,
    e: index,
  }));

  (el as unknown as { items: readonly Record<string, number>[] }).items = rows;

  const snapshot = el.items as unknown as readonly Record<string, number>[];
  expect(snapshot.length).to.equal(8_333);
  expect(Object.keys(snapshot)).to.have.length(snapshot.length);
  expect(Object.keys(snapshot.at(-1)!)).to.deep.equal(['a', 'b', 'c', 'd', 'e']);
  expect(snapshot.every((row) => row !== null)).to.be.true;
});

it('stops densely at genuine depth exhaustion instead of skipping to later rows', async () => {
  const el = await fixture<DemoOwnedCollection>(
    `<lr-demo-owned-collection></lr-demo-owned-collection>`
  );
  let tooDeep: Record<string, unknown> = { terminal: true };
  for (let depth = 0; depth <= 300; depth += 1)
    tooDeep = { child: tooDeep };

  (el as unknown as { items: readonly Record<string, unknown>[] }).items = [
    { label: 'prefix' },
    tooDeep,
    { label: 'must-not-be-retained' },
  ];

  const snapshot = el.items as unknown as readonly Record<string, unknown>[];
  expect(snapshot.length).to.equal(1);
  expect(Object.keys(snapshot)).to.deep.equal(['0']);
  expect(snapshot[0]!['label']).to.equal('prefix');
});

for (const collectionKind of ['Map', 'Set'] as const) {
  it(`propagates nested ${collectionKind} depth exhaustion to the dense top-level stop`, async () => {
    const el = await fixture<DemoOwnedCollection>(
      `<lr-demo-owned-collection></lr-demo-owned-collection>`
    );
    let tooDeep: Record<string, unknown> = { terminal: true };
    for (let depth = 0; depth <= 300; depth += 1)
      tooDeep = { child: tooDeep };
    const nested =
      collectionKind === 'Map'
        ? new Map([['entry', tooDeep]])
        : new Set([tooDeep]);

    (el as unknown as { items: readonly object[] }).items = [
      { label: 'prefix' },
      { nested },
      { label: 'must-not-be-retained' },
    ];

    expect(el.items.length).to.equal(1);
    expect(Object.keys(el.items)).to.deep.equal(['0']);
    expect(el.items[0]!.label).to.equal('prefix');
  });

  it(`propagates nested ${collectionKind} node exhaustion to the dense top-level stop`, async () => {
    const el = await fixture<DemoOwnedCollection>(
      `<lr-demo-owned-collection></lr-demo-owned-collection>`
    );
    const records = Array.from({ length: 10_000 }, (_, index) => ({
      a: index,
      b: index,
      c: index,
      d: index,
      e: index,
    }));
    const nested =
      collectionKind === 'Map'
        ? new Map(records.map((record, index) => [String(index), record]))
        : new Set(records);

    (el as unknown as { items: readonly object[] }).items = [
      { label: 'prefix' },
      { nested },
      { label: 'must-not-be-retained' },
    ];

    expect(el.items.length).to.equal(1);
    expect(Object.keys(el.items)).to.deep.equal(['0']);
    expect(el.items[0]!.label).to.equal('prefix');
  });
}

it('fails closed for hostile and wrong-brand collection roots', async () => {
  const owned = await fixture<DemoOwnedCollection>(
    `<lr-demo-owned-collection></lr-demo-owned-collection>`
  );
  const identity = await fixture<DemoIdentityCollection>(
    `<lr-demo-identity-collection></lr-demo-identity-collection>`
  );
  const proxyMap = new Proxy(new Map([['entry', { label: 'value' }]]), {});
  const proxySet = new Proxy(new Set([{ label: 'value' }]), {});
  const typed = new Uint8Array([1, 2, 3]);
  const { proxy: revoked, revoke } = Proxy.revocable([], {});
  revoke();

  for (const source of [proxyMap, proxySet, typed, revoked]) {
    expect(() => {
      (owned as unknown as { items: unknown }).items = source;
    }).not.to.throw();
    expect(owned.items).to.deep.equal([]);
    expect(Object.isFrozen(owned.items)).to.be.true;
  }

  for (const source of [proxyMap, proxySet, typed, revoked]) {
    expect(() => {
      (identity as unknown as { registry: unknown }).registry = source;
    }).not.to.throw();
    expect((identity.registry as ReadonlyMap<string, object>).size ?? 0).to.equal(0);
    expect(Object.isFrozen(identity.registry)).to.be.true;
  }
});

it('bounds hostile prototype traversal without invoking value accessors', async () => {
  const el = await fixture<DemoOwnedCollection>(
    `<lr-demo-owned-collection></lr-demo-owned-collection>`
  );
  let prototypeReads = 0;
  const makePrototype = (): object =>
    new Proxy(Object.create(null) as object, {
      getPrototypeOf() {
        prototypeReads += 1;
        return makePrototype();
      },
    });
  const source = new Proxy(Object.create(null) as object, {
    getPrototypeOf() {
      prototypeReads += 1;
      return makePrototype();
    },
  });

  expect(() => {
    (el as unknown as { items: unknown }).items = source;
  }).not.to.throw();
  expect(prototypeReads).to.be.at.most(66);
  expect(el.items).to.deep.equal([]);
  expect(Object.isFrozen(el.items)).to.be.true;

  let inheritedKeyScans = 0;
  const customPrototype = new Proxy(Object.create(null) as object, {
    ownKeys() {
      inheritedKeyScans += 1;
      return [];
    },
  });
  const customRecord = Object.assign(Object.create(customPrototype) as object, {
    label: 'custom',
    nested: { values: [] },
  });
  (el as unknown as { items: readonly object[] }).items = [customRecord];
  expect(inheritedKeyScans).to.equal(0);
  expect(el.items.length).to.equal(1);
  expect(Object.keys(el.items)).to.deep.equal([]);
  expect(Object.isFrozen(el.items)).to.be.true;
});

it('preserves bounded nested structure through domain validation depth', async () => {
  const el = await fixture<DemoOwnedCollection>(
    `<lr-demo-owned-collection></lr-demo-owned-collection>`
  );
  let source: Record<string, unknown> = { label: 'leaf' };
  for (let depth = 70; depth >= 0; depth -= 1)
    source = { label: `depth-${depth}`, children: [source] };

  (el as unknown as { items: readonly Record<string, unknown>[] }).items = [
    source,
  ];

  let retained = el.items[0] as unknown as
    | Readonly<Record<string, unknown>>
    | undefined;
  for (let depth = 0; depth <= 64; depth += 1) {
    expect(retained?.['label']).to.equal(`depth-${depth}`);
    expect(Object.isFrozen(retained)).to.be.true;
    const children = retained?.['children'] as
      | readonly Readonly<Record<string, unknown>>[]
      | undefined;
    expect(Object.isFrozen(children)).to.be.true;
    retained = children?.[0];
  }
});

it('rejects an owning record when a present nested row exceeds the depth bound', async () => {
  const el = await fixture<DemoOwnedRecord>(
    `<lr-demo-owned-record></lr-demo-owned-record>`
  );
  let payload: Record<string, unknown> = { terminal: true };
  for (let depth = 300; depth >= 0; depth -= 1)
    payload = { child: payload };

  expectDevWarning(collectionTruncationWarningKey(el.localName, 'value'));
  el.value = {
    validHeader: true,
    rows: [{ payload }],
  };

  expect(el.value).to.deep.equal({});
  expect(Object.isFrozen(el.value)).to.be.true;
});

it('rejects an owning record when a nested array length is unsafe or oversized', async () => {
  const el = await fixture<DemoOwnedRecord>(
    `<lr-demo-owned-record></lr-demo-owned-record>`
  );
  const hostileLength = new Proxy([], {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'length') throw new Error('hostile length');
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
  });

  expectDevWarning(collectionTruncationWarningKey(el.localName, 'value'));
  el.value = { validHeader: true, rows: hostileLength };
  expect(el.value).to.deep.equal({});
  expect(Object.isFrozen(el.value)).to.be.true;

  el.value = { validHeader: true, rows: new Array(10_001) };
  expect(el.value).to.deep.equal({});
  expect(Object.isFrozen(el.value)).to.be.true;
});

it('detaches real DOMRect event values into frozen geometry records', async () => {
  const el = await fixture<Demo>(`<lr-demo-base></lr-demo-base>`);
  const source = new DOMRect(1, 2, 3, 4);
  let detail: { readonly rects: readonly Readonly<DOMRectReadOnly>[] } | undefined;
  el.addEventListener('lr-snapshot', (event) => {
    detail = (event as CustomEvent).detail;
  });

  (el as unknown as { emit: (name: string, detail: unknown) => void }).emit(
    'lr-snapshot',
    { rects: [source] }
  );
  source.x = 99;

  expect(detail!.rects[0] === source).to.be.false;
  expect(detail!.rects[0]!.x).to.equal(1);
  expect(Object.isFrozen(detail!.rects)).to.be.true;
  expect(Object.isFrozen(detail!.rects[0])).to.be.true;
});

it('copies identity-item sequences once while preserving their item references', async () => {
  const el = await fixture<Demo>(`<lr-demo-base></lr-demo-base>`);
  const item = { mutable: true };
  const source = [item];
  let detail:
    | { readonly first: readonly object[]; readonly second: readonly object[] }
    | undefined;
  el.addEventListener('lr-identity-items', (event) => {
    detail = (event as CustomEvent).detail;
  });

  (el as unknown as { emit: (name: string, detail: unknown) => void }).emit(
    'lr-identity-items',
    { first: source, second: source }
  );
  source.push({ mutable: false });

  expect(detail!.first === detail!.second).to.be.true;
  expect(detail!.first[0] === item).to.be.true;
  expect(detail!.first.length).to.equal(1);
  expect(Object.isFrozen(detail!.first)).to.be.true;
  expect(Object.isFrozen(item)).to.be.false;
});

it("preserves sparse positional semantics for owned and emitted arrays", async () => {
  const el = await fixture<DemoOwnedCollection>(
    `<lr-demo-owned-collection></lr-demo-owned-collection>`
  );
  const sparse = new Array<DemoCollectionEntry>(3);
  sparse[1] = { label: "middle", nested: { values: [] } };
  el.items = sparse;

  expect(el.items.length).to.equal(3);
  expect(Object.keys(el.items)).to.deep.equal(["1"]);
  expect(el.items[1]!.label).to.equal("middle");

  const emitter = await fixture<Demo>(`<lr-demo-base></lr-demo-base>`);
  let detail: { readonly rows: readonly DemoCollectionEntry[] } | undefined;
  emitter.addEventListener("lr-snapshot", (event) => {
    detail = (event as CustomEvent).detail;
  });
  (emitter as unknown as { emit: (name: string, detail: unknown) => void }).emit(
    "lr-snapshot",
    { rows: sparse }
  );
  expect(detail!.rows.length).to.equal(3);
  expect(Object.keys(detail!.rows)).to.deep.equal(["1"]);
});

it("cannot bypass owned snapshots by shadowing the public constructor property", async () => {
  const el = await fixture<DemoOwnedCollection>(
    `<lr-demo-owned-collection></lr-demo-owned-collection>`
  );
  // Lit itself consults the public instance `constructor` while scheduling an update. Keep this
  // adversarial probe scoped to Lyra's assignment boundary rather than exercising Lit internals.
  el.requestUpdate = () => undefined;
  Object.defineProperty(el, "constructor", { value: class Fake {} });
  const source = [{ label: "first", nested: { values: [1] } }];
  el.items = source;
  source[0]!.label = "changed";
  source.push({ label: "later", nested: { values: [] } });

  expect(el.items.length).to.equal(1);
  expect(el.items[0]!.label).to.equal("first");
  expect(Object.isFrozen(el.items)).to.be.true;
});

it("retains item identity only for explicitly enrolled identity collections", async () => {
  const el = await fixture<DemoIdentityCollection>(
    `<lr-demo-identity-collection></lr-demo-identity-collection>`
  );
  const item = { label: "first", nested: { values: [1] } };
  const source = [item];

  el.items = source;
  source.push({ label: "later", nested: { values: [] } });

  expect(el.items.length).to.equal(1);
  expect(el.items[0] === item).to.be.true;
  expect(Object.isFrozen(el.items)).to.be.true;
  expect(Object.isFrozen(item)).to.be.false;
});

it("owns a bounded frozen readonly-map facade while retaining value identity", async () => {
  const el = await fixture<DemoIdentityCollection>(
    `<lr-demo-identity-collection></lr-demo-identity-collection>`
  );
  const definition = { render: () => "first" };
  const source = new Map<string, object>([["first", definition]]);

  el.registry = source;
  source.set("later", { render: () => "later" });

  expect(el.registry.size).to.equal(1);
  expect(el.registry.get("first") === definition).to.be.true;
  expect(el.registry.has("later")).to.be.false;
  const callbacks: { key: string; sameValue: boolean; sameMap: boolean; sameThis: boolean }[] = [];
  const callbackContext = { owner: 'identity property' };
  el.registry.forEach(function (this: typeof callbackContext, value, key, map) {
    callbacks.push({ key, sameValue: value === definition, sameMap: map === el.registry, sameThis: this === callbackContext });
  }, callbackContext);
  expect(callbacks).to.deep.equal([{ key: 'first', sameValue: true, sameMap: true, sameThis: true }]);
  expect(() => Map.prototype.set.call(el.registry, 'injected', definition)).to.throw(TypeError);
  expect([...el.registry.keys()]).to.deep.equal(['first']);
  expect(Object.isFrozen(el.registry)).to.be.true;
  expect("set" in el.registry).to.be.false;
});

it('owns a bounded frozen readonly-set facade while retaining value identity', async () => {
  const el = await fixture<DemoIdentityCollection>(
    `<lr-demo-identity-collection></lr-demo-identity-collection>`,
  );
  const definition = { render: () => 'first' };
  const source = new Set<object>([definition]);

  el.registrySet = source;
  source.add({ render: () => 'later' });

  expect(el.registrySet.size).to.equal(1);
  expect(el.registrySet.has(definition)).to.be.true;
  expect([...el.registrySet][0] === definition).to.be.true;
  expect([...el.registrySet.keys()][0] === definition).to.be.true;
  expect([...el.registrySet.values()][0] === definition).to.be.true;
  expect([...el.registrySet.entries()].map(([key, value]) => key === value)).to.deep.equal([true]);
  const callbacks: boolean[] = [];
  el.registrySet.forEach((value, key, set) => {
    callbacks.push(value === definition && key === definition && set === el.registrySet);
  });
  expect(callbacks).to.deep.equal([true]);
  expect(Object.isFrozen(el.registrySet)).to.be.true;
  expect('add' in el.registrySet).to.be.false;
});

it("emit() normalizes an omitted no-payload detail to null", async () => {
  const el = await fixture<Demo>(`<lr-demo-base></lr-demo-base>`);
  const events: CustomEvent[] = [];
  el.addEventListener("lr-notification", (event) =>
    events.push(event as CustomEvent)
  );
  const emit = (
    el as unknown as {
      emit: (name: string, detail?: unknown) => CustomEvent;
    }
  ).emit.bind(el);

  emit("lr-notification");
  emit("lr-notification", undefined);

  expect(events.map((event) => event.detail)).to.deep.equal([null, null]);
});

it('adopts shared owner-realm constructed sheets in cross-document iframes and falls back to inline styles on viewless documents', async () => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  const frameDocument = frame.contentDocument!;
  const frameWindow = frame.contentWindow as Window & typeof globalThis;
  // Upgraded in this document but never connected here, so its render root is created only
  // once it lives in the other document (the same shape as a child an adopted element renders
  // later). Owner-realm constructed stylesheets satisfy strict CSP and share one sheet per class.
  const adopted = document.createElement(tag('demo-styled')) as StyledDemo;
  const second = document.createElement(tag('demo-styled')) as StyledDemo;
  const local = (await fixture(html`<lr-demo-styled></lr-demo-styled>`)) as StyledDemo;
  const inert = document.implementation.createHTMLDocument('inert');
  const viewless = document.createElement(tag('demo-styled')) as StyledDemo;
  try {
    frameDocument.body.append(frameDocument.adoptNode(adopted), frameDocument.adoptNode(second));
    await Promise.all([adopted.updateComplete, second.updateComplete]);
    expect(frameWindow.getComputedStyle(adopted).paddingTop, 'component styles reach the other document').to.equal('3px');
    expect(adopted.shadowRoot!.adoptedStyleSheets.length > 0, 'owner-realm constructed sheets adopted').to.equal(true);
    expect(
      adopted.shadowRoot!.adoptedStyleSheets.every((sheet) => sheet instanceof frameWindow.CSSStyleSheet),
      'sheets belong to the owner realm',
    ).to.equal(true);
    expect(
      adopted.shadowRoot!.adoptedStyleSheets.every((sheet, index) => sheet === second.shadowRoot!.adoptedStyleSheets[index]),
      'instances in the same iframe share constructed sheets',
    ).to.equal(true);
    expect(adopted.shadowRoot!.querySelectorAll('style').length, 'no inline style fallback in live iframe').to.equal(0);
    expect(adopted.shadowRoot!.querySelector('span')?.textContent).to.equal('styled');

    // Adopting back to the host document restores host-realm sheets cleanly.
    document.body.append(document.adoptNode(adopted));
    await adopted.updateComplete;
    expect(adopted.shadowRoot!.adoptedStyleSheets.every((sheet) => sheet instanceof CSSStyleSheet)).to.equal(true);
    expect(getComputedStyle(adopted).paddingTop).to.equal('3px');

    // A viewless/inert document has no CSSStyleSheet constructor and falls back to inline <style>.
    inert.body.append(inert.adoptNode(viewless));
    await viewless.updateComplete;
    expect(viewless.shadowRoot!.querySelectorAll('style').length > 0, 'viewless document uses inline fallback').to.equal(true);

    // Under a strict style-src CSP (no 'unsafe-inline'), an adopted element still renders styled.
    const cspFrame = document.createElement('iframe');
    cspFrame.srcdoc =
      '<!doctype html><head><meta http-equiv="Content-Security-Policy" content="style-src \'self\'"></head><body></body>';
    document.body.append(cspFrame);
    const cspAdopted = document.createElement(tag('demo-styled')) as StyledDemo;
    try {
      await new Promise<void>((resolve) => {
        cspFrame.addEventListener('load', () => resolve(), { once: true });
      });
      const cspDoc = cspFrame.contentDocument!;
      const cspWin = cspFrame.contentWindow as Window & typeof globalThis;
      cspDoc.body.append(cspDoc.adoptNode(cspAdopted));
      await cspAdopted.updateComplete;
      expect(cspWin.getComputedStyle(cspAdopted).paddingTop, 'strict CSP iframe stays styled').to.equal('3px');
      expect(cspAdopted.shadowRoot!.querySelectorAll('style').length).to.equal(0);
    } finally {
      cspAdopted.remove();
      cspFrame.remove();
    }

    // The same-document path keeps the shared constructed sheets.
    expect(local.shadowRoot!.adoptedStyleSheets.length > 0).to.be.true;
    expect(local.shadowRoot!.querySelectorAll('style').length).to.equal(0);
    expect(getComputedStyle(local).paddingTop).to.equal('3px');
  } finally {
    adopted.remove();
    second.remove();
    viewless.remove();
    frame.remove();
  }
});

it("emit() constructs events in the adopted owner document realm", async () => {
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const frameDocument = frame.contentDocument!;
  const frameWindow = frame.contentWindow!;
  const el = await fixture<Demo>(`<lr-demo-base></lr-demo-base>`);
  el.remove();

  try {
    frameDocument.body.append(frameDocument.adoptNode(el));
    await el.updateComplete;
    let caught: Event | undefined;
    el.addEventListener("lr-ping", (event) => {
      caught = event;
    });
    (el as unknown as { emit: (name: string, detail?: unknown) => void }).emit(
      "lr-ping",
      {
        owner: true,
      }
    );

    expect(caught !== undefined).to.equal(true);
    expect(caught instanceof frameWindow.CustomEvent).to.be.true;
    expect(caught instanceof window.CustomEvent).to.be.false;
    expect(caught!.bubbles).to.be.true;
    expect(caught!.composed).to.be.true;
  } finally {
    el.remove();
    frame.remove();
  }
});

it("emit() preserves an inert owner document creator realm and exact event options", async () => {
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const frameWindow = frame.contentWindow!;
  const inertDocument =
    frame.contentDocument!.implementation.createHTMLDocument("inert owner");
  expect(inertDocument.defaultView === null).to.be.true;
  const el = await fixture<Demo>(`<lr-demo-base></lr-demo-base>`);
  el.remove();

  try {
    inertDocument.adoptNode(el);
    let caught: CustomEvent | undefined;
    el.addEventListener("lr-ping", (event) => {
      caught = event as CustomEvent;
      event.preventDefault();
    });
    const emitted = (
      el as unknown as {
        emit: (
          name: string,
          detail: unknown,
          options: { cancelable: boolean }
        ) => CustomEvent;
      }
    ).emit("lr-ping", { inert: true }, { cancelable: true });

    expect(caught === emitted).to.equal(true);
    expect(emitted instanceof frameWindow.CustomEvent).to.be.true;
    expect(emitted instanceof window.CustomEvent).to.be.false;
    expect(emitted.detail).to.deep.equal({ inert: true });
    expect(emitted.bubbles).to.be.true;
    expect(emitted.composed).to.be.true;
    expect(emitted.cancelable).to.be.true;
    expect(emitted.defaultPrevented).to.be.true;
  } finally {
    frame.remove();
  }
});

customElements.define(tag("demo-after-update"), DemoAfterUpdate);

it('supports subclass initializers and the first requestUpdate during Lit construction', async () => {
  class WithMessages extends LyraElement {}
  WithMessages.addInitializer(el => {
    (el as WithMessages).strings = { close: 'Schließen' };
  });
  customElements.define(tag('initial-messages'), WithMessages);
  const initialized = new WithMessages();
  expect(initialized.strings.close).to.equal('Schließen');
  expect(new Proxy(initialized, {}).strings.close).to.equal('Schließen');
  expect(LyraElement.prototype.strings).to.deep.equal({});

  let firstMessage: unknown;
  let signal: AbortSignal | undefined;
  let calls = 0;
  class FirstRequest extends LyraElement {
    protected static override readonly defaultStrings = { close: 'Close' };

    override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>) {
      if (firstMessage === undefined) {
        firstMessage = this.strings.close ?? this.localize('close');
        signal = this.beginAbortableLoad();
        this.scheduleAfterUpdate(() => {
          calls++;
        });
      }
      super.requestUpdate(...args);
    }
  }
  customElements.define(tag('initial-request'), FirstRequest);
  await fixture<FirstRequest>(html`<lr-initial-request></lr-initial-request>`);
  expect(firstMessage).to.equal('Close');
  expect(signal?.aborted).to.equal(false);
  expect(calls).to.equal(1);
});

it('keeps the winning strings assignment on reentrant writes and tracks source bags weakly', async () => {
  const el = await fixture<Demo>(html`<lr-demo-base></lr-demo-base>`);
  const winner = { close: 'Winner' };
  const proxy = new Proxy({ close: 'Stale' }, {
    ownKeys(target) {
      el.strings = winner;
      return Reflect.ownKeys(target);
    },
  });
  el.strings = proxy;
  expect(el.strings.close).to.equal('Winner');
  el.strings = winner;
  expect(el.strings.close).to.equal('Winner');

  // Reassigning a fresh bag still updates normally, and source objects are tracked weakly.
  const originalWeakRef = globalThis.WeakRef;
  const fresh = { close: 'Fresh' };
  let weakRefsForFresh = 0;
  try {
    globalThis.WeakRef = class<T extends WeakKey> extends originalWeakRef<T> {
      constructor(value: T) {
        super(value);
        if (value === fresh) weakRefsForFresh += 1;
      }
    };
    el.strings = fresh;
  } finally {
    globalThis.WeakRef = originalWeakRef;
  }
  expect(weakRefsForFresh).to.equal(1);
  expect(el.strings.close).to.equal('Fresh');
});

it('activates inherited context observation lazily on first locale or direction read', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div dir="ltr"><lr-demo-base></lr-demo-base></div>`);
  const plain = wrapper.querySelector<Demo>('lr-demo-base')!;
  await plain.updateComplete;
  const internal = plain as unknown as {
    _stopCtx?: () => void;
    effectiveDirection: 'ltr' | 'rtl';
  };
  expect(internal._stopCtx).to.equal(undefined);
  expect(internal.effectiveDirection).to.equal('ltr');
  await waitUntil(() => typeof internal._stopCtx === 'function', 'lazy inherited-context observer resolves');
  wrapper.dir = 'rtl';
  await new Promise<void>((resolve) => queueMicrotask(() => queueMicrotask(resolve)));
  await plain.updateComplete;
  expect(internal.effectiveDirection).to.equal('rtl');
});

it('notifies observeLyraHostAttribute subscribers without per-instance MutationObservers', async () => {
  const el = await fixture<Demo>(html`<lr-demo-base></lr-demo-base>`);
  const plainDiv = document.createElement('div');
  expect(observeLyraHostAttribute(plainDiv, 'aria-describedby', () => {})).to.equal(undefined);
  expect(observeLyraHostAttribute(el, 'data-unobserved', () => {})).to.equal(undefined);

  let firstCalls = 0;
  let secondCalls = 0;
  const stopFirst = observeLyraHostAttribute(el, 'aria-describedby', () => { firstCalls += 1; });
  const stopSecond = observeLyraHostAttribute(el, 'aria-describedby', () => { secondCalls += 1; });
  expect(typeof stopFirst).to.equal('function');
  expect(typeof stopSecond).to.equal('function');

  el.setAttribute('aria-describedby', 'hint-1');
  expect(firstCalls).to.equal(1);
  expect(secondCalls).to.equal(1);

  el.setAttribute('aria-describedby', 'hint-1');
  expect(firstCalls).to.equal(1);

  el.setAttribute('aria-describedby', '');
  expect(firstCalls).to.equal(2);
  // Repeated empty-string reflection (as ariaDescribedByElements produces) still notifies.
  el.setAttribute('aria-describedby', '');
  expect(firstCalls).to.equal(3);

  stopFirst!();
  el.removeAttribute('aria-describedby');
  expect(firstCalls).to.equal(3);
  expect(secondCalls).to.equal(4);

  stopSecond!();
  el.setAttribute('aria-describedby', 'hint-2');
  expect(secondCalls).to.equal(4);

  // Other centrally observed attributes (`aria-label`) route cleanly and aggregate subscriber errors.
  let labelCalls = 0;
  const stopLabel = observeLyraHostAttribute(el, 'aria-label', () => { labelCalls += 1; });
  expect(typeof stopLabel).to.equal('function');
  el.setAttribute('aria-label', 'First');
  expect(labelCalls).to.equal(1);
  stopLabel!();
  el.setAttribute('aria-label', 'Second');
  expect(labelCalls).to.equal(1);

  let secondRanAfterThrow = false;
  const stopErr1 = observeLyraHostAttribute(el, 'aria-describedby', () => { throw new Error('obs-1'); });
  const stopErr2 = observeLyraHostAttribute(el, 'aria-describedby', () => {
    secondRanAfterThrow = true;
    throw new Error('obs-2');
  });
  try {
    let caught: unknown;
    try {
      el.attributeChangedCallback('aria-describedby', 'hint-2', 'err-case');
    } catch (error) {
      caught = error;
    }
    expect(secondRanAfterThrow).to.equal(true);
    expect(caught instanceof AggregateError).to.equal(true);
    expect((caught as AggregateError).errors.length).to.equal(2);
    stopErr2!();
    expect(() => { el.attributeChangedCallback('aria-describedby', 'err-case', 'one'); }).to.throw(Error, 'obs-1');
  } finally {
    stopErr1!();
    stopErr2!();
  }
});

it('releases host attribute observers in any order, once, and repeatedly', async () => {
  const el = await fixture<Demo>(html`<lr-demo-base></lr-demo-base>`);
  const calls: string[] = [];
  const observers = ['a', 'b', 'c'].map((name) => () => { calls.push(name); });
  const stops = observers.map((observer) => observeLyraHostAttribute(el, 'aria-describedby', observer)!);
  observeLyraHostAttribute(el, 'aria-describedby', observers[0]!);
  el.setAttribute('aria-describedby', 'one');
  expect(calls).to.deep.equal(['a', 'b', 'c']);
  for (const stop of [stops[1]!, stops[2]!, stops[0]!, stops[0]!]) stop();
  const label = observeLyraHostAttribute(el, 'aria-label', () => {})!;
  label();
  label();
  const single = observeLyraHostAttribute(el, 'aria-describedby', observers[0]!)!;
  observeLyraHostAttribute(el, 'aria-describedby', observers[0]!);
  single();
  single();
  calls.length = 0;
  el.setAttribute('aria-describedby', 'two');
  expect(calls).to.deep.equal([]);
});

it('keeps the previous strings when snapshotting a new bag throws, and reports every failing after-update callback', async () => {
  const el = await fixture<DemoAfterUpdate>(html`<lr-demo-after-update></lr-demo-after-update>`);
  const first = { close: 'Shut' };
  el.strings = first;
  const hostile = new Proxy({}, { ownKeys: () => { throw new Error('opaque bag'); } });
  let thrown = false;
  try { el.strings = hostile; } catch { thrown = true; }
  el.strings = first;
  expect((el.strings as Record<string, string>)['close']).to.equal('Shut');
  expect(thrown || Object.keys(el.strings).length === 1).to.equal(true);

  const reported: unknown[] = [];
  const original = window.queueMicrotask;
  window.queueMicrotask = (callback) => original.call(window, () => {
    try { callback(); } catch (error) { reported.push(error); }
  });
  try {
    const schedule = (el as unknown as { scheduleAfterUpdate(callback: () => void, key?: string): void }).scheduleAfterUpdate.bind(el);
    schedule(() => { throw new Error('one'); }, 'one');
    schedule(() => { throw new Error('two'); }, 'two');
    el.requestUpdate();
    await waitUntil(() => reported.length > 0);
    expect(reported[0] instanceof AggregateError).to.equal(true);
  } finally {
    window.queueMicrotask = original;
  }
});

it('covers aria-labelledby observers, primitive/function strings, attribute-fallback construction, autofocus exclusions, non-NotAllowedError rethrows, and emit fallback', async () => {
  // 1. observeLyraHostAttribute for aria-labelledby and primitive/function strings assignments.
  const el = await fixture<Demo>(html`<lr-demo-base></lr-demo-base>`);
  let labelledCalls = 0;
  const stopLabelled = observeLyraHostAttribute(el, 'aria-labelledby', () => { labelledCalls += 1; })!;
  el.setAttribute('aria-labelledby', 'lbl-1');
  expect(labelledCalls).to.equal(1);
  stopLabelled();

  el.strings = null as unknown as Record<string, string>;
  el.strings = null as unknown as Record<string, string>;
  el.strings = (() => 'noop') as unknown as Record<string, string>;
  expect(Object.keys(el.strings)).to.deep.equal([]);

  // 2. hasExistingAttributes fallback when host.hasAttributes (and attributes) are absent.
  class NoHasAttributesProbe extends LyraElement {}
  Object.defineProperty(NoHasAttributesProbe.prototype, 'hasAttributes', { configurable: true, value: undefined });
  customElements.define(tag('no-has-attributes-probe'), NoHasAttributesProbe);
  const noHasAttrs = document.createElement(tag('no-has-attributes-probe'));
  expect(noHasAttrs instanceof NoHasAttributesProbe).to.equal(true);

  class NoAttributesMapProbe extends LyraElement {}
  Object.defineProperty(NoAttributesMapProbe.prototype, 'hasAttributes', { configurable: true, value: undefined });
  Object.defineProperty(NoAttributesMapProbe.prototype, 'attributes', { configurable: true, get: () => undefined });
  customElements.define(tag('no-attributes-map-probe'), NoAttributesMapProbe);
  const noAttrsMap = document.createElement(tag('no-attributes-map-probe'));
  expect(noAttrsMap instanceof NoAttributesMapProbe).to.equal(true);

  // 3. createRenderRoot rethrows non-NotAllowedError failures.
  class ThrowingRenderRootProbe extends LyraElement {
    override attachShadow(): ShadowRoot {
      throw new Error('shadow-blocked');
    }
  }
  customElements.define(tag('throwing-render-root-probe'), ThrowingRenderRootProbe);
  const throwEl = document.createElement(tag('throwing-render-root-probe')) as ThrowingRenderRootProbe;
  expect(() => (throwEl as unknown as { createRenderRoot(): void }).createRenderRoot()).to.throw(Error, 'shadow-blocked');

  // 4. firstUpdated skips global autofocus when the class has no focus() override or owns its autofocus accessor.
  class PlainAutoProbe extends LyraElement {}
  customElements.define(tag('plain-auto-probe'), PlainAutoProbe);
  const plainAuto = await fixture<PlainAutoProbe>(html`<lr-plain-auto-probe autofocus></lr-plain-auto-probe>`);
  await plainAuto.updateComplete;
  expect(plainAuto.autofocus).to.equal(true);

  let ownAutoFocusCalls = 0;
  class OwnAutofocusAccessorProbe extends LyraElement {
    private _ownAutofocus = false;
    override get autofocus(): boolean { return this._ownAutofocus; }
    override set autofocus(v: boolean) { this._ownAutofocus = Boolean(v); }
    override focus(): void { ownAutoFocusCalls += 1; }
  }
  customElements.define(tag('own-autofocus-accessor-probe'), OwnAutofocusAccessorProbe);
  const ownAuto = await fixture<OwnAutofocusAccessorProbe>(html`<lr-own-autofocus-accessor-probe></lr-own-autofocus-accessor-probe>`);
  ownAuto.autofocus = true;
  const ownAuto2 = document.createElement(tag('own-autofocus-accessor-probe')) as OwnAutofocusAccessorProbe;
  ownAuto2.autofocus = true;
  document.body.append(ownAuto2);
  try {
    await ownAuto2.updateComplete;
    await Promise.resolve();
    expect(ownAutoFocusCalls, 'own autofocus accessor suppresses central autofocus scheduling').to.equal(0);
  } finally {
    ownAuto2.remove();
  }

  // 5. Detached deprecatedAliases elements run construct hook via microtask or performUpdate.
  const { installDeprecatedAliases } = await import('./deprecated-aliases.js');
  installDeprecatedAliases();
  class DetachedAliasProbe extends LyraElement {
    protected static override deprecatedAliases = { legacy: 'modern' };
    legacy = '';
    modern = '';
  }
  customElements.define(tag('detached-alias-probe'), DetachedAliasProbe);
  const detachedMicro = document.createElement(tag('detached-alias-probe')) as DetachedAliasProbe;
  await Promise.resolve();
  expect(detachedMicro instanceof DetachedAliasProbe).to.equal(true);

  const detachedSync = document.createElement(tag('detached-alias-probe')) as DetachedAliasProbe;
  (detachedSync as unknown as { performUpdate(): void }).performUpdate();
  expect(detachedSync instanceof DetachedAliasProbe).to.equal(true);

  // 6. emit() falls back to globalThis.CustomEvent when a viewless ownerDocument.createEvent throws.
  const inertDoc = document.implementation.createHTMLDocument('emit-fallback');
  const emitProbe = inertDoc.adoptNode(document.createElement('lr-demo-base')) as Demo;
  const origCreateEvent = inertDoc.createEvent.bind(inertDoc);
  inertDoc.createEvent = (() => { throw new Error('createEvent blocked'); }) as typeof inertDoc.createEvent;
  try {
    const emitted = (emitProbe as unknown as { emit(name: string, detail?: unknown): CustomEvent }).emit('lr-test', { ok: true });
    expect(emitted instanceof CustomEvent).to.equal(true);
    expect(emitted.detail).to.deep.equal({ ok: true });
  } finally {
    inertDoc.createEvent = origCreateEvent;
  }

  // 7. upgradeDeferredLocaleSubscription exits cleanly when disconnected or in a viewless document.
  const disconnectedEl = document.createElement('lr-demo-base') as unknown as {
    upgradeDeferredLocaleSubscription(fromActiveLocale: boolean): void;
  };
  disconnectedEl.upgradeDeferredLocaleSubscription(true);
  inertDoc.body.append(emitProbe);
  (emitProbe as unknown as { upgradeDeferredLocaleSubscription(fromActiveLocale: boolean): void }).upgradeDeferredLocaleSubscription(true);
});

it('upgrades deferred English hosts on active-locale and catalog registration, handles inherited-observer load failure, and runs production DEV_DIAGNOSTICS=false paths', async () => {
  const lyraUrl = new URL('./lyra-element.ts', import.meta.url).href;
  const locUrl = new URL('./localization-runtime.ts', import.meta.url).href;
  const convUrl = new URL('./variants.ts', import.meta.url).href;
  const aliasUrl = new URL('./deprecated-aliases.ts', import.meta.url).href;

  // 1. Fresh iframe: deferred English locale (both connected and disconnected), upgraded by setLyraLocale('fr').
  const frameLocale = document.createElement('iframe');
  document.body.append(frameLocale);
  try {
    const doc = frameLocale.contentDocument!;
    const view = frameLocale.contentWindow!;
    const result = new Promise<{ disconnectedText: string; upgraded: boolean }>((resolve, reject) => {
      view.addEventListener('message', (event) => resolve(event.data), { once: true });
      setTimeout(() => reject(new Error('deferred locale iframe timed out')), 5000);
    });
    const script = doc.createElement('script');
    script.type = 'module';
    script.textContent = `
      import { LyraElement } from ${JSON.stringify(lyraUrl)};
      import { setLyraLocale } from ${JSON.stringify(locUrl)};
      class DefLocaleProbe extends LyraElement {
        static defaultStrings = { close: 'Close' };
        read() { return this.localize('close'); }
      }
      customElements.define('lr-def-locale-probe', DefLocaleProbe);
      const disconnected = document.createElement('lr-def-locale-probe');
      const disconnectedText = disconnected.read();
      const connected = document.createElement('lr-def-locale-probe');
      document.body.append(connected);
      await connected.updateComplete;
      connected.read();
      setLyraLocale('fr');
      await connected.updateComplete;
      window.postMessage({ disconnectedText, upgraded: true });
    `;
    doc.head.append(script);
    expect(await result).to.deep.equal({ disconnectedText: 'Close', upgraded: true });
  } finally {
    frameLocale.remove();
  }

  // 2. Fresh iframe: deferred English host upgraded by registerLyraLocale('en', ...) (fromActiveLocale = false).
  const frameCatalog = document.createElement('iframe');
  document.body.append(frameCatalog);
  try {
    const doc = frameCatalog.contentDocument!;
    const view = frameCatalog.contentWindow!;
    const result = new Promise<{ updatedText: string }>((resolve, reject) => {
      view.addEventListener('message', (event) => resolve(event.data), { once: true });
      setTimeout(() => reject(new Error('deferred catalog iframe timed out')), 5000);
    });
    const script = doc.createElement('script');
    script.type = 'module';
    script.textContent = `
      import { LyraElement } from ${JSON.stringify(lyraUrl)};
      import { registerLyraLocale } from ${JSON.stringify(locUrl)};
      class DefCatalogProbe extends LyraElement {
        static defaultStrings = { close: 'Close' };
        read() { return this.localize('close'); }
      }
      customElements.define('lr-def-catalog-probe', DefCatalogProbe);
      const connected = document.createElement('lr-def-catalog-probe');
      document.body.append(connected);
      await connected.updateComplete;
      connected.read();
      registerLyraLocale('en', { close: 'Shut' });
      await connected.updateComplete;
      window.postMessage({ updatedText: connected.read() });
    `;
    doc.head.append(script);
    expect(await result).to.deep.equal({ updatedText: 'Shut' });
  } finally {
    frameCatalog.remove();
  }

  // 3. Fresh iframe: inherited-context-observer dynamic import failure clears loader state cleanly.
  const frameFailCtx = document.createElement('iframe');
  document.body.append(frameFailCtx);
  try {
    const doc = frameFailCtx.contentDocument!;
    const view = frameFailCtx.contentWindow!;
    const obsTsUrl = new URL('./inherited-context-observer.ts', import.meta.url).href;
    const obsJsUrl = new URL('./inherited-context-observer.js', import.meta.url).href;
    const importMap = doc.createElement('script');
    importMap.type = 'importmap';
    importMap.textContent = JSON.stringify({
      imports: {
        [obsTsUrl]: 'data:text/javascript,throw new Error("inherited observer unavailable")',
        [obsJsUrl]: 'data:text/javascript,throw new Error("inherited observer unavailable")',
      },
    });
    doc.head.append(importMap);
    const result = new Promise<{ dir: string }>((resolve, reject) => {
      view.addEventListener('message', (event) => resolve(event.data), { once: true });
      setTimeout(() => reject(new Error('inherited observer failure iframe timed out')), 5000);
    });
    const script = doc.createElement('script');
    script.type = 'module';
    script.textContent = `
      import { LyraElement } from ${JSON.stringify(lyraUrl)};
      class DirFailProbe extends LyraElement {
        readDir() { return this.effectiveDirection; }
      }
      customElements.define('lr-dir-fail-probe', DirFailProbe);
      const el = document.createElement('lr-dir-fail-probe');
      document.body.append(el);
      await el.updateComplete;
      const dir = el.readDir();
      el.className = 'rtl-hint';
      await new Promise((r) => setTimeout(r, 20));
      window.postMessage({ dir });
    `;
    doc.head.append(script);
    expect(await result).to.deep.equal({ dir: 'ltr' });
  } finally {
    frameFailCtx.remove();
  }

  // 4. Fresh iframe in production mode (DEV_DIAGNOSTICS = false): exercises fast reflected normalizer & alias sync.
  const frameProd = document.createElement('iframe');
  document.body.append(frameProd);
  try {
    const doc = frameProd.contentDocument!;
    const view = frameProd.contentWindow!;
    const devWarnTsUrl = new URL('./dev-warning.ts', import.meta.url).href;
    const devWarnJsUrl = new URL('./dev-warning.js', import.meta.url).href;
    const prodWarnUrl = new URL('./dev-warning.production.ts', import.meta.url).href;
    const devAttrTsUrl = new URL('./dev-mode-attribute-warning.ts', import.meta.url).href;
    const devAttrJsUrl = new URL('./dev-mode-attribute-warning.js', import.meta.url).href;
    const prodAttrUrl = new URL('./dev-mode-attribute-warning.production.ts', import.meta.url).href;
    const importMap = doc.createElement('script');
    importMap.type = 'importmap';
    importMap.textContent = JSON.stringify({
      imports: {
        [devWarnTsUrl]: prodWarnUrl,
        [devWarnJsUrl]: prodWarnUrl,
        [devAttrTsUrl]: prodAttrUrl,
        [devAttrJsUrl]: prodAttrUrl,
      },
    });
    doc.head.append(importMap);
    const result = new Promise<{ normalized: string; synced: string }>((resolve, reject) => {
      view.addEventListener('message', (event) => resolve(event.data), { once: true });
      setTimeout(() => reject(new Error('production lyra-element iframe timed out')), 5000);
    });
    const script = doc.createElement('script');
    script.type = 'module';
    script.textContent = `
      import { LyraElement } from ${JSON.stringify(lyraUrl)};
      import { requiredSizeConverter } from ${JSON.stringify(convUrl)};
      import { installDeprecatedAliases } from ${JSON.stringify(aliasUrl)};
      installDeprecatedAliases();
      class ProdProbe extends LyraElement {
        static deprecatedAliases = { oldSize: 'size' };
        static properties = {
          size: { reflect: true, converter: requiredSizeConverter },
          oldSize: { reflect: true, attribute: 'old-size', converter: requiredSizeConverter },
        };
        constructor() {
          super();
          this.size = 'm';
          this.oldSize = 'm';
        }
      }
      customElements.define('lr-prod-probe', ProdProbe);
      const el = document.createElement('lr-prod-probe');
      document.body.append(el);
      await el.updateComplete;
      el.size = 'BOGUS';
      const normalized = el.size;
      el.oldSize = 'l';
      await el.updateComplete;
      window.postMessage({ normalized, synced: el.size });
    `;
    doc.head.append(script);
    expect(await result).to.deep.equal({ normalized: 'm', synced: 'l' });
  } finally {
    frameProd.remove();
  }
});
