import { utf8ByteLength } from '../internal/utf8.js';
import { expect } from '@open-wc/testing';
import {
  createProviderSnapshotBudget,
  snapshotProviderValue,
} from './snapshot.js';

it('recursively owns provider data without retaining caller aliases', () => {
  const source = { nested: { values: [1, { label: 'original' }] } };
  const result = snapshotProviderValue(source);
  source.nested.values[1] = { label: 'mutated' };

  expect(result.ok).to.equal(true);
  if (result.ok) expect(result.value).to.deep.equal({ nested: { values: [1, { label: 'original' }] } });
});

it('rejects functions, cycles, accessors, sparse arrays, and class instances as one unit', () => {
  const cyclic: Record<string, unknown> = {};
  cyclic['self'] = cyclic;
  const accessor = Object.defineProperty({}, 'value', { enumerable: true, get: () => 1 });
  class ProviderClass {
    value = 1;
  }
  const invalid = [
    { nested: { callback: () => undefined } },
    cyclic,
    accessor,
    Array(2),
    new ProviderClass(),
  ];
  for (const value of invalid) expect(snapshotProviderValue(value).ok).to.equal(false);
});

it('normalizes dates and rejects non-finite numeric values', () => {
  const date = snapshotProviderValue({ at: new Date('2026-08-14T00:00:00.000Z') });
  expect(date.ok).to.equal(true);
  if (date.ok) expect(date.value).to.deep.equal({ at: '2026-08-14T00:00:00.000Z' });
  for (const value of [NaN, Infinity, -Infinity]) expect(snapshotProviderValue(value).ok).to.equal(false);
});

it('enforces shared node, byte, string, and depth budgets', () => {
  expect(snapshotProviderValue([1, 2], createProviderSnapshotBudget({ maxNodes: 2 })).ok).to.equal(false);
  expect(snapshotProviderValue('too long', createProviderSnapshotBudget({ maxStringCharacters: 3 })).ok).to.equal(false);
  expect(snapshotProviderValue('bytes', createProviderSnapshotBudget({ maxBytes: 10 })).ok).to.equal(false);
  expect(snapshotProviderValue({ a: { b: true } }, createProviderSnapshotBudget({ maxDepth: 1 })).ok).to.equal(false);

  const shared = createProviderSnapshotBudget({ maxNodes: 3, maxBytes: 1_024 });
  expect(snapshotProviderValue([1], shared).ok).to.equal(true);
  expect(snapshotProviderValue([2], shared).ok).to.equal(false);
});

it('rejects revoked and immediately throwing prototype inputs while preserving genuine dates', () => {
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  const throwing = new Proxy({}, {
    getPrototypeOf() { throw new Error('prototype denied'); },
  });
  for (const value of [revoked.proxy, throwing, { nested: revoked.proxy }, { nested: throwing }]) {
    expect(snapshotProviderValue(value)).to.deep.include({ ok: false, failure: 'invalid' });
  }
  const date = snapshotProviderValue(new Date('2026-08-14T00:00:00.000Z'));
  expect(date.ok).to.equal(true);
  if (date.ok) expect(date.value).to.equal('2026-08-14T00:00:00.000Z');
});

it('fails closed when hostile objects cannot be inspected', () => {
  let prototypeReads = 0;
  const prototypeTrap = new Proxy({}, {
    getPrototypeOf: () => {
      prototypeReads += 1;
      if (prototypeReads > 1) throw new Error('blocked');
      return Object.prototype;
    },
  });
  const ownKeysTrap = new Proxy({}, {
    ownKeys: () => {
      throw new Error('blocked');
    },
  });

  expect(snapshotProviderValue(prototypeTrap)).to.deep.include({ ok: false, failure: 'invalid' });
  expect(snapshotProviderValue(ownKeysTrap)).to.deep.include({ ok: false, failure: 'invalid' });
});

it('rejects collection metadata and budgets before copying partial data', () => {
  const augmented = [1] as number[] & { note?: string };
  augmented.note = 'provider metadata';

  expect(snapshotProviderValue(augmented)).to.deep.include({ ok: false, failure: 'invalid' });
  expect(snapshotProviderValue(
    { first: 1, second: 2 },
    createProviderSnapshotBudget({ maxNodes: 2 }),
  )).to.deep.include({ ok: false, failure: 'limit' });
  expect(snapshotProviderValue(
    new Date('2026-08-14T00:00:00.000Z'),
    createProviderSnapshotBudget({ maxBytes: 8 }),
  )).to.deep.include({ ok: false, failure: 'limit' });
});

it('names the exact reason each unsafe shape is rejected', () => {
  const exhausted = createProviderSnapshotBudget({ maxNodes: 1 });
  expect(snapshotProviderValue(1, exhausted).ok).to.equal(true);
  expect(snapshotProviderValue(2, exhausted)).to.deep.include({
    ok: false, failure: 'limit', reason: 'provider snapshot node limit exceeded',
  });

  expect(snapshotProviderValue(new Date(Number.NaN))).to.deep.include({
    ok: false, failure: 'invalid', reason: 'provider snapshot contains an invalid date',
  });

  const accessorArray: unknown[] = [];
  Object.defineProperty(accessorArray, 0, { enumerable: true, get: () => 1 });
  expect(snapshotProviderValue(accessorArray)).to.deep.include({
    ok: false, failure: 'invalid', reason: 'provider snapshot contains an accessor',
  });

  expect(snapshotProviderValue({ [Symbol('key')]: 1 })).to.deep.include({
    ok: false, failure: 'invalid', reason: 'provider snapshot contains a symbol key',
  });

  expect(snapshotProviderValue({ ['k'.repeat(100)]: 1 }, createProviderSnapshotBudget({ maxBytes: 64 }))).to.deep.include({
    ok: false, failure: 'limit', reason: 'provider snapshot byte limit exceeded',
  });
});

it('skips non-enumerable properties instead of copying them', () => {
  const source = Object.defineProperty({ shown: 1 }, 'hidden', { value: 2, enumerable: false });
  const result = snapshotProviderValue(source);
  expect(result.ok).to.equal(true);
  if (result.ok) expect({ ...(result.value as Record<string, unknown>) }).to.deep.equal({ shown: 1 });
});

it('brand-checks dates without invoking untrusted methods and rejects spoofed or subclassed dates', () => {
  let methodCalls = 0;

  const spoofedBare = Object.create(Date.prototype) as Record<string, unknown>;
  expect(snapshotProviderValue(spoofedBare)).to.deep.include({ ok: false, failure: 'invalid' });

  const spoofedMethods = Object.assign(Object.create(Date.prototype) as Record<string, unknown>, {
    getTime: () => {
      methodCalls += 1;
      return 0;
    },
    toISOString: () => {
      methodCalls += 1;
      return '2026-01-01T00:00:00.000Z';
    },
  });
  expect(snapshotProviderValue(spoofedMethods)).to.deep.include({ ok: false, failure: 'invalid' });

  class SubDate extends Date {}
  const subDate = new SubDate('2026-08-14T00:00:00.000Z');
  expect(snapshotProviderValue(subDate)).to.deep.include({ ok: false, failure: 'invalid' });

  const overriddenEnumerable = new Date('2026-08-14T00:00:00.000Z');
  overriddenEnumerable.toISOString = () => {
    methodCalls += 1;
    return 'spoofed';
  };
  expect(snapshotProviderValue(overriddenEnumerable)).to.deep.include({ ok: false, failure: 'invalid' });

  const overriddenHidden = new Date('2026-08-14T00:00:00.000Z');
  Object.defineProperty(overriddenHidden, 'toISOString', {
    value: () => {
      methodCalls += 1;
      return 'spoofed';
    },
    enumerable: false,
  });
  expect(snapshotProviderValue(overriddenHidden)).to.deep.include({ ok: false, failure: 'invalid' });

  const proxiedDate = new Proxy(new Date('2026-08-14T00:00:00.000Z'), {});
  expect(snapshotProviderValue(proxiedDate)).to.deep.include({ ok: false, failure: 'invalid' });

  expect(methodCalls).to.equal(0);
});

it('accepts genuine cross-realm dates and rejects cross-realm date subclasses or invalid dates', () => {
  const iframe = document.createElement('iframe');
  document.body.append(iframe);
  try {
    const foreignWindow = iframe.contentWindow as unknown as { Date: DateConstructor };
    const foreignDate = new foreignWindow.Date('2026-08-14T00:00:00.000Z');
    const result = snapshotProviderValue({ at: foreignDate });
    expect(result.ok).to.equal(true);
    if (result.ok) expect(result.value).to.deep.equal({ at: '2026-08-14T00:00:00.000Z' });

    const invalidForeignDate = new foreignWindow.Date(Number.NaN);
    expect(snapshotProviderValue(invalidForeignDate)).to.deep.include({
      ok: false,
      failure: 'invalid',
      reason: 'provider snapshot contains an invalid date',
    });

    class ForeignSubDate extends foreignWindow.Date {}
    expect(snapshotProviderValue(new ForeignSubDate('2026-08-14T00:00:00.000Z'))).to.deep.include({
      ok: false,
      failure: 'invalid',
    });
  } finally {
    iframe.remove();
  }
});

it('computes exact UTF-8 byte lengths across surrogates without invoking TextEncoder', () => {
  const encoder = new TextEncoder();
  const samples = [
    '',
    'ascii',
    'café',
    '日本語',
    '😀',
    '\ud83d',
    '\ude00',
    '\ude00\ud83d',
    '\ud800\ud83d\ude00',
    'mix-é-中-😀-\ud83d-end',
  ];
  for (const sample of samples) {
    expect(utf8ByteLength(sample), JSON.stringify(sample)).to.equal(encoder.encode(sample).byteLength);
  }

  const originalEncode = TextEncoder.prototype.encode;
  let encodeCalls = 0;
  TextEncoder.prototype.encode = function (this: TextEncoder, input?: string): Uint8Array<ArrayBuffer> {
    encodeCalls += 1;
    return originalEncode.call(this, input);
  };
  try {
    const snapped = snapshotProviderValue({ text: 'café 😀 \ud83d', items: ['日本語'] });
    expect(snapped.ok).to.equal(true);
  } finally {
    TextEncoder.prototype.encode = originalEncode;
  }
  expect(encodeCalls).to.equal(0);
});

it('caps total own keys on arrays against maxNodes, including non-enumerable keys', () => {
  const crowded: unknown[] = [];
  for (let index = 0; index < 200; index += 1) {
    Object.defineProperty(crowded, `k${index}`, { value: index, enumerable: false });
  }
  const rejected = snapshotProviderValue(crowded, createProviderSnapshotBudget({ maxNodes: 10 }));
  expect(rejected.ok).to.equal(false);
  if (!rejected.ok) expect(rejected.failure).to.equal('limit');

  const exactDense = [1, 2, 3];
  const accepted = snapshotProviderValue(exactDense, createProviderSnapshotBudget({ maxNodes: 4 }));
  expect(accepted.ok).to.equal(true);
  if (accepted.ok) expect(accepted.value).to.deep.equal([1, 2, 3]);
});
