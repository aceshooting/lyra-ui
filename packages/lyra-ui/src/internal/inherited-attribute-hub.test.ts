import { expect } from '@open-wc/testing';
import { subscribeInheritedAttributes } from './inherited-attribute-hub.js';

describe('shared inherited attribute observation', () => {
  it('uses one observer per root and dispatches only subscribed attributes', async () => {
    const root = document.createElement('div');
    document.body.append(root);
    const first: string[] = [];
    const second: string[] = [];
    let constructions = 0;
    class CountingObserver extends MutationObserver {
      constructor(callback: MutationCallback) {
        super(callback);
        constructions += 1;
      }
    }
    const releaseFirst = subscribeInheritedAttributes(root, CountingObserver, {
      attributes: ['lang'],
      changed: (records) => first.push(...records.map((record) => record.attributeName ?? '')),
    });
    const releaseSecond = subscribeInheritedAttributes(root, CountingObserver, {
      attributes: ['data-lr-motion'],
      changed: (records) => second.push(...records.map((record) => record.attributeName ?? '')),
    });
    try {
      expect(constructions).to.equal(1);
      root.setAttribute('lang', 'fr');
      root.setAttribute('data-lr-motion', 'reduce');
      root.setAttribute('title', 'unrelated');
      await new Promise<void>((resolve) => queueMicrotask(resolve));
      expect(first).to.deep.equal(['lang']);
      expect(second).to.deep.equal(['data-lr-motion']);
    } finally {
      releaseFirst?.();
      releaseSecond?.();
      root.remove();
    }
  });
});

it('flushes pending records once to live subscribers and keeps unsubscribe silent', () => {
  const root = document.createElement('div');
  let first = 0; let second = 0;
  const a = subscribeInheritedAttributes(root, MutationObserver, { attributes: ['hidden'], changed: () => first++ })!;
  const b = subscribeInheritedAttributes(root, MutationObserver, { attributes: ['hidden'], changed: () => second++ })!;
  try {
    root.hidden = true; a.flush(); a.flush();
    expect(first).equal(1); expect(second).equal(1);
    root.hidden = false; a();
    expect(first).equal(1); expect(second).equal(2);
    a.flush(); expect(first).equal(1);
  } finally { a(); b(); }
});
it('does not notify a subscriber removed reentrantly during flush', () => {
  const root = document.createElement('div');
  let first = 0; let second = 0;
  let b: (() => void) | undefined;
  const a = subscribeInheritedAttributes(root, MutationObserver, { attributes: ['hidden'], changed: () => { first++; b?.(); a?.flush(); } })!;
  b = subscribeInheritedAttributes(root, MutationObserver, { attributes: ['hidden'], changed: () => second++ });
  try {
    root.hidden = true; a.flush();
    expect(first).equal(1); expect(second).equal(0);
  } finally { a(); b?.(); }
});

it('keeps identical subscriber churn at one observer configuration and preserves pending delivery', () => {
  const root = document.createElement('div');
  let configurations = 0;
  class CountingObserver extends MutationObserver {
    override observe(target: Node, options?: MutationObserverInit): void {
      configurations++;
      super.observe(target, options);
    }
  }
  const deliveries = Array<number>(500).fill(0);
  let signalReads = 0;
  const subscribe = (index: number) => subscribeInheritedAttributes(root, CountingObserver, {
    get attributes() { signalReads++; return ['hidden', 'class']; },
    changed: (records) => { deliveries[index]! += records.length; },
  })!;
  const releases = deliveries.map((_, index) => subscribe(index));
  try {
    expect(signalReads, 'each subscriber contributes its signals once at admission').to.equal(500);
    expect(configurations, 'shared signals configure the root once').to.equal(1);
    root.hidden = true;
    // Releasing one subscriber still drains the pending batch to every remaining live owner.
    releases[0]!();
    expect(deliveries[0]).to.equal(0);
    expect(deliveries.slice(1).every((count) => count === 1)).to.equal(true);
    releases[0] = subscribe(0);
    for (let index = 1; index < releases.length; index++) {
      releases[index]!();
      releases[index] = subscribe(index);
    }
    expect(configurations, 'unchanged signal union survives every rebind').to.equal(1);
    root.className = 'updated';
    releases[0]!.flush();
    releases[0]!.flush();
    expect(deliveries[0]).to.equal(1);
    expect(deliveries.slice(1).every((count) => count === 2)).to.equal(true);
  } finally {
    for (const release of releases) release();
  }
});

it('updates observer options when the last owner of each signal changes', () => {
  const root = document.createElement('div');
  const configurations: MutationObserverInit[] = [];
  class RecordingObserver extends MutationObserver {
    override observe(target: Node, options?: MutationObserverInit): void {
      configurations.push({ ...options });
      super.observe(target, options);
    }
  }
  const a = subscribeInheritedAttributes(root, RecordingObserver, {
    attributes: ['hidden', 'hidden'], changed: () => {},
  })!;
  const b = subscribeInheritedAttributes(root, RecordingObserver, {
    attributes: ['hidden'], childList: true, changed: () => {},
  })!;
  const c = subscribeInheritedAttributes(root, RecordingObserver, {
    attributes: ['class'], characterData: true, changed: () => {},
  })!;
  try {
    b();
    c();
    expect(configurations.map((options) => ({
      attributes: options.attributeFilter,
      childList: options.childList,
      characterData: options.characterData,
    }))).to.deep.equal([
      { attributes: ['hidden'], childList: false, characterData: false },
      { attributes: ['hidden'], childList: true, characterData: false },
      { attributes: ['hidden', 'class'], childList: true, characterData: true },
      { attributes: ['hidden', 'class'], childList: false, characterData: true },
      { attributes: ['hidden'], childList: false, characterData: false },
    ]);
  } finally { a(); b(); c(); }
});

it('retains a replacement hub created while the old hub drains its final subscribers', () => {
  const root = document.createElement('div');
  let constructions = 0;
  class CountingObserver extends MutationObserver {
    constructor(callback: MutationCallback) {
      super(callback);
      constructions++;
    }
  }
  let first = 0;
  let second = 0;
  let replacement = 0;
  let joined = 0;
  let b: ReturnType<typeof subscribeInheritedAttributes>;
  let c: ReturnType<typeof subscribeInheritedAttributes>;
  let d: ReturnType<typeof subscribeInheritedAttributes>;
  const a = subscribeInheritedAttributes(root, CountingObserver, {
    attributes: ['hidden'], changed: () => { first++; },
  })!;
  b = subscribeInheritedAttributes(root, CountingObserver, {
    attributes: ['hidden'],
    changed: () => {
      second++;
      b?.();
      c = subscribeInheritedAttributes(root, CountingObserver, {
        attributes: ['hidden'], changed: () => { replacement++; },
      });
    },
  });
  try {
    root.hidden = true;
    a();
    expect(first).to.equal(0);
    expect(second).to.equal(1);
    expect(replacement).to.equal(0);
    d = subscribeInheritedAttributes(root, CountingObserver, {
      attributes: ['hidden'], changed: () => { joined++; },
    });
    expect(constructions, 'the later subscriber shares the replacement root observer').to.equal(2);
    root.hidden = false;
    c!.flush();
    expect(replacement).to.equal(1);
    expect(joined).to.equal(1);
  } finally { a(); b?.(); c?.(); d?.(); }
});

it('delivers to every subscriber when one throws, and still reconfigures on release', () => {
  const root = document.body.appendChild(document.createElement('div'));
  let observes = 0;
  class CountingObserver extends MutationObserver {
    override observe(target: Node, options?: MutationObserverInit): void {
      observes += 1;
      super.observe(target, options);
    }
  }
  const seen: string[] = [];
  const releaseThrowing = subscribeInheritedAttributes(root, CountingObserver, {
    attributes: ['lang'],
    changed: () => { throw new Error('subscriber failed'); },
  });
  const releaseOther = subscribeInheritedAttributes(root, CountingObserver, {
    attributes: ['lang', 'dir'],
    changed: (records) => seen.push(...records.map((record) => record.attributeName ?? '')),
  });
  try {
    root.setAttribute('lang', 'fr');
    expect(() => releaseOther!.flush()).to.throw('subscriber failed');
    expect(seen).to.deep.equal(['lang']);
    root.setAttribute('lang', 'de');
    const before = observes;
    expect(() => releaseOther!()).to.throw('subscriber failed');
    expect(observes - before, 'dropping dir reconfigured the observer').to.equal(1);
  } finally {
    releaseThrowing!();
    root.remove();
  }
});

describe('inherited attribute delivery', () => {
  it('hands a subscriber that wants every record the batch itself, and filters for the others', async () => {
    const root = document.createElement('div');
    document.body.append(root);
    const batches: { all: MutationRecord[][]; lang: MutationRecord[][] } = { all: [], lang: [] };
    let native: MutationRecord[] | undefined;
    class SpyObserver extends MutationObserver {
      constructor(callback: MutationCallback) {
        super((records, observer) => {
          native = records;
          callback(records, observer);
        });
      }
    }
    const releaseAll = subscribeInheritedAttributes(root, SpyObserver, {
      attributes: ['lang', 'dir'], childList: true, changed: (records) => { batches.all.push(records); },
    });
    const releaseLang = subscribeInheritedAttributes(root, SpyObserver, {
      attributes: ['lang'], changed: (records) => { batches.lang.push(records); },
    });
    try {
      root.setAttribute('lang', 'fr');
      root.setAttribute('dir', 'rtl');
      await new Promise((resolve) => setTimeout(resolve));
      expect(batches.all.length).to.equal(1);
      expect(batches.all[0] === native, 'the full batch was copied').to.equal(true);
      expect(batches.lang.map((records) => records.map((record) => record.attributeName))).to.deep.equal([['lang']]);
    } finally {
      releaseAll?.();
      releaseLang?.();
      root.remove();
    }
  });

  it('returns undefined when constructing the observer throws or is not constructible, leaving the root reusable', () => {
    const root = document.createElement('div');
    class ThrowingObserver {
      constructor() {
        throw new Error('observer construction failed');
      }
    }
    const nonConstructible = (() => {}) as unknown as typeof MutationObserver;
    expect(
      subscribeInheritedAttributes(root, ThrowingObserver as unknown as typeof MutationObserver, {
        attributes: ['lang'],
        changed: () => {},
      }),
    ).to.equal(undefined);
    expect(
      subscribeInheritedAttributes(root, nonConstructible, {
        attributes: ['lang'],
        changed: () => {},
      }),
    ).to.equal(undefined);

    let deliveries = 0;
    const release = subscribeInheritedAttributes(root, MutationObserver, {
      attributes: ['lang'],
      changed: () => { deliveries += 1; },
    });
    expect(release !== undefined).to.equal(true);
    try {
      root.setAttribute('lang', 'fr');
      release!.flush();
      expect(deliveries).to.equal(1);
    } finally {
      release?.();
    }
  });

  it('skips unrelated subscribers in O(1) and aggregates multi-subscriber errors during multi-signal batches', () => {
    const root = document.createElement('div');
    const originalEvery = Array.prototype.every;
    let everyCalls = 0;
    const unrelatedDeliveries: number[] = [];
    const releases: Array<ReturnType<typeof subscribeInheritedAttributes>> = [];
    for (let index = 0; index < 40; index += 1) {
      releases.push(
        subscribeInheritedAttributes(root, MutationObserver, {
          attributes: ['lang', 'dir'],
          changed: () => { unrelatedDeliveries.push(index); },
        }),
      );
    }
    let classBatches = 0;
    const releaseClass = subscribeInheritedAttributes(root, MutationObserver, {
      attributes: ['class'],
      changed: (records) => {
        if (records.length === 1 && records[0]!.attributeName === 'class') classBatches += 1;
      },
    })!;
    releases.push(releaseClass);

    Array.prototype.every = (function (
      this: unknown[],
      ...args: Parameters<typeof Array.prototype.every>
    ) {
      everyCalls += 1;
      return originalEvery.apply(this, args);
    }) as typeof Array.prototype.every;
    try {
      root.className = 'active';
      releaseClass.flush();
    } finally {
      Array.prototype.every = originalEvery;
      for (const release of releases) release?.();
    }
    expect(classBatches).to.equal(1);
    expect(unrelatedDeliveries).to.deep.equal([]);
    expect(everyCalls, 'signal-indexed delivery does not call records.every per subscriber').to.equal(0);

    // Multi-subscriber errors still aggregate cleanly across mixed signals.
    const root2 = document.createElement('div');
    const relA = subscribeInheritedAttributes(root2, MutationObserver, {
      attributes: ['lang'],
      changed: () => { throw new Error('err-a'); },
    })!;
    const relB = subscribeInheritedAttributes(root2, MutationObserver, {
      attributes: ['dir'],
      changed: () => { throw new Error('err-b'); },
    })!;
    try {
      root2.setAttribute('lang', 'fr');
      root2.setAttribute('dir', 'rtl');
      let caught: unknown;
      try {
        relA.flush();
      } catch (error) {
        caught = error;
      }
      expect(caught instanceof AggregateError).to.equal(true);
      expect((caught as AggregateError).errors.length).to.equal(2);
    } finally {
      relA();
      relB();
    }
  });
});

it('delivers mixed record batches and reports every failing subscriber', () => {
  let pending: MutationRecord[] = [];
  class ManualObserver {
    observe(): void {}
    disconnect(): void {}
    takeRecords(): MutationRecord[] {
      return pending.splice(0);
    }
  }
  const Observer = ManualObserver as unknown as typeof MutationObserver;
  const root = document.createElement('div');
  const record = (type: string, attributeName: string | null = null) => ({ type, attributeName }) as MutationRecord;
  const seen: number[] = [];
  const first = subscribeInheritedAttributes(root, Observer, { attributes: ['lang'], changed: () => { throw new Error('first'); } })!;
  const second = subscribeInheritedAttributes(root, Observer, { attributes: ['lang'], changed: () => { throw new Error('second'); } })!;
  const text = subscribeInheritedAttributes(root, Observer, { attributes: [], characterData: true, changed: (records) => { seen.push(records.length); } })!;
  const flush = (...records: MutationRecord[]): unknown => {
    pending = records;
    try {
      text.flush();
      return undefined;
    } catch (error) {
      return error;
    }
  };
  expect(flush(record('attributes', 'lang')) instanceof AggregateError).to.equal(true);
  expect(flush(record('attributes'), record('mystery'), record('characterData')) === undefined).to.equal(true);
  expect(flush(record('attributes', 'dir'), record('childList')) === undefined).to.equal(true);
  expect(seen).to.deep.equal([2]);
  first();
  second();
  text();
});
