import { expect } from '@open-wc/testing';
import {
  EMPTY_REDACTION_PATHS,
  MAX_REDACTION_DEPTH,
  MAX_REDACTION_NODES,
  MAX_REDACTION_PATHS,
  MAX_REDACTION_PATH_CHARACTERS,
  TOO_MANY_REDACTION_PATHS,
  projectedRedactionFields,
  redactField,
  redactToolDetail,
} from './tool-redaction.js';

const HIDDEN = 'Value hidden';

function countingProxy<T extends object>(target: T): { proxy: T; reads: () => number } {
  let count = 0;
  const proxy = new Proxy(target, {
    get(object, key, receiver) {
      count++;
      return Reflect.get(object, key, receiver);
    },
    ownKeys(object) {
      count++;
      return Reflect.ownKeys(object);
    },
    getOwnPropertyDescriptor(object, key) {
      count++;
      return Reflect.getOwnPropertyDescriptor(object, key);
    },
    getPrototypeOf(object) {
      count++;
      return Reflect.getPrototypeOf(object);
    },
    has(object, key) {
      count++;
      return Reflect.has(object, key);
    },
  });
  return { proxy, reads: () => count };
}

describe('tool redaction', () => {
  it('keeps the documented ceilings', () => {
    expect([MAX_REDACTION_PATHS, MAX_REDACTION_DEPTH, MAX_REDACTION_NODES, MAX_REDACTION_PATH_CHARACTERS]).to.deep.equal([
      100, 64, 10_000, 4_096,
    ]);
    expect(TOO_MANY_REDACTION_PATHS.length).to.equal(MAX_REDACTION_PATHS + 1);
    expect(Object.isFrozen(EMPTY_REDACTION_PATHS)).to.equal(true);
  });

  it('projects redaction paths through own data descriptors only', () => {
    expect(projectedRedactionFields(undefined)).to.equal(EMPTY_REDACTION_PATHS);
    expect(projectedRedactionFields('args')).to.equal(EMPTY_REDACTION_PATHS);
    expect([...(projectedRedactionFields(['args.apiKey', 'error']) ?? [])]).to.deep.equal(['args.apiKey', 'error']);
    expect(projectedRedactionFields(new Array(101).fill('args'))).to.equal(TOO_MANY_REDACTION_PATHS);

    let accessorRan = false;
    const hostile: string[] = ['args'];
    Object.defineProperty(hostile, 0, {
      get() {
        accessorRan = true;
        return 'args';
      },
    });
    expect(projectedRedactionFields(hostile)).to.equal(undefined);
    expect(accessorRan).to.equal(false);
  });

  it('masks nested fields, walks arrays by index, and leaves dangling paths as no-ops', () => {
    const args = { query: 'lyra', apiKey: 'secret', nested: { keep: 1 } };
    const masked = redactField(args, 'args', ['args.apiKey', 'args.missing.deep'], HIDDEN) as Record<string, unknown>;
    expect(masked['apiKey']).to.equal(HIDDEN);
    expect(masked['query']).to.equal('lyra');
    expect(masked['nested']).to.equal(args.nested);
    expect(Object.getPrototypeOf(masked)).to.equal(null);
    expect(args.apiKey, 'the caller payload is never mutated').to.equal('secret');

    const rows = redactField({ rows: [{ ssn: '1' }, { ssn: '2' }] }, 'result', ['result.rows.1.ssn'], HIDDEN) as {
      rows: Array<Record<string, unknown>>;
    };
    expect(rows.rows[0]?.['ssn']).to.equal('1');
    expect(rows.rows[1]?.['ssn']).to.equal(HIDDEN);

    expect(redactField(args, 'args', ['result.rows'], HIDDEN), 'another root is untouched').to.equal(args);
    expect(redactField('boom', 'error', ['error'], HIDDEN)).to.equal(HIDDEN);
  });

  it('fails closed to the placeholder at every ceiling', () => {
    const value = { a: 1 };
    expect(redactField(value, 'args', new Array(101).fill('args.a'), HIDDEN), '101 paths').to.equal(HIDDEN);
    expect(redactField(value, 'args', [`args.${'x'.repeat(4_092)}`], HIDDEN), '4,097-char path').to.equal(HIDDEN);
    expect(redactField(value, 'args', [`args.${'x'.repeat(4_091)}`], HIDDEN), '4,096-char path is admitted').to.not.equal(
      HIDDEN,
    );
    const deepPath = ['args', ...new Array<string>(65).fill('d')].join('.');
    expect(redactField(value, 'args', [deepPath], HIDDEN), 'depth 65').to.equal(HIDDEN);
    expect(redactField(value, 'args', [7], HIDDEN), 'a non-string path').to.equal(HIDDEN);

    const wide = { items: Array.from({ length: 10_001 }, (_, index) => ({ index })) };
    const masked = redactField(wide, 'args', ['args.items.10000.index'], HIDDEN) as Record<string, unknown>;
    expect(masked['items'], 'a walk past 10,000 nodes masks the branch it was visiting').to.equal(HIDDEN);
  });

  it('memoizes on all five inputs and performs no payload reads on a hit', () => {
    const counted = countingProxy({ apiKey: 'secret', query: 'lyra' });
    const result = { token: 't' };
    const paths = Object.freeze(['args.apiKey', 'result.token']);
    const first = redactToolDetail({ args: counted.proxy, result, error: 'bad' }, paths, HIDDEN);
    expect((first.args as Record<string, unknown>)['apiKey']).to.equal(HIDDEN);
    expect((first.result as Record<string, unknown>)['token']).to.equal(HIDDEN);
    expect(first.error).to.equal('bad');
    expect(Object.isFrozen(first)).to.equal(true);

    const readsAfterFirst = counted.reads();
    expect(readsAfterFirst).to.be.greaterThan(0);
    const hit = redactToolDetail({ args: counted.proxy, result, error: 'bad' }, paths, HIDDEN, first);
    expect(hit === first).to.equal(true);
    expect(counted.reads(), 'a memo hit reads nothing from the payload').to.equal(readsAfterFirst);

    const misses = [
      redactToolDetail({ args: { ...counted.proxy }, result, error: 'bad' }, paths, HIDDEN, first),
      redactToolDetail({ args: counted.proxy, result: { token: 't' }, error: 'bad' }, paths, HIDDEN, first),
      redactToolDetail({ args: counted.proxy, result, error: 'worse' }, paths, HIDDEN, first),
      redactToolDetail({ args: counted.proxy, result, error: 'bad' }, Object.freeze([...paths]), HIDDEN, first),
      redactToolDetail({ args: counted.proxy, result, error: 'bad' }, paths, 'Masqué', first),
    ];
    expect(misses.map((detail) => detail === first)).to.deep.equal([false, false, false, false, false]);
    expect((misses[4]!.args as Record<string, unknown>)['apiKey']).to.equal('Masqué');
  });

  it('passes an undefined result or error through and returns original references when nothing matches', () => {
    const args = { query: 'lyra' };
    const detail = redactToolDetail({ args, result: undefined, error: undefined }, Object.freeze(['result', 'error']), HIDDEN);
    expect(detail.result).to.equal(undefined);
    expect(detail.error).to.equal(undefined);
    expect(detail.args === args).to.equal(true);

    const unredacted = redactToolDetail({ args, result: args, error: 'x' }, EMPTY_REDACTION_PATHS, HIDDEN);
    expect(unredacted.args === args && unredacted.result === args).to.equal(true);
    expect(unredacted.error).to.equal('x');

    const failClosed = redactToolDetail({ args, result: { a: 1 }, error: 'x' }, TOO_MANY_REDACTION_PATHS, HIDDEN);
    expect([failClosed.args, failClosed.result, failClosed.error]).to.deep.equal([HIDDEN, HIDDEN, HIDDEN]);
  });
  it('treats a hostile array length as unreadable instead of iterating it', () => {
    for (const reported of [-1, 1.5, Number.MAX_SAFE_INTEGER + 2, 'three', Number.NaN]) {
      const hostile = new Proxy(['args'], {
        getOwnPropertyDescriptor(target, key) {
          const real = Reflect.getOwnPropertyDescriptor(target, key);
          return key === 'length' && real ? { ...real, value: reported } : real;
        },
      });
      expect(projectedRedactionFields(hostile), String(reported)).to.equal(undefined);
    }
  });

  it('keeps a scalar that sits below a masked-path prefix and masks a branch whose array cannot be read', () => {
    const masked = redactField({ note: 'plain', token: 'secret' }, 'args', ['args.token', 'args.note.inner'], HIDDEN) as Record<string, unknown>;
    expect(masked['token']).to.equal(HIDDEN);
    expect(masked['note']).to.equal('plain');

    const unreadable = new Proxy([1, 2], {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'length') throw new Error('hostile length');
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    expect(redactField(unreadable, 'args', ['args.0.secret'], HIDDEN)).to.equal(HIDDEN);
    const nested = redactField({ rows: unreadable, other: 1 }, 'args', ['args.rows.0.secret'], HIDDEN) as Record<string, unknown>;
    expect(nested['rows']).to.equal(HIDDEN);
    expect(nested['other']).to.equal(1);
  });

  it('fails closed on a revoked projection and masks an object branch whose getter throws', () => {
    const revoked = Proxy.revocable([] as unknown[], {});
    revoked.revoke();
    expect(projectedRedactionFields(revoked.proxy)).to.equal(undefined);

    const trap = { visible: 1 };
    Object.defineProperty(trap, 'boom', { enumerable: true, get() { throw new Error('getter exploded'); } });
    const masked = redactField({ trap, other: 2 }, 'args', ['args.trap.boom.secret'], HIDDEN) as Record<string, unknown>;
    expect(masked['trap']).to.equal(HIDDEN);
    expect(masked['other']).to.equal(2);
  });

  it('resolves circular back-edges to active redacted clones while preserving untouched acyclic siblings', () => {
    const cyclic: Record<string, unknown> = { secret: 'top-secret', ok: 1 };
    cyclic['self'] = cyclic;
    const masked = redactField(cyclic, 'args', ['args.secret'], HIDDEN) as Record<string, unknown>;
    expect(masked['secret']).to.equal(HIDDEN);
    expect(masked['ok']).to.equal(1);
    expect(masked['self'] === masked).to.equal(true);
    expect((masked['self'] as Record<string, unknown>)['secret']).to.equal(HIDDEN);

    const nestedSelf: Record<string, unknown> = { secret: 'top-secret' };
    nestedSelf['self'] = nestedSelf;
    const maskedNested = redactField(nestedSelf, 'args', ['args.self.secret'], HIDDEN) as Record<string, unknown>;
    const inner = maskedNested['self'] as Record<string, unknown>;
    expect(inner['secret']).to.equal(HIDDEN);
    expect(inner['self'] === inner).to.equal(true);

    const cyclicArray: unknown[] = [{ secret: 'top-secret' }];
    cyclicArray.push(cyclicArray);
    const maskedArray = redactField(cyclicArray, 'args', ['args.0.secret'], HIDDEN) as unknown[];
    expect((maskedArray[0] as Record<string, unknown>)['secret']).to.equal(HIDDEN);
    expect(maskedArray[1] === maskedArray).to.equal(true);

    const shared = { keep: 1 };
    const dag = { first: shared, second: shared, secret: 'top-secret' };
    const maskedDag = redactField(dag, 'args', ['args.secret'], HIDDEN) as Record<string, unknown>;
    expect(maskedDag['secret']).to.equal(HIDDEN);
    expect(maskedDag['first'] === shared).to.equal(true);
    expect(maskedDag['second'] === shared).to.equal(true);
  });

  it('masks a redacted original reached again through an indirect cycle or an off-path alias', () => {
    const root: Record<string, unknown> = { secret: 'top-secret', meta: {} };
    (root['meta'] as Record<string, unknown>)['owner'] = root;
    const masked = redactField(root, 'args', ['args.secret'], HIDDEN) as Record<string, unknown>;
    const owner = (masked['meta'] as Record<string, unknown>)['owner'] as Record<string, unknown>;
    expect(owner['secret']).to.equal(HIDDEN);
    expect(owner === masked).to.equal(true);
    expect(masked['meta'] === root['meta']).to.equal(false);

    const leaf = { secret: 'top-secret', keep: 1 };
    const aliased = { a: leaf, b: leaf };
    const maskedAlias = redactField(aliased, 'args', ['args.a.secret'], HIDDEN) as Record<
      string,
      Record<string, unknown>
    >;
    expect(maskedAlias['a']!['secret']).to.equal(HIDDEN);
    expect(maskedAlias['b']!['secret']).to.equal(HIDDEN);
    expect(maskedAlias['b']!['keep']).to.equal(1);

    const deepAlias = { a: leaf, list: [{ nested: { ref: leaf } }], untouched: { keep: 2 } };
    const maskedDeep = redactField(deepAlias, 'args', ['args.a.secret'], HIDDEN) as Record<string, unknown>;
    expect(JSON.stringify(maskedDeep)).to.not.contain('top-secret');
    expect(maskedDeep['untouched'] === deepAlias.untouched).to.equal(true);

    const accessorNeighbour: Record<string, unknown> = { secret: 'top-secret', meta: {} };
    Object.defineProperty(accessorNeighbour['meta'], 'owner', { enumerable: true, get: () => accessorNeighbour });
    const maskedAccessor = redactField(accessorNeighbour, 'args', ['args.secret'], HIDDEN) as Record<string, unknown>;
    expect(maskedAccessor['meta']).to.equal(HIDDEN);

    const wide: Record<string, unknown> = { secret: 'top-secret' };
    const rows: unknown[] = [];
    for (let index = 0; index < MAX_REDACTION_NODES + 1; index++) rows.push({ index });
    rows.push({ owner: wide });
    wide['rows'] = rows;
    const maskedWide = redactField(wide, 'args', ['args.secret'], HIDDEN) as Record<string, unknown>;
    expect(maskedWide['secret']).to.equal(HIDDEN);
    expect(maskedWide['rows']).to.equal(HIDDEN);
  });

  it('never invokes untrusted getters and fails closed on hostile lengths or prototypes', () => {
    let getterRan = false;
    const matchedObj: Record<string, unknown> = { ok: 1 };
    Object.defineProperty(matchedObj, 'apiKey', {
      enumerable: true,
      get() {
        getterRan = true;
        return 'secret';
      },
    });
    const maskedMatched = redactField(matchedObj, 'args', ['args.apiKey'], HIDDEN) as Record<string, unknown>;
    expect(maskedMatched['apiKey']).to.equal(HIDDEN);
    expect(maskedMatched['ok']).to.equal(1);
    expect(getterRan).to.equal(false);

    const unmatchedObj: Record<string, unknown> = { apiKey: 'secret' };
    Object.defineProperty(unmatchedObj, 'trap', {
      enumerable: true,
      get() {
        getterRan = true;
        return 'nope';
      },
    });
    expect(redactField(unmatchedObj, 'args', ['args.apiKey'], HIDDEN)).to.equal(HIDDEN);
    expect(getterRan).to.equal(false);

    const matchedArr: unknown[] = ['a', 'b'];
    Object.defineProperty(matchedArr, 0, {
      enumerable: true,
      configurable: true,
      get() {
        getterRan = true;
        return 'secret';
      },
    });
    const maskedArr = redactField(matchedArr, 'args', ['args.0'], HIDDEN) as unknown[];
    expect(maskedArr).to.deep.equal([HIDDEN, 'b']);
    expect(getterRan).to.equal(false);
    expect(redactField(matchedArr, 'args', ['args.1'], HIDDEN)).to.equal(HIDDEN);
    expect(getterRan).to.equal(false);

    for (const reported of [-1, 1.5, Number.MAX_SAFE_INTEGER + 2, 'three', Number.NaN]) {
      const hostileArray = new Proxy(['secret'], {
        getOwnPropertyDescriptor(target, key) {
          const real = Reflect.getOwnPropertyDescriptor(target, key);
          return key === 'length' && real ? { ...real, value: reported } : real;
        },
      });
      expect(redactField(hostileArray, 'args', ['args.0'], HIDDEN), String(reported)).to.equal(HIDDEN);
    }

    const hostileProto = new Proxy({}, {
      getPrototypeOf() {
        throw new Error('hostile prototype');
      },
    });
    expect(redactField(hostileProto, 'args', ['args.missing'], HIDDEN)).to.equal(HIDDEN);
  });

  it('keeps non-plain built-in leaves intact on dangling paths while masking matching class fields', () => {
    const builtIns = [
      new Date('2026-01-01T00:00:00Z'),
      new Map([['a', 1]]),
      new Set([1]),
      /secret/g,
      new URL('https://example.com'),
      new Error('boom'),
      Object.assign(new Error('with-code'), { code: 500 }),
    ];
    for (const leaf of builtIns) {
      expect(redactField(leaf, 'args', ['args.missing'], HIDDEN) === leaf).to.equal(true);
    }

    class Credentials {
      token = 'secret';
      user = 'ada';
    }
    const creds = new Credentials();
    expect(redactField(creds, 'args', ['args.missing'], HIDDEN) === creds).to.equal(true);
    const masked = redactField(creds, 'args', ['args.token'], HIDDEN) as Record<string, unknown>;
    expect(masked['token']).to.equal(HIDDEN);
    expect(masked['user']).to.equal('ada');
  });
});
