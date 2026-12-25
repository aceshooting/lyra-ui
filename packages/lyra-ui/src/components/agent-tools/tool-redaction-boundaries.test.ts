import { expect } from '@open-wc/testing';
import { MAX_REDACTION_DEPTH, MAX_REDACTION_NODES, projectedRedactionFields, redactField } from './tool-redaction.js';

const HIDDEN = 'Value hidden';
type Payload = Record<string, unknown>;
const redact = (value: unknown, ...paths: unknown[]) => redactField(value, 'args', paths, HIDDEN) as Payload;

describe('tool redaction boundaries', () => {
  it('masks a sibling whose fields cannot be listed or read, and keeps the rest', () => {
    const unlisted = new Proxy({ a: 1 }, { ownKeys() { throw new Error('keys'); } });
    const unread = new Proxy({ a: 1 }, { getOwnPropertyDescriptor() { throw new Error('field'); } });
    const plain = { a: 1 };
    const masked = redact({ secret: 's', unlisted, unread, plain }, 'args.secret');
    expect([masked['secret'], masked['unlisted'], masked['unread']]).to.deep.equal([HIDDEN, HIDDEN, HIDDEN]);
    expect(masked['plain'] === plain).to.equal(true);
  });

  it('masks a sibling holding an enumerable getter without running it, and ignores a hidden one', () => {
    let runs = 0;
    const getter = (enumerable: boolean) => Object.defineProperty({ a: 1 }, 'b', { enumerable, get: () => { runs += 1; return 's'; } });
    const hidden = getter(false);
    const masked = redact({ secret: 's', open: getter(true), hidden }, 'args.secret');
    expect(masked['open']).to.equal(HIDDEN);
    expect(masked['hidden'] === hidden).to.equal(true);
    expect(runs).to.equal(0);
  });

  it('masks the whole branch when an object on the path refuses a field read', () => {
    const inner = new Proxy({ secret: 's', other: 1 }, {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'other') throw new Error('field');
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    expect({ ...redact({ inner, kept: 1 }, 'args.inner.secret') }).to.deep.equal({ inner: HIDDEN, kept: 1 });
  });

  it('masks a shared object reached again through another sibling, and scans an unrelated one once', () => {
    const account = { token: 't' };
    const shared = { account };
    const unrelated = { note: 'n' };
    const masked = redact({ account, first: shared, second: { shared }, third: unrelated, fourth: { unrelated } }, 'args.account.token');
    expect(JSON.parse(JSON.stringify(masked))).to.deep.equal({
      account: { token: HIDDEN }, first: { account: { token: HIDDEN } }, second: { shared: { account: { token: HIDDEN } } },
      third: { note: 'n' }, fourth: { unrelated: { note: 'n' } },
    });
    expect((masked['second'] as Payload)['shared'] === masked['first']).to.equal(true);
    expect(masked['third'] === unrelated).to.equal(true);
  });

  it('fails closed when a payload answers two reads of the path differently', () => {
    const decoy = { secret: 'decoy' };
    const real = { secret: 'real', decoy };
    let reads = 0;
    const value = new Proxy({ alias: real, inner: decoy as object }, {
      getOwnPropertyDescriptor(target, key) {
        const descriptor = Reflect.getOwnPropertyDescriptor(target, key);
        if (key !== 'inner' || !descriptor) return descriptor;
        reads += 1;
        return { ...descriptor, value: reads === 1 ? decoy : real };
      },
    });
    const masked = redact(value, 'args.inner.secret');
    expect(masked['inner']).to.equal(HIDDEN);
    expect(reads).to.be.greaterThan(1);
  });

  it('masks what lies past the node and depth ceilings', () => {
    const rows = Array.from({ length: MAX_REDACTION_NODES + 1 }, (_, index) => index);
    expect(redact({ secret: 's', rows: rows.map(id => ({ id })) }, 'args.secret')['rows']).to.equal(HIDDEN);
    expect(redact({ rows }, 'args.rows.0')['rows']).to.equal(HIDDEN);
    expect(redact({ wide: Object.fromEntries(rows.map(id => [`k${id}`, id])) }, 'args.wide.k0')['wide']).to.equal(HIDDEN);
    const path = Array.from({ length: MAX_REDACTION_DEPTH }, (_, index) => `d${index}`);
    let value: Payload = { [path.at(-1)!]: 's', beside: 'too deep to check' };
    for (const key of path.slice(0, -1).reverse()) value = { [key]: value, beside: 'kept' };
    let masked = redact(value, `args.${path.join('.')}`);
    for (const key of path.slice(0, -1)) {
      expect(masked['beside']).to.equal('kept');
      masked = masked[key] as Payload;
    }
    expect({ ...masked }).to.deep.equal({ [path.at(-1)!]: HIDDEN, beside: HIDDEN });
  });

  it('keeps holes in a redacted array empty and hides everything for a hole in the path list', () => {
    const rows: unknown[] = [{ ssn: '1', name: 'A' }];
    rows[2] = { ssn: '2' };
    const masked = redact({ rows }, 'args.rows.0.ssn')['rows'] as unknown[];
    expect(masked).to.have.length(3);
    expect([{ ...(masked[0] as object) }, masked[1], masked[2]]).to.deep.equal([{ ssn: HIDDEN, name: 'A' }, undefined, { ssn: '2' }]);
    const paths: unknown[] = [];
    paths[1] = 'args.rows';
    const projected = projectedRedactionFields(paths)!;
    expect([...projected]).to.deep.equal([undefined, 'args.rows']);
    expect(redactField({ rows }, 'args', projected, HIDDEN)).to.equal(HIDDEN);
  });

  it('reads a field that disappears while it is being copied as undefined', () => {
    const vanishing = (key: string, reads: number) => {
      let seen = 0;
      return new Proxy<Payload>({ secret: 's', gone: 1 }, {
        getOwnPropertyDescriptor(target, name) {
          if (name === key && (seen += 1) > reads) return undefined;
          return Reflect.getOwnPropertyDescriptor(target, name);
        },
      });
    };
    expect(redact(vanishing('gone', 1), 'args.secret')).to.deep.equal({ secret: HIDDEN, gone: undefined });
    const phantom = new Proxy({}, { ownKeys: () => ['ghost'] });
    expect(redact({ secret: 's', phantom }, 'args.secret')['phantom'] === phantom).to.equal(true);
  });
});

it('masks a value whose prototype cannot be read instead of publishing it', () => {
  const hostile = new Proxy({ token: 'secret', note: 'plain' }, {
    getPrototypeOf: () => { throw new Error('unreadable'); },
  });
  expect(redactField({ call: hostile }, 'args', ['args.call.token'], '***')).to.deep.equal({ call: '***' });
});

it('masks everything when a path names the whole value', () => {
  expect(redact({ secret: 's' }, 'args', 'args.secret')).to.equal(HIDDEN);
});
