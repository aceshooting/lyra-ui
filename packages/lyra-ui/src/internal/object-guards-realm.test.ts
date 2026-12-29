import { expect } from '@open-wc/testing';
import { isCrossRealmPlainRecord, isErrorLike, isPlainRecord } from './object-guards.js';

it('accepts a record from another realm that the same-realm guard rejects', async () => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  try {
    const foreign = (frame.contentWindow as unknown as { Object: ObjectConstructor }).Object.create(
      (frame.contentWindow as unknown as { Object: ObjectConstructor }).Object.prototype,
    ) as Record<string, unknown>;
    expect(isPlainRecord(foreign)).to.equal(false);
    expect(isCrossRealmPlainRecord(foreign)).to.equal(true);
  } finally {
    frame.remove();
  }
  expect(isCrossRealmPlainRecord({})).to.equal(true);
  expect(isCrossRealmPlainRecord(Object.create(null))).to.equal(true);
  expect(isCrossRealmPlainRecord([])).to.equal(false);
  expect(isCrossRealmPlainRecord(new (class Sample {})())).to.equal(false);
  expect(isCrossRealmPlainRecord(null)).to.equal(false);
});

it('recognizes Error and DOMException instances across realms while rejecting plain objects and revoked proxies', () => {
  expect(isErrorLike(new Error('local'))).to.equal(true);
  expect(isErrorLike(new TypeError('local type'))).to.equal(true);
  expect(isErrorLike(new DOMException('local abort', 'AbortError'))).to.equal(true);
  expect(isErrorLike(null)).to.equal(false);
  expect(isErrorLike('error')).to.equal(false);
  expect(isErrorLike({ name: 'Error', message: 'spoofed' })).to.equal(false);
  expect(isErrorLike({ [Symbol.toStringTag]: 'Error', name: 'Error', message: 'spoofed' })).to.equal(false);

  const revoked = Proxy.revocable(new Error('revoked'), {});
  revoked.revoke();
  expect(isErrorLike(revoked.proxy)).to.equal(false);

  const frame = document.createElement('iframe');
  document.body.append(frame);
  try {
    const foreignWindow = frame.contentWindow as unknown as {
      Error: ErrorConstructor;
      TypeError: TypeErrorConstructor;
      DOMException: typeof DOMException;
    };
    const foreignError = new foreignWindow.Error('cross-realm');
    const foreignTypeError = new foreignWindow.TypeError('cross-realm type');
    const foreignDomException = new foreignWindow.DOMException('cross-realm abort', 'AbortError');
    expect(foreignError instanceof Error).to.equal(false);
    expect(isErrorLike(foreignError)).to.equal(true);
    expect(isErrorLike(foreignTypeError)).to.equal(true);
    expect(isErrorLike(foreignDomException)).to.equal(true);

    // An engine without `Error.isError()` answers the same.
    const native = Object.getOwnPropertyDescriptor(Error, 'isError');
    Object.defineProperty(Error, 'isError', { configurable: true, value: undefined });
    try {
      for (const error of [foreignError, foreignTypeError, foreignDomException]) {
        expect(isErrorLike(error), error.name).to.equal(true);
      }
      for (const other of [{}, [], { name: 'Error', message: 'spoofed' }]) expect(isErrorLike(other)).to.equal(false);
    } finally {
      if (native) Object.defineProperty(Error, 'isError', native);
      else delete (Error as { isError?: unknown }).isError;
    }
  } finally {
    frame.remove();
  }
});
