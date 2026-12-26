import { expect } from '@open-wc/testing';
import type { ReactiveController, ReactiveControllerHost } from 'lit';
import type { LyraIndexedView } from '../data-sources.js';
import { SourceWindowController, type SourceWindowOptions } from './source-window-controller.js';

type Row = { key: string };
function setup(options: Partial<SourceWindowOptions<Row>> = {}) {
  const controllers = new Set<ReactiveController>();
  const host = Object.assign(document.createElement('div'), {
    addController: (controller: ReactiveController) => controllers.add(controller),
    removeController: (controller: ReactiveController) => controllers.delete(controller),
    requestUpdate: () => {}, updateComplete: Promise.resolve(true),
  }) satisfies HTMLElement & ReactiveControllerHost;
  document.body.append(host);
  const control = new SourceWindowController<Row>(host, {
    pageSize: 1, maxRows: 3, maxPages: 3, maxConcurrent: 1,
    normalize: value => {
      if (!value || typeof value !== 'object' || !('key' in value) || typeof value.key !== 'string') throw new TypeError('Invalid row');
      return { key: value.key };
    }, keyOf: value => value.key, onChange: () => {}, ...options,
  });
  const owner = {};
  return { control, host,
    bind: (view: LyraIndexedView<Row>) => control.bind({ owner, revision: 1, epoch: 0, locale: 'en', view }),
    cleanup: () => { host.remove(); controllers.forEach(controller => controller.hostDisconnected?.()); },
  };
}

describe('source window provider boundaries', () => {
  it('rejects ambiguous or absent access modes and clears previously admitted rows', () => {
    const test = setup();
    try {
      for (const ambiguous of [false, true]) {
        test.bind({ count: 1, itemAt: () => ({ key: 'original' }) });
        expect(test.control.source.itemAt(0).state).to.equal('ready');
        const candidate = { count: 1, itemAt: () => ({ key: 'invalid' }) };
        Reflect.set(candidate, ambiguous ? 'read' : 'itemAt', ambiguous ? () => [] : undefined);
        expect(() => test.bind(candidate)).to.throw('Source must provide indexed or ranged access');
        expect(test.control.source.count).to.equal(0);
        expect(test.control.source.indexOfKey!('original')).to.equal(-1);
      }
    } finally { test.cleanup(); }
  });

  it('retains a replacement bound from metadata access even when the abandoned count is invalid', () => {
    const test = setup();
    try {
      for (const count of [1, -1]) {
        const candidate = { get count() {
          test.bind({ count: 2, itemAt: index => ({ key: `replacement-${index}` }) });
          return count;
        }, itemAt: () => ({ key: 'obsolete' }) };
        if (count < 0) expect(() => test.bind(candidate)).to.throw(RangeError);
        else test.bind(candidate);
        expect(test.control.source.count).to.equal(2);
        const slot = test.control.source.itemAt(1);
        expect(slot.state === 'ready' ? slot.value.key : '').to.equal('replacement-1');
        expect(test.control.source.indexOfKey!('obsolete')).to.equal(-1);
      }
    } finally { test.cleanup(); }
  });

  it('settles a queued lookup if the host is removed before provider dispatch', async () => {
    const test = setup(); let lookups = 0;
    test.bind({ count: 1, itemAt: () => ({ key: 'row' }), indexOfKey: () => { lookups++; return 0; } });
    try {
      const result = test.control.resolveKey('row');
      test.host.remove();
      expect(await result).to.equal(null);
      expect(lookups).to.equal(0);
      expect(await test.control.ensure(0)).to.equal(false);
    } finally { test.cleanup(); }
  });

  it('discards row normalization when a key callback replaces the source', () => {
    const test = setup(); let replacement = false;
    try {
      test.bind({ count: 1, itemAt: () => ({ key: 'old' }), keyAt: () => {
        if (!replacement) {
          replacement = true;
          test.bind({ count: 1, itemAt: () => ({ key: 'new' }) });
        }
        return 'old';
      } });
      expect(test.control.source.itemAt(0).state).to.equal('loading');
      const slot = test.control.source.itemAt(0);
      expect(slot.state === 'ready' ? slot.value.key : '').to.equal('new');
      expect(test.control.source.keyAt!(0)).to.equal('new');
      expect(test.control.source.indexOfKey!('old')).to.equal(-1);
    } finally { test.cleanup(); }
  });

  it('reports key mismatches and throwing synchronous lookups without publishing false identity', async () => {
    const test = setup();
    try {
      test.bind({ count: 1, itemAt: () => ({ key: 'row' }), keyAt: () => 'other',
        indexOfKey: () => { throw new Error('Unavailable index'); } });
      expect(await test.control.ensure(0)).to.equal(false);
      expect(test.control.source.itemAt(0).state).to.equal('error');
      expect(test.control.source.indexOfKey!('row')).to.equal(-1);
      expect(await test.control.resolveKey('row')).to.equal(null);
    } finally { test.cleanup(); }
  });

  it('rejects duplicate identities across completed pages while retaining the original page', async () => {
    const test = setup();
    try {
      test.bind({ count: 2, read: async () => [{ key: 'same' }] });
      expect(await test.control.ensure(0)).to.equal(true);
      expect(await test.control.ensure(1)).to.equal(false);
      expect(test.control.source.itemAt(0).state).to.equal('ready');
      expect(test.control.source.itemAt(1).state).to.equal('error');
      expect(test.control.source.indexOfKey!('same')).to.equal(0);
      expect(test.control.source.keyAt!(1)).to.equal(1);
    } finally { test.cleanup(); }
  });

  it('protects demanded indexed rows when their combined keys fill the cache budget', () => {
    const test = setup({ maxRows: 32, maxWeight: 32, weightOf: () => 1 });
    const key = (index: number) => String(index).padEnd(65_536, 'x');
    try {
      test.bind({ count: 32, itemAt: index => ({ key: key(index) }) });
      test.control.requestRange(0, 32);
      for (let index = 0; index < 30; index++) expect(test.control.source.itemAt(index).state).to.equal('ready');
      expect(test.control.source.itemAt(30).state).to.equal('error');
      expect(test.control.source.indexOfKey!(key(0))).to.equal(0);
      expect(test.control.source.indexOfKey!(key(29))).to.equal(29);
      expect(test.control.source.indexOfKey!(key(30))).to.equal(-1);
    } finally { test.cleanup(); }
  });

  it('rejects a complete range that would evict another demanded page for key storage', async () => {
    const test = setup({ pageSize: 16, maxRows: 32, maxPages: 2, maxWeight: 32, weightOf: () => 1 });
    const key = (index: number) => String(index).padEnd(65_536, 'x');
    try {
      test.bind({ count: 32, read: async ({ offset, limit }) => Array.from({ length: limit }, (_, index) => ({ key: key(offset + index) })) });
      test.control.requestRange(0, 32);
      expect(await test.control.ensure(0)).to.equal(true);
      expect(await test.control.ensure(16)).to.equal(false);
      expect(test.control.source.itemAt(0).state).to.equal('ready');
      expect(test.control.source.itemAt(16).state).to.equal('error');
      expect(test.control.source.indexOfKey!(key(15))).to.equal(15);
      expect(test.control.source.indexOfKey!(key(16))).to.equal(-1);
    } finally { test.cleanup(); }
  });
});

it('does not queue a range after capability detection replaces its binding', async () => {
  const test = setup(); let armed = false, reads = 0;
  const view = { count: 2, read: async () => { reads++; return [{ key: 'obsolete' }]; } };
  Object.defineProperty(view, 'itemAt', { get() {
    if (armed) { armed = false; test.bind({ count: 1, itemAt: () => ({ key: 'replacement' }) }); }
    return undefined;
  } });
  try {
    test.bind(view); armed = true;
    expect(test.control.source.itemAt(0).state).to.equal('loading');
    await Promise.resolve();
    expect(reads).to.equal(0);
    const current = test.control.source.itemAt(0);
    expect(current.state === 'ready' && current.value.key).to.equal('replacement');
  } finally { test.cleanup(); }
});

for (const callback of ['normalize', 'keyOf', 'weightOf'] as const) {
  it(`settles an obsolete range when ${callback} ensures a different row`, async () => {
    let armed = true, replacements = 0;
    let replacement: Promise<boolean> | undefined;
    const move = () => {
      if (!armed) return;
      armed = false; replacements++;
      replacement = test.control.ensure(2);
    };
    const test = setup({ maxWeight: 1,
      normalize: value => { if (callback === 'normalize') move(); return value as Row; },
      keyOf: value => { if (callback === 'keyOf') move(); return value.key; },
      weightOf: () => { if (callback === 'weightOf') move(); return 1; },
    });
    const reads: number[] = [];
    try {
      test.bind({ count: 3, read: async ({ offset }) => { reads.push(offset); return [{ key: `row-${offset}` }]; } });
      expect(await test.control.ensure(0)).to.equal(false);
      expect(replacements).to.equal(1);
      expect(await replacement).to.equal(true);
      expect(test.control.source.indexOfKey!('row-0')).to.equal(-1);
      const current = test.control.source.itemAt(2);
      expect(current.state === 'ready' && current.value.key).to.equal('row-2');
      expect(reads).to.deep.equal([0, 2]);
    } finally { test.cleanup(); }
  });
}


for (const access of ['indexed', 'ranged'] as const) {
  it(`evicts an out-of-view ${access} row to admit a weighted replacement`, async () => {
    const test = setup({ maxWeight: 3, weightOf: () => 2 });
    const row = (index: number) => ({ key: `row-${index}` });
    try {
      test.bind(access === 'indexed'
        ? { count: 3, itemAt: row }
        : { count: 3, read: async ({ offset }) => [row(offset)] });
      test.control.requestRange(0, 1);
      expect(await test.control.ensure(0)).to.equal(true);
      expect(test.control.source.indexOfKey!('row-0')).to.equal(0);
      test.control.requestRange(1, 2);
      expect(await test.control.ensure(1)).to.equal(true);
      expect(test.control.source.indexOfKey!('row-0')).to.equal(-1);
      expect(test.control.source.indexOfKey!('row-1')).to.equal(1);
    } finally { test.cleanup(); }
  });
}

it('keeps the visible row when a second demanded row exceeds the total weight budget', async () => {
  const test = setup({ maxWeight: 3, weightOf: () => 2 });
  try {
    test.bind({ count: 2, read: async ({ offset }) => [{ key: `row-${offset}` }] });
    test.control.requestRange(0, 1);
    expect(await test.control.ensure(0)).to.equal(true);
    test.control.requestRange(0, 2);
    expect(await test.control.ensure(1)).to.equal(false);
    expect(test.control.source.itemAt(0).state).to.equal('ready');
    expect(test.control.source.itemAt(1).state).to.equal('error');
    test.control.requestRange(1, 2);
    expect(await test.control.ensure(1)).to.equal(true);
    expect(test.control.source.indexOfKey!('row-1')).to.equal(1);
  } finally { test.cleanup(); }
});

it('answers no index for a key that is not a string', () => {
  const test = setup();
  try {
    test.bind({ count: 1, itemAt: () => ({ key: '5' }) });
    expect(test.control.source.itemAt(0).state).to.equal('ready');
    expect([test.control.source.indexOfKey!('5'), test.control.source.indexOfKey!(5)]).to.deep.equal([0, -1]);
  } finally { test.cleanup(); }
});

it('drops a reply received while briefly detached once another range is wanted', async () => {
  const controllers = new Set<ReactiveController>();
  const host = Object.assign(document.createElement('div'), {
    addController: (controller: ReactiveController) => controllers.add(controller),
    removeController: (controller: ReactiveController) => controllers.delete(controller),
    requestUpdate: () => {}, updateComplete: Promise.resolve(true),
  }) satisfies HTMLElement & ReactiveControllerHost;
  document.body.append(host);
  const control = new SourceWindowController<Row>(host, {
    pageSize: 10, maxRows: 50, maxPages: 5, maxConcurrent: 1, deferDisconnect: true,
    normalize: value => value as Row, keyOf: value => value.key, onChange: () => {},
  });
  const move = { out: () => { host.remove(); controllers.forEach(controller => controller.hostDisconnected?.()); },
    in: () => { document.body.append(host); controllers.forEach(controller => controller.hostConnected?.()); } };
  const offsets: number[] = [];
  control.bind({ owner: {}, revision: 1, epoch: 0, locale: 'en', view: { count: 40, read: ({ offset, limit }) => {
    offsets.push(offset);
    if (offsets.length === 1) queueMicrotask(() => { queueMicrotask(() => { move.in(); control.requestRange(20, 30); }); move.out(); });
    return Array.from({ length: limit }, (_, index) => ({ key: `k${offset + index}` })) as unknown as Promise<Row[]>;
  } } });
  try {
    control.requestRange(0, 10);
    for (let turn = 0; turn < 40; turn++) await Promise.resolve();
    const wanted = control.source.itemAt(20);
    expect(wanted.state === 'ready' ? wanted.value.key : wanted.state).to.equal('k20');
    expect(offsets).to.include(20);
  } finally { move.out(); }
});

describe('SourceWindowController boundary & lifecycle edges', () => {
  it('ignores requestRange while unbound or disconnected, rejects out-of-range itemAt, and reads cached ranged keyAt', async () => {
    const test = setup({ pageSize: 2, maxRows: 4, maxPages: 2 });
    try {
      // Unbound requestRange is a no-op; out-of-range itemAt returns an error slot.
      test.control.requestRange(0, 2);
      expect(test.control.source.itemAt(-1).state).to.equal('error');
      expect(test.control.source.itemAt(0).state).to.equal('error');

      test.bind({ count: 4, read: async ({ offset, limit }) => Array.from({ length: limit }, (_, i) => ({ key: `rk-${offset + i}` })) });
      expect(test.control.source.keyAt!(0)).to.equal(0);
      expect(await test.control.ensure(0)).to.equal(true);
      expect(test.control.source.keyAt!(0)).to.equal('rk-0');
      expect(test.control.source.keyAt!(1)).to.equal('rk-1');

      // Disconnected requestRange is a no-op.
      test.host.remove();
      test.control.requestRange(2, 4);
      expect(test.control.source.itemAt(2).state).to.equal('loading');
    } finally { test.cleanup(); }
  });

  it('handles lookup lease denial, throwing rebind during indexed itemAt, and weighted eviction past error slots', async () => {
    // 1. Lookup lease denial when authority was never connected after detached host creation.
    const controllers = new Set<ReactiveController>();
    const detachedHost = Object.assign(document.createElement('div'), {
      addController: (c: ReactiveController) => controllers.add(c),
      removeController: (c: ReactiveController) => controllers.delete(c),
      requestUpdate: () => {},
      updateComplete: Promise.resolve(true),
    }) satisfies HTMLElement & ReactiveControllerHost;
    const detachedControl = new SourceWindowController<Row>(detachedHost, {
      pageSize: 1, maxRows: 2, maxPages: 2, maxConcurrent: 1,
      normalize: (v) => v as Row, keyOf: (v) => v.key, onChange: () => {},
    });
    document.body.append(detachedHost);
    try {
      // Connect only the outer controller so authority.begin() returns undefined.
      detachedControl.hostConnected();
      detachedControl.bind({ owner: {}, revision: 1, epoch: 0, locale: 'en', view: { count: 1, itemAt: () => ({ key: 'a' }), indexOfKey: () => 0 } });
      expect(await detachedControl.resolveKey('a')).to.equal(null);
    } finally {
      detachedHost.remove();
      controllers.forEach((c) => c.hostDisconnected?.());
    }

    // 2. Indexed itemAt that replaces its binding and then throws returns loading rather than poisoning the replacement.
    const test = setup();
    try {
      let thrown = false;
      test.bind({
        count: 2,
        itemAt: () => {
          if (!thrown) {
            thrown = true;
            test.bind({ count: 2, itemAt: (index) => ({ key: `fresh-${index}` }) });
            throw new Error('aborted old read');
          }
          return { key: 'unused' };
        },
      });
      expect(test.control.source.itemAt(0).state).to.equal('loading');
      const slot = test.control.source.itemAt(0);
      expect(slot.state === 'ready' && slot.value.key).to.equal('fresh-0');
    } finally { test.cleanup(); }

    // 3. Weighted eviction skips local error slots (weight undefined) and evicts weighted rows instead.
    const weighted = setup({ maxRows: 4, maxPages: 4, maxWeight: 3, weightOf: () => 2 });
    try {
      weighted.bind({
        count: 4,
        itemAt: (index) => {
          if (index === 0) throw new Error('bad row');
          return { key: `w-${index}` };
        },
      });
      expect(weighted.control.source.itemAt(0).state).to.equal('error');
      weighted.control.requestRange(1, 2);
      expect(weighted.control.source.itemAt(1).state).to.equal('ready');
      weighted.control.requestRange(2, 3);
      expect(weighted.control.source.itemAt(2).state).to.equal('ready');
      expect(weighted.control.source.indexOfKey!('w-1')).to.equal(-1);
      expect(weighted.control.source.indexOfKey!('w-2')).to.equal(2);
    } finally { weighted.cleanup(); }
  });

  it('drops undemanded abandoned pages, flushes deferred teardown on adoption, and resumes queued pages after a same-task move', async () => {
    const controllers = new Set<ReactiveController>();
    const host = Object.assign(document.createElement('div'), {
      addController: (c: ReactiveController) => controllers.add(c),
      removeController: (c: ReactiveController) => controllers.delete(c),
      requestUpdate: () => {},
      updateComplete: Promise.resolve(true),
    }) satisfies HTMLElement & ReactiveControllerHost;
    document.body.append(host);
    const control = new SourceWindowController<Row>(host, {
      pageSize: 10, maxRows: 50, maxPages: 5, maxConcurrent: 1, deferDisconnect: true,
      normalize: (v) => v as Row, keyOf: (v) => v.key, onChange: () => {},
    });
    const out = () => { host.remove(); controllers.forEach((c) => c.hostDisconnected?.()); };
    const back = () => { document.body.append(host); controllers.forEach((c) => c.hostConnected?.()); };
    let reads = 0;
    control.bind({
      owner: {}, revision: 1, epoch: 0, locale: 'en',
      view: {
        count: 40,
        read: ({ offset, limit }) => {
          reads += 1;
          if (offset === 0 && reads === 1) {
            // Move demand onto index 20 (without dropping page 0), then detach right before
            // the synchronous reply settles and reattach before DeferredTeardown clears pages.
            queueMicrotask(() => {
              control.source.itemAt(20);
              queueMicrotask(back);
              out();
            });
          }
          return Array.from({ length: limit }, (_, i) => ({ key: `m-${offset + i}` })) as unknown as Promise<Row[]>;
        },
      },
    });
    try {
      // 1. Same-task move while a second page is queued resumes pumping queued pages, and page 0
      //    arriving while detached (no longer demanded) is dropped in finally.
      control.requestRange(0, 20);
      out();
      back();
      for (let i = 0; i < 30; i += 1) await Promise.resolve();
      expect(control.source.indexOfKey!('m-0')).to.equal(-1);
      expect(control.source.itemAt(20).state).to.equal('ready');
      // 2. adopted() flushes deferred teardown cleanly.
      out();
      control.adopted();
      back();
      expect(control.source.indexOfKey!('m-20')).to.equal(-1);
    } finally { out(); }
  });

  it('handles abort-triggered rebind during weighted eviction, error-page retry drop, and key-budget eviction', async () => {
    // 1. Concurrent weighted eviction triggers page 0's abort callback before page 0's finally clears its channel.
    const wTest2 = setup({ pageSize: 1, maxRows: 3, maxPages: 3, maxConcurrent: 2, maxWeight: 3, weightOf: () => 2 });
    let r0!: (rows: Row[]) => void;
    let r1!: (rows: Row[]) => void;
    let wAborted = false;
    try {
      wTest2.bind({
        count: 3,
        read: ({ offset, signal }) => {
          if (offset === 0) {
            signal.addEventListener('abort', () => {
              wAborted = true;
              wTest2.bind({ count: 1, itemAt: () => ({ key: 'after-weight-abort' }) });
            }, { once: true });
            return new Promise<Row[]>((resolve) => { r0 = resolve; });
          }
          return new Promise<Row[]>((resolve) => { r1 = resolve; });
        },
      });
      const p0 = wTest2.control.ensure(0);
      const p1 = wTest2.control.ensure(1);
      for (let i = 0; i < 6; i += 1) await Promise.resolve();
      // Demand is now on index 1 only (from ensure(1)), while both pages 0 and 1 are loading.
      r0([{ key: 'p0' }]);
      r1([{ key: 'p1' }]);
      await Promise.all([p0, p1]);
      expect(wAborted).to.equal(true);
      const slot = wTest2.control.source.itemAt(0);
      expect(slot.state === 'ready' && slot.value.key).to.equal('after-weight-abort');
    } finally { wTest2.cleanup(); }

    // 2. Retrying an errored page inside onChange (which runs before finally clears channel)
    //    aborts the errored page's channel and respects a rebind or disconnect from its abort listener.
    let eReject!: (err: unknown) => void;
    let retryResult: Promise<boolean> | undefined;
    let retriedOnce = false;
    const eTest = setup({
      pageSize: 1, maxRows: 2, maxPages: 2, maxConcurrent: 1,
      onChange: () => {
        if (!retriedOnce) {
          retriedOnce = true;
          retryResult = eTest.control.ensure(0);
        }
      },
    });
    try {
      eTest.bind({
        count: 2,
        read: ({ signal }) => {
          signal.addEventListener('abort', () => {
            eTest.bind({ count: 1, itemAt: () => ({ key: 'after-retry-abort' }) });
          }, { once: true });
          return new Promise<Row[]>((_resolve, reject) => { eReject = reject; });
        },
      });
      const failed = eTest.control.ensure(0);
      for (let i = 0; i < 6; i += 1) await Promise.resolve();
      eReject(new Error('transient'));
      await failed;
      for (let i = 0; i < 6; i += 1) await Promise.resolve();
      expect(await retryResult).to.equal(false);
      const slot = eTest.control.source.itemAt(0);
      expect(slot.state === 'ready' && slot.value.key).to.equal('after-retry-abort');
    } finally { eTest.cleanup(); }

    // 2b. Same error-page retry drop inside onChange when the abort listener removes the host without changing windowVersion.
    let eReject2!: (err: unknown) => void;
    let retry2: Promise<boolean> | undefined;
    let retried2 = false;
    const eTest2 = setup({
      pageSize: 1, maxRows: 2, maxPages: 2, maxConcurrent: 1,
      onChange: () => {
        if (!retried2) {
          retried2 = true;
          retry2 = eTest2.control.ensure(0);
        }
      },
    });
    try {
      eTest2.bind({
        count: 2,
        read: ({ signal }) => {
          signal.addEventListener('abort', () => {
            eTest2.host.remove();
          }, { once: true });
          return new Promise<Row[]>((_resolve, reject) => { eReject2 = reject; });
        },
      });
      const failed2 = eTest2.control.ensure(0);
      for (let i = 0; i < 6; i += 1) await Promise.resolve();
      eReject2(new Error('transient-2'));
      await failed2;
      for (let i = 0; i < 6; i += 1) await Promise.resolve();
      expect(await retry2).to.equal(false);
    } finally { eTest2.cleanup(); }

    // 3. Key-budget eviction of a just-completed concurrent page aborts its channel and stops acceptance on rebind.
    const kTest = setup({ pageSize: 30, maxRows: 60, maxPages: 2, maxConcurrent: 2 });
    let k0!: (rows: Row[]) => void;
    let k1!: (rows: Row[]) => void;
    let kAborted = false;
    const bigKey = (index: number) => String(index).padEnd(40_000, 'k');
    try {
      kTest.bind({
        count: 60,
        read: ({ offset, signal }) => {
          if (offset === 0) {
            signal.addEventListener('abort', () => {
              kAborted = true;
              kTest.bind({ count: 1, itemAt: () => ({ key: 'after-key-abort' }) });
            }, { once: true });
            return new Promise<Row[]>((resolve) => { k0 = resolve; });
          }
          return new Promise<Row[]>((resolve) => { k1 = resolve; });
        },
      });
      const kp0 = kTest.control.ensure(0);
      const kp1 = kTest.control.ensure(30);
      for (let i = 0; i < 6; i += 1) await Promise.resolve();
      k0(Array.from({ length: 30 }, (_, i) => ({ key: bigKey(i) })));
      k1(Array.from({ length: 30 }, (_, i) => ({ key: bigKey(30 + i) })));
      await Promise.all([kp0, kp1]);
      expect(kAborted).to.equal(true);
      const slot = kTest.control.source.itemAt(0);
      expect(slot.state === 'ready' && slot.value.key).to.equal('after-key-abort');
    } finally { kTest.cleanup(); }
  });
});
