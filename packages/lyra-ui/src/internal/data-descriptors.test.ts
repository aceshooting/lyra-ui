import { expect, fixture, html } from '@open-wc/testing';
import {
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
  getOwnDataDescriptor,
  getInheritedPropertyDescriptor,
  isPlainDataRecord,
  readOwnDataValue,
  requireOwnDataValue,
  ownDataDescriptorValue,
  hasUnsafeOwnDescriptor,
  projectFrozenRows,
  projectStringList,
} from './data-descriptors.js';

describe('getOwnDataDescriptor', () => {
  it('returns an own data descriptor without reading its value', () => {
    const value = { stable: { label: 'retained' } };

    const descriptor = getOwnDataDescriptor(value, 'stable');

    expect(descriptor).not.to.equal(MISSING_OWN_DATA_DESCRIPTOR);
    expect(descriptor).not.to.equal(UNSAFE_OWN_DATA_DESCRIPTOR);
    if (
      descriptor === MISSING_OWN_DATA_DESCRIPTOR ||
      descriptor === UNSAFE_OWN_DATA_DESCRIPTOR
    )
      throw new Error('expected an own data descriptor');
    expect(descriptor.value).to.equal(value.stable);
    expect(descriptor.enumerable).to.be.true;
  });

  it('distinguishes missing and inherited properties from unsafe accessors', () => {
    let getterCalls = 0;
    const prototype = { inherited: 'not-own' };
    const value = Object.create(prototype) as Record<PropertyKey, unknown>;
    Object.defineProperty(value, 'accessor', {
      configurable: true,
      enumerable: true,
      get() {
        getterCalls += 1;
        return 'must-not-run';
      },
    });

    expect(getOwnDataDescriptor(value, 'missing')).to.equal(
      MISSING_OWN_DATA_DESCRIPTOR
    );
    expect(getOwnDataDescriptor(value, 'inherited')).to.equal(
      MISSING_OWN_DATA_DESCRIPTOR
    );
    expect(getOwnDataDescriptor(value, 'accessor')).to.equal(
      UNSAFE_OWN_DATA_DESCRIPTOR
    );
    expect(getterCalls).to.equal(0);
  });

  it('does not mistake a prototype-polluted descriptor for a data descriptor', () => {
    const original = Object.getOwnPropertyDescriptor(Object.prototype, 'value');
    let inheritedValueReads = 0;
    const source = {} as Record<PropertyKey, unknown>;
    Object.defineProperty(source, 'accessor', {
      configurable: true,
      enumerable: true,
      get() {
        throw new Error('the source accessor must not run');
      },
    });
    try {
      Object.defineProperty(Object.prototype, 'value', {
        configurable: true,
        get() {
          inheritedValueReads += 1;
          return 'poisoned inherited value';
        },
      });

      // Keep the assertion primitive: a polluted descriptor object is not clone-safe as a
      // failed test's actual value in the browser runner.
      expect(
        getOwnDataDescriptor(source, 'accessor') === UNSAFE_OWN_DATA_DESCRIPTOR
      ).to.equal(true);
      expect(inheritedValueReads).to.equal(0);
    } finally {
      if (original) Object.defineProperty(Object.prototype, 'value', original);
      else delete (Object.prototype as Record<string, unknown>)['value'];
    }
  });

  it('contains hostile descriptor reflection', () => {
    const value = new Proxy(
      { hostile: 'value' },
      {
        getOwnPropertyDescriptor() {
          throw new Error('descriptor reflection failed');
        },
      }
    );

    expect(() => getOwnDataDescriptor(value, 'hostile')).not.to.throw();
    expect(getOwnDataDescriptor(value, 'hostile')).to.equal(
      UNSAFE_OWN_DATA_DESCRIPTOR
    );
  });
});

describe('getInheritedPropertyDescriptor', () => {
  it('finds inherited data descriptors and lets an accessor shadow farther prototypes', () => {
    let getterCalls = 0;
    const ancestor = { action() {} };
    const middle = Object.create(ancestor) as object;
    Object.defineProperty(middle, 'shadowed', {
      get() {
        getterCalls += 1;
        return 'must-not-run';
      },
    });
    const value = Object.create(middle) as object;

    expect(getInheritedPropertyDescriptor(value, 'action')?.value).to.equal(ancestor.action);
    const shadowed = getInheritedPropertyDescriptor(value, 'shadowed');
    expect(shadowed !== undefined && Object.hasOwn(shadowed, 'get')).to.be.true;
    expect(getInheritedPropertyDescriptor(value, 'missing')).to.equal(undefined);
    expect(getterCalls).to.equal(0);
  });

  it('contains hostile prototype descriptor reflection', () => {
    const value = new Proxy({}, {
      getOwnPropertyDescriptor() {
        throw new Error('descriptor reflection failed');
      },
    });
    expect(() => getInheritedPropertyDescriptor(value, 'action')).not.to.throw();
    expect(getInheritedPropertyDescriptor(value, 'action')).to.equal(undefined);
  });
});

describe('descriptor-safe projections', () => {
  it('does not invoke accessors and keeps valid later duplicate identities', () => {
    let calls = 0;
    const unsafe = {} as { id: string; label: string };
    Object.defineProperty(unsafe, 'id', { get() { calls += 1; return 'a'; } });
    const rows = projectFrozenRows([unsafe, { id: 'a', label: 'retained' }], (value) => {
      if (!value || typeof value !== 'object') return undefined;
      const id = readOwnDataValue(value, 'id');
      const label = readOwnDataValue(value, 'label');
      return typeof id === 'string' && typeof label === 'string' ? { id, label } : undefined;
    }, 10, Object.freeze([]), (row) => row.id);
    expect(rows.map((row) => row.label)).to.deep.equal(['retained']);
    expect(Object.isFrozen(rows)).to.equal(true);
    expect(calls).to.equal(0);
  });

  it('keeps sparse string-list semantics separate from strict keyword semantics', () => {
    const sparse = ['a', 2, 'b'];
    expect(projectStringList(sparse, 3)).to.deep.equal(['a', 'b']);
    expect(projectStringList(sparse, 3, { strict: true })).to.equal(undefined);
    expect(projectStringList(['a', 'b'], 1, { rejectOversized: true })).to.equal(undefined);
  });
});

describe('descriptor-safe projections of holes, unsafe lengths and accessors', () => {
  const project = (entry: unknown): string | undefined => (typeof entry === 'string' ? entry : undefined);
  const hostileArray = (): unknown[] => new Proxy(['a', 'b'], {
    getOwnPropertyDescriptor() { throw new Error('descriptor reflection failed'); },
  });

  it('skips array holes and accessor-backed rows while keeping their neighbours', () => {
    let calls = 0;
    const rows: unknown[] = ['first', undefined, 'third'];
    delete rows[1];
    Object.defineProperty(rows, 3, { enumerable: true, get() { calls += 1; return 'fourth'; } });
    const empty: readonly string[] = Object.freeze([]);
    expect(projectFrozenRows(rows, project, 10, empty)).to.deep.equal(['first', 'third']);
    expect(calls).to.equal(0);
    expect(projectFrozenRows(['only'], project, 10, empty), 'a dense array keeps every row').to.deep.equal(['only']);
  });

  it('answers the shared empty fallback when the length cannot be read safely', () => {
    const empty: readonly string[] = Object.freeze([]);
    expect(projectFrozenRows(hostileArray(), project, 10, empty) === empty).to.equal(true);
    expect(projectFrozenRows('not an array', project, 10, empty) === empty).to.equal(true);
    expect(projectFrozenRows(['kept'], project, 10, empty) === empty).to.equal(false);
  });

  it('rejects a string list with an accessor-backed entry without running it', () => {
    let calls = 0;
    const list: unknown[] = ['a'];
    Object.defineProperty(list, 1, { enumerable: true, get() { calls += 1; return 'b'; } });
    expect(projectStringList(list, 10)).to.equal(undefined);
    expect(projectStringList(list, 10, { strict: true })).to.equal(undefined);
    expect(calls).to.equal(0);
    expect(projectStringList(['a', 'b'], 10)).to.deep.equal(['a', 'b']);
  });

  it('rejects a string list whose length cannot be read safely or whose array is revoked', () => {
    expect(projectStringList(hostileArray(), 10)).to.equal(undefined);
    const { proxy, revoke } = Proxy.revocable(['a'], {});
    revoke();
    expect(projectStringList(proxy, 10)).to.equal(undefined);
    expect(projectFrozenRows(proxy, project, 10, Object.freeze([]))).to.deep.equal([]);
  });
});

describe('ownDataDescriptorValue / hasUnsafeOwnDescriptor', () => {
  it('reads data values and flags a record with any accessor-backed field', () => {
    const record = { id: 'a', get label(): string { throw new Error('accessor invoked'); } };
    const id = getOwnDataDescriptor(record, 'id');
    const label = getOwnDataDescriptor(record, 'label');
    const missing = getOwnDataDescriptor(record, 'quote');
    expect(ownDataDescriptorValue(id)).to.equal('a');
    expect(ownDataDescriptorValue(label)).to.equal(undefined);
    expect(ownDataDescriptorValue(missing)).to.equal(undefined);
    expect(hasUnsafeOwnDescriptor([id, missing])).to.equal(false);
    expect(hasUnsafeOwnDescriptor([id, label, missing])).to.equal(true);
  });
});

describe('requireOwnDataValue', () => {
  it('reads own data values, yields undefined when missing, and rejects accessors with the given message', () => {
    let getterRuns = 0;
    const record = Object.defineProperty({ id: 'a' }, 'label', { get() { getterRuns += 1; return 'x'; } });
    expect(requireOwnDataValue(record, 'id', 'bad')).to.equal('a');
    expect(requireOwnDataValue(record, 'missing', 'bad')).to.equal(undefined);
    expect(requireOwnDataValue(Object.create({ inherited: 1 }), 'inherited', 'bad')).to.equal(undefined);
    expect(() => requireOwnDataValue(record, 'label', 'Accessor field')).to.throw(TypeError, 'Accessor field');
    expect(getterRuns).to.equal(0);
  });
});

describe('isPlainDataRecord', () => {
  it('fast-paths local Object.prototype and caches verified cross-realm Object.prototype without repeated reflection', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
    const frameWin = frame.contentWindow as Window & typeof globalThis;
    const foreignFirst = new frameWin.Object();
    const foreignSecond = new frameWin.Object();
    const fakeNullProto = Object.assign(Object.create(null) as Record<string, unknown>, { constructor: Object });

    const originalDescriptor = Object.getOwnPropertyDescriptor;
    let localProtoLookups = 0;
    let foreignProtoLookups = 0;
    Object.getOwnPropertyDescriptor = ((target: object, key: PropertyKey) => {
      if (target === Object.prototype) localProtoLookups += 1;
      if (target === frameWin.Object.prototype) foreignProtoLookups += 1;
      return originalDescriptor(target, key);
    }) as typeof Object.getOwnPropertyDescriptor;
    try {
      expect(isPlainDataRecord({ a: 1 })).to.equal(true);
      expect(isPlainDataRecord(Object.create(null))).to.equal(true);
      expect(localProtoLookups).to.equal(0);

      expect(isPlainDataRecord(foreignFirst)).to.equal(true);
      const lookupsAfterFirst = foreignProtoLookups;
      expect(lookupsAfterFirst).to.be.greaterThan(0);
      expect(isPlainDataRecord(foreignSecond)).to.equal(true);
      expect(foreignProtoLookups).to.equal(lookupsAfterFirst);

      expect(isPlainDataRecord(new Date())).to.equal(false);
      expect(isPlainDataRecord([])).to.equal(false);
      expect(isPlainDataRecord(Object.create(fakeNullProto))).to.equal(false);
    } finally {
      Object.getOwnPropertyDescriptor = originalDescriptor;
    }
  });
});
