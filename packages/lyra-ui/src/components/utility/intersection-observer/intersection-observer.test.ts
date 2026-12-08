import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-intersection-observer.js';
import type { LyraIntersectionObserver } from './intersection-observer.class.js';

function intersectionEntry(target: Element, isIntersecting: boolean): IntersectionObserverEntry {
  const targetBounds = target.getBoundingClientRect();
  return {
    target,
    time: performance.now(),
    rootBounds: null,
    boundingClientRect: targetBounds,
    intersectionRect: isIntersecting ? targetBounds : new DOMRectReadOnly(),
    isIntersecting,
    intersectionRatio: isIntersecting ? 1 : 0,
  };
}

describe('<lr-intersection-observer>', () => {
  it('renders a non-layout observer wrapper', async () => {
    const el = await fixture<LyraIntersectionObserver>(html`<lr-intersection-observer><div>Observed</div></lr-intersection-observer>`);
    expect(getComputedStyle(el).display).to.equal('contents');
    expect(el.shadowRoot!.querySelector('[part="base"]')).to.exist;
  });

  it('supports root margins and thresholds', async () => {
    const el = await fixture<LyraIntersectionObserver>(html`<lr-intersection-observer root-margin="16px"><div>Observed</div></lr-intersection-observer>`);
    el.threshold = [0, 0.5, 1];
    await el.updateComplete;
    expect(el.rootMargin).to.equal('16px');
    expect(el.threshold).to.deep.equal([0, 0.5, 1]);
  });

  it('supports mapped string root/threshold, intersect-class, once, and event aliases', async () => {
    const OriginalIntersectionObserver = window.IntersectionObserver;
    let latest: {
      callback: IntersectionObserverCallback;
      options?: IntersectionObserverInit;
      observed: Element[];
      unobserved: Element[];
    } | undefined;
    class FakeIntersectionObserver {
      readonly root: Element | Document | null;
      readonly rootMargin: string;
      readonly thresholds: readonly number[];
      constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
        latest = { callback, options, observed: [], unobserved: [] };
        this.root = options?.root ?? null;
        this.rootMargin = options?.rootMargin ?? '0px';
        const threshold = options?.threshold ?? 0;
        this.thresholds = Array.isArray(threshold) ? threshold : [threshold];
      }
      observe(target: Element): void { latest!.observed.push(target); }
      unobserve(target: Element): void { latest!.unobserved.push(target); }
      disconnect(): void {}
      takeRecords(): IntersectionObserverEntry[] { return []; }
    }
    window.IntersectionObserver = FakeIntersectionObserver as unknown as typeof IntersectionObserver;

    try {
      const wrapper = await fixture<HTMLElement>(html`
        <div>
          <div id="viewport"></div>
          <lr-intersection-observer
            root="viewport"
            threshold="0 0.5 1"
            intersect-class="visible"
            once
          ><div id="target">Observed</div></lr-intersection-observer>
        </div>
      `);
      const el = wrapper.querySelector('lr-intersection-observer') as LyraIntersectionObserver;
      await el.updateComplete;
      await aTimeout(0);
      const target = el.querySelector('#target')!;
      expect((latest?.options?.root) === (wrapper.querySelector('#viewport'))).to.equal(true);
      expect(latest?.options?.threshold).to.deep.equal([0, 0.5, 1]);
      expect(latest?.observed.length).to.equal(1);
      expect(latest?.observed[0] === target).to.equal(true);

      const batchEvent = oneEvent(el, 'lr-intersection');
      const itemEvent = oneEvent(el, 'lr-intersect');
      const entry = intersectionEntry(target, true);
      latest!.callback([entry], {} as IntersectionObserver);
      const [batch, item] = await Promise.all([batchEvent, itemEvent]);
      expect(batch.detail.entries).to.deep.equal([entry]);
      expect(batch.detail.entries[0] === entry).to.equal(true);
      expect(Object.isFrozen(batch.detail)).to.equal(true);
      expect(Object.isFrozen(batch.detail.entries)).to.equal(true);
      expect(item.detail.entry).to.equal(entry);
      expect(target.classList.contains('visible')).to.be.true;
      expect(latest?.unobserved.length).to.equal(1);
      expect(latest?.unobserved[0] === target).to.equal(true);

      let staleEvents = 0;
      el.addEventListener('lr-intersection', () => { staleEvents++; });
      const reentrant = {
        get target() { el.remove(); return target; },
        isIntersecting: true,
      } as IntersectionObserverEntry;
      latest!.callback([reentrant], {} as IntersectionObserver);
      expect(staleEvents).to.equal(0);
    } finally {
      window.IntersectionObserver = OriginalIntersectionObserver;
    }
  });

  it('removes applied intersect-class tokens when the class changes or the observer is disabled', async () => {
    const OriginalIntersectionObserver = window.IntersectionObserver;
    let callback: IntersectionObserverCallback | undefined;
    class FakeIntersectionObserver {
      constructor(cb: IntersectionObserverCallback) { callback = cb; }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
      takeRecords(): IntersectionObserverEntry[] { return []; }
    }
    window.IntersectionObserver = FakeIntersectionObserver as unknown as typeof IntersectionObserver;
    try {
      const el = await fixture<LyraIntersectionObserver>(html`
        <lr-intersection-observer intersect-class="seen"><div>Observed</div></lr-intersection-observer>
      `);
      await aTimeout(0);
      const target = el.querySelector('div')!;
      callback!([intersectionEntry(target, true)], {} as IntersectionObserver);
      expect(target.classList.contains('seen')).to.equal(true);
      el.intersectClass = 'shown';
      await el.updateComplete;
      await aTimeout(0);
      expect(target.classList.contains('seen')).to.equal(false);
      callback!([intersectionEntry(target, true)], {} as IntersectionObserver);
      expect(target.classList.contains('shown')).to.equal(true);
      el.disabled = true;
      await el.updateComplete;
      await aTimeout(0);
      expect(target.classList.contains('shown')).to.equal(false);
    } finally {
      window.IntersectionObserver = OriginalIntersectionObserver;
    }
  });

  it('keeps once-consumed targets inert across observer rebuilds and reconnects', async () => {
    interface ObserverRecord {
      callback: IntersectionObserverCallback;
      observed: Element[];
    }
    const OriginalIntersectionObserver = window.IntersectionObserver;
    const records: ObserverRecord[] = [];
    class FakeIntersectionObserver implements IntersectionObserver {
      private readonly record: ObserverRecord;
      readonly root: Element | Document | null = null;
      readonly rootMargin = '0px';
      readonly scrollMargin = '0px';
      readonly thresholds: readonly number[] = [0];
      constructor(callback: IntersectionObserverCallback) {
        this.record = { callback, observed: [] };
        records.push(this.record);
      }
      observe(target: Element): void { this.record.observed.push(target); }
      unobserve(): void {}
      disconnect(): void {}
      takeRecords(): IntersectionObserverEntry[] { return []; }
    }
    window.IntersectionObserver = FakeIntersectionObserver as unknown as typeof IntersectionObserver;

    try {
      const el = await fixture<LyraIntersectionObserver>(html`
        <lr-intersection-observer once><div id="target">Observed</div></lr-intersection-observer>
      `);
      await aTimeout(0);
      const target = el.querySelector('#target')!;
      let intersections = 0;
      el.addEventListener('lr-intersect', () => { intersections += 1; });

      records.at(-1)!.callback(
        [intersectionEntry(target, true)],
        {} as IntersectionObserver,
      );
      expect(intersections).to.equal(1);

      const afterFirstIntersection = records.length;
      el.rootMargin = '1px';
      await el.updateComplete;
      await aTimeout(0);
      expect(records.length, 'an option rebuild must not re-arm a once-consumed target').to.equal(
        afterFirstIntersection,
      );

      const parent = el.parentElement!;
      el.remove();
      parent.append(el);
      await aTimeout(0);
      expect(records.length, 'a reconnect must not re-arm a once-consumed target').to.equal(
        afterFirstIntersection,
      );
      expect(intersections).to.equal(1);
    } finally {
      window.IntersectionObserver = OriginalIntersectionObserver;
    }
  });

  it('normalizes invalid rootMargin and threshold options instead of rejecting an update', async () => {
    const el = await fixture<LyraIntersectionObserver>(
      html`<lr-intersection-observer><div>Observed</div></lr-intersection-observer>`,
    );
    el.rootMargin = 'not a margin';
    el.threshold = [-1, 0.5, 2, Number.NaN];
    await el.updateComplete;
    await aTimeout(0);

    expect((el as unknown as { slotted: { observer?: IntersectionObserver } }).slotted.observer).to.exist;
    el.rootMargin = null as unknown as string;
    await el.updateComplete;
    await aTimeout(0);
    expect((el as unknown as { slotted: { observer: IntersectionObserver } }).slotted.observer.rootMargin).to.include('0px');
  });

  it('re-observes slotted content when the default slot changes, via the inline @slotchange binding on the shadow <slot>', async () => {
    const el = await fixture<LyraIntersectionObserver>(html`<lr-intersection-observer><div>Observed</div></lr-intersection-observer>`);
    await el.updateComplete;
    expect((el as unknown as { slotted: { observer?: IntersectionObserver } }).slotted.observer, 'initial slotted content should be observed').to.exist;

    const extra = document.createElement('span');
    extra.textContent = 'More';
    el.append(extra);
    // The <slot>'s own slotchange event (not composed) is what re-triggers
    // observeTargets -- a host-level slotchange listener never fires here.
    await aTimeout(0);

    expect((el as unknown as { slotted: { observer?: IntersectionObserver } }).slotted.observer, 'observer should survive a slot change').to.exist;
  });

  it('does not create a dangling observer when a property change re-observe is still queued at disconnect', async () => {
    const el = await fixture<LyraIntersectionObserver>(html`<lr-intersection-observer><div>Observed</div></lr-intersection-observer>`);
    const parent = el.parentElement!;

    // Property change queues a re-observe via scheduleAfterUpdate; removing
    // the element right away races that queued microtask against disconnect.
    el.threshold = 0.5;
    el.remove();
    await aTimeout(0);

    expect((el as unknown as { slotted: { observer?: IntersectionObserver } }).slotted.observer, 'no observer should have been created post-disconnect').to.be.undefined;

    parent.append(el);
  });

  it('resumes observation after a bare reconnect with no property change (e.g. a reparent)', async () => {
    const el = await fixture<LyraIntersectionObserver>(html`<lr-intersection-observer><div>Observed</div></lr-intersection-observer>`);
    const parent = el.parentElement!;
    await aTimeout(0);
    expect((el as unknown as { slotted: { observer?: IntersectionObserver } }).slotted.observer, 'observer should exist after the initial connect').to.exist;

    // A pure reparent -- no property change, and the slot's assigned-node set
    // is unchanged, so slotchange never fires either.
    el.remove();
    expect((el as unknown as { slotted: { observer?: IntersectionObserver } }).slotted.observer, 'observer should be torn down on disconnect').to.be.undefined;

    parent.append(el);
    await aTimeout(0);
    expect((el as unknown as { slotted: { observer?: IntersectionObserver } }).slotted.observer, 'observer should be re-armed on reconnect').to.exist;
  });

  it('uses the adopted owner constructor, accepts a foreign root, and rejects stale callbacks', async () => {
    interface ObserverRecord {
      callback: IntersectionObserverCallback;
      options?: IntersectionObserverInit;
      observed: Element[];
      unobserved: Element[];
      disconnects: number;
    }
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    const frameDocument = iframe.contentDocument!;
    const frameWindow = iframe.contentWindow!;
    const originalObserver = frameWindow.IntersectionObserver;
    const records: ObserverRecord[] = [];
    class OwnerIntersectionObserver implements IntersectionObserver {
      private readonly record: ObserverRecord;
      readonly root: Element | Document | null;
      readonly rootMargin: string;
      readonly scrollMargin = '0px';
      readonly thresholds: readonly number[];
      constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
        this.record = { callback, options, observed: [], unobserved: [], disconnects: 0 };
        records.push(this.record);
        this.root = options?.root ?? null;
        this.rootMargin = options?.rootMargin ?? '0px';
        const threshold = options?.threshold ?? 0;
        this.thresholds = Array.isArray(threshold) ? threshold : [threshold];
      }
      observe(target: Element): void { this.record.observed.push(target); }
      unobserve(target: Element): void { this.record.unobserved.push(target); }
      disconnect(): void { this.record.disconnects += 1; }
      takeRecords(): IntersectionObserverEntry[] { return []; }
    }
    frameWindow.IntersectionObserver = OwnerIntersectionObserver;
    const root = frameDocument.createElement('div');
    frameDocument.body.append(root);
    const el = await fixture<LyraIntersectionObserver>(
      html`<lr-intersection-observer><div></div></lr-intersection-observer>`,
    );
    await aTimeout(0);
    const target = el.querySelector('div')!;
    el.remove();
    el.root = root;
    el.intersectClass = 'visible';
    el.once = true;
    let events = 0;
    el.addEventListener('lr-intersection', () => { events += 1; });

    try {
      expect(root instanceof Element, 'the regression root must come from another realm').to.equal(false);
      frameDocument.body.append(frameDocument.adoptNode(el));
      await el.updateComplete;
      await aTimeout(0);
      expect(records.length, 'adoption constructs through the destination window').to.be.greaterThan(0);
      const adoptedCount = records.length;
      const adoptedObserver = records.at(-1)!;
      expect(adoptedObserver.options?.root === root, 'the foreign-realm Element root is retained').to.equal(true);
      expect(adoptedObserver.observed.length).to.equal(1);
      expect(adoptedObserver.observed[0] === target).to.equal(true);

      const staleEntry = intersectionEntry(target, true);
      el.remove();
      expect(adoptedObserver.disconnects, 'disconnect tears down the exact owner observer').to.equal(1);
      adoptedObserver.callback([staleEntry], {} as IntersectionObserver);
      expect(events, 'a retired callback cannot emit while detached').to.equal(0);
      expect(target.classList.contains('visible'), 'a retired callback cannot mutate its target').to.equal(false);
      expect(adoptedObserver.unobserved.length, 'a retired once callback cannot unobserve').to.equal(0);

      frameDocument.body.append(el);
      await aTimeout(0);
      expect(records.length, 'reconnect constructs a fresh destination observer').to.be.greaterThan(adoptedCount);
      const reconnectedObserver = records.at(-1)!;
      adoptedObserver.callback([staleEntry], {} as IntersectionObserver);
      expect(events, 'the first lifecycle remains stale after reconnect').to.equal(0);
      reconnectedObserver.callback([staleEntry], {} as IntersectionObserver);
      expect(events, 'the current lifecycle still forwards entries').to.equal(1);
      expect(target.classList.contains('visible')).to.equal(true);
      expect(reconnectedObserver.unobserved.length).to.equal(1);
      expect(reconnectedObserver.unobserved[0] === target).to.equal(true);

      el.remove();
      target.classList.remove('visible');
      const reentrantTarget = frameDocument.createElement('div');
      el.append(reentrantTarget);
      const recordsBeforeReentrantConnect = records.length;
      frameDocument.body.append(el);
      await aTimeout(0);
      expect(records.length).to.be.greaterThan(recordsBeforeReentrantConnect);
      const reentrantObserver = records.at(-1)!;
      expect(reentrantObserver.observed.length).to.equal(1);
      expect(reentrantObserver.observed[0] === reentrantTarget).to.equal(true);
      const eventsBeforeReentrantDisconnect = events;
      el.addEventListener('lr-intersect', () => el.remove(), { once: true });
      reentrantObserver.callback(
        [intersectionEntry(reentrantTarget, true)],
        {} as IntersectionObserver,
      );
      expect(
        events,
        'a per-entry listener disconnect prevents the retired callback from emitting its batch',
      ).to.equal(eventsBeforeReentrantDisconnect);
      expect(
        reentrantObserver.unobserved.length,
        'a per-entry listener disconnect prevents unobserve through the retired observer',
      ).to.equal(0);
    } finally {
      el.remove();
      root.remove();
      frameWindow.IntersectionObserver = originalObserver;
      if (el.ownerDocument !== document) document.adoptNode(el);
      iframe.remove();
    }
  });

  it('fails closed when the owner window has no IntersectionObserver capability', async () => {
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    const frameDocument = iframe.contentDocument!;
    const frameWindow = iframe.contentWindow!;
    const originalObserver = frameWindow.IntersectionObserver;
    const el = await fixture<LyraIntersectionObserver>(
      html`<lr-intersection-observer><div></div></lr-intersection-observer>`,
    );
    await aTimeout(0);
    el.remove();
    Object.defineProperty(frameWindow, 'IntersectionObserver', { configurable: true, value: undefined });
    try {
      frameDocument.body.append(frameDocument.adoptNode(el));
      await el.updateComplete;
      await aTimeout(0);
      expect((el as unknown as { slotted: { observer?: IntersectionObserver } }).slotted.observer === undefined).to.be.true;
    } finally {
      el.remove();
      Object.defineProperty(frameWindow, 'IntersectionObserver', {
        configurable: true,
        writable: true,
        value: originalObserver,
      });
      if (el.ownerDocument !== document) document.adoptNode(el);
      iframe.remove();
    }
  });

  it('is accessible', async () => {
    const el = await fixture<LyraIntersectionObserver>(html`<lr-intersection-observer><button>Observed</button></lr-intersection-observer>`);
    await expect(el).to.be.accessible();
  });
});

it('contains a hostile threshold option and falls back to a live observer', async () => {
  const OriginalIntersectionObserver = window.IntersectionObserver;
  let receivedThreshold: IntersectionObserverInit['threshold'];
  class TestIntersectionObserver {
    constructor(_callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
      receivedThreshold = options?.threshold;
    }
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
    takeRecords(): IntersectionObserverEntry[] { return []; }
  }
  window.IntersectionObserver = TestIntersectionObserver as unknown as typeof IntersectionObserver;
  const hostileThreshold = new Proxy([], {
    get() {
      throw new Error('threshold trap must not run');
    },
  });
  let el: LyraIntersectionObserver | undefined;
  try {
    el = await fixture<LyraIntersectionObserver>(html`
      <lr-intersection-observer><div>Observed</div></lr-intersection-observer>
    `);
    (el as unknown as { threshold: unknown }).threshold = hostileThreshold;
    let rejected = false;
    try {
      await el.updateComplete;
      await aTimeout(0);
    } catch {
      rejected = true;
    }
    expect(rejected).to.equal(false);
    expect(receivedThreshold).to.deep.equal([0]);
  } finally {
    el?.remove();
    window.IntersectionObserver = OriginalIntersectionObserver;
  }
});

it('contains failed IntersectionObserver construction and one failed target while admitting a later target', async () => {
  const OriginalIntersectionObserver = window.IntersectionObserver;
  const observed: Element[] = [];
  let failConstruction = false;
  class TestIntersectionObserver {
    constructor(_callback: IntersectionObserverCallback) {
      if (failConstruction) throw new Error('constructor failure');
    }
    observe(target: Element): void {
      if (target.id === 'bad') throw new Error('target failure');
      observed.push(target);
    }
    unobserve(): void {}
    disconnect(): void {}
    takeRecords(): IntersectionObserverEntry[] { return []; }
  }
  window.IntersectionObserver = TestIntersectionObserver as unknown as typeof IntersectionObserver;
  let el: LyraIntersectionObserver | undefined;
  try {
    el = document.createElement('lr-intersection-observer') as LyraIntersectionObserver;
    const bad = document.createElement('div');
    bad.id = 'bad';
    const good = document.createElement('div');
    good.id = 'good';
    el.append(bad, good);
    document.body.append(el);
    let rejected = false;
    try {
      await el.updateComplete;
      await aTimeout(0);
    } catch {
      rejected = true;
    }
    expect(rejected).to.equal(false);
    expect(observed.includes(good)).to.equal(true);

    failConstruction = true;
    el.rootMargin = '1px';
    rejected = false;
    try {
      await el.updateComplete;
      await aTimeout(0);
    } catch {
      rejected = true;
    }
    expect(rejected).to.equal(false);
    expect((el as unknown as { slotted: { observer?: IntersectionObserver } }).slotted.observer).to.equal(undefined);
  } finally {
    el?.remove();
    window.IntersectionObserver = OriginalIntersectionObserver;
  }
});

it('contains a throwing owner capability lookup and resumes after it is restored', async () => {
  const originalCapability = Object.getOwnPropertyDescriptor(window, 'IntersectionObserver');
  const observed: Element[] = [];
  class TestIntersectionObserver {
    constructor(_callback: IntersectionObserverCallback, _options?: IntersectionObserverInit) {}
    observe(target: Element): void { observed.push(target); }
    unobserve(): void {}
    disconnect(): void {}
    takeRecords(): IntersectionObserverEntry[] { return []; }
  }
  Object.defineProperty(window, 'IntersectionObserver', {
    configurable: true,
    writable: true,
    value: TestIntersectionObserver,
  });
  let el: LyraIntersectionObserver | undefined;
  try {
    el = await fixture<LyraIntersectionObserver>(html`
      <lr-intersection-observer><div>Observed</div></lr-intersection-observer>
    `);
    await aTimeout(0);
    const target = el.querySelector('div')!;
    expect(observed.includes(target)).to.equal(true);

    Object.defineProperty(window, 'IntersectionObserver', {
      configurable: true,
      get() {
        throw new Error('capability lookup must stay contained');
      },
    });
    let threw = false;
    try {
      (el as unknown as { slotted: { rebuild(): void } }).slotted.rebuild();
    } catch {
      threw = true;
    }
    expect(threw).to.equal(false);
    expect((el as unknown as { slotted: { observer?: IntersectionObserver } }).slotted.observer).to.equal(undefined);

    Object.defineProperty(window, 'IntersectionObserver', {
      configurable: true,
      writable: true,
      value: TestIntersectionObserver,
    });
    (el as unknown as { slotted: { rebuild(): void } }).slotted.rebuild();
    expect(observed.filter((entry) => entry === target).length).to.be.greaterThan(1);
  } finally {
    el?.remove();
    if (originalCapability) Object.defineProperty(window, 'IntersectionObserver', originalCapability);
    else Reflect.deleteProperty(window, 'IntersectionObserver');
  }
});

it('contains a throwing disconnect hook across rebuild and reconnect', async () => {
  const originalCapability = Object.getOwnPropertyDescriptor(window, 'IntersectionObserver');
  const observed: Element[] = [];
  let throwDisconnect = false;
  class TestIntersectionObserver {
    constructor(_callback: IntersectionObserverCallback, _options?: IntersectionObserverInit) {
      return new Proxy(
        {
          observe(target: Element): void { observed.push(target); },
          unobserve(): void {},
          disconnect(): void {},
          takeRecords(): IntersectionObserverEntry[] { return []; },
        },
        {
          get(target, key, receiver) {
            if (throwDisconnect && key === 'disconnect') {
              throw new Error('disconnect hook must stay contained');
            }
            return Reflect.get(target, key, receiver);
          },
        },
      ) as unknown as TestIntersectionObserver;
    }
  }
  Object.defineProperty(window, 'IntersectionObserver', {
    configurable: true,
    writable: true,
    value: TestIntersectionObserver,
  });
  let el: LyraIntersectionObserver | undefined;
  try {
    el = await fixture<LyraIntersectionObserver>(html`
      <lr-intersection-observer><div>Observed</div></lr-intersection-observer>
    `);
    await aTimeout(0);
    const target = el.querySelector('div')!;
    const initialObservations = observed.filter((entry) => entry === target).length;
    expect(initialObservations).to.be.greaterThan(0);

    throwDisconnect = true;
    let threw = false;
    try {
      (el as unknown as { slotted: { rebuild(): void } }).slotted.rebuild();
    } catch {
      threw = true;
    }
    expect(threw).to.equal(false);
    const rebuiltObservations = observed.filter((entry) => entry === target).length;
    expect(rebuiltObservations).to.be.greaterThan(initialObservations);

    throwDisconnect = false;
    const parent = el.parentElement!;
    el.remove();
    parent.append(el);
    await aTimeout(0);
    expect(observed.filter((entry) => entry === target).length).to.be.greaterThan(rebuiltObservations);
  } finally {
    throwDisconnect = false;
    el?.remove();
    if (originalCapability) Object.defineProperty(window, 'IntersectionObserver', originalCapability);
    else Reflect.deleteProperty(window, 'IntersectionObserver');
  }
});

it('waits for the named root to arrive before observing its children', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div><lr-intersection-observer root="late-viewport">
    <span>Observed</span></lr-intersection-observer></div>`);
  const el = wrapper.querySelector<LyraIntersectionObserver>('lr-intersection-observer')!;
  const delivered: (Element | null)[] = [];
  el.addEventListener('lr-intersect', ({ detail }) => delivered.push(detail.entry.rootBounds ? el.parentElement : null));
  const viewport = document.createElement('div');
  wrapper.append(viewport);
  viewport.append(el);
  await el.updateComplete;
  await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  expect(delivered.length).to.equal(0);
  const intersect = oneEvent(el, 'lr-intersect');
  viewport.id = 'late-viewport';
  await intersect;
  expect(delivered.length).to.equal(1);
});

it('finds a late document root from a shadow tree and rejects an unreadable threshold length', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
  const tree = wrapper.attachShadow({ mode: 'open' });
  const el = document.createElement('lr-intersection-observer');
  el.root = 'late-document-root';
  el.threshold = new Proxy([0.5], {
    getOwnPropertyDescriptor() { throw new Error('Unavailable'); },
  });
  el.append(document.createElement('span'));
  tree.append(el);
  await el.updateComplete;
  const intersect = oneEvent(el, 'lr-intersect');
  wrapper.id = 'late-document-root';
  expect((await intersect).detail.entry.target === el.firstElementChild).to.equal(true);
});

it('continues removing intersection classes when one target refuses cleanup', async () => {
  const el = await fixture<LyraIntersectionObserver>(html`<lr-intersection-observer intersect-class="seen">
    <div>A</div><div>B</div></lr-intersection-observer>`);
  const [first, second] = Array.from(el.children);
  await waitUntil(() => second!.classList.contains('seen'));
  const list = first!.classList;
  Object.defineProperty(list, 'remove', { configurable: true, value: () => { throw new Error('Unavailable'); } });
  try {
    el.disabled = true;
    await waitUntil(() => !second!.classList.contains('seen'));
    expect(first!.classList.contains('seen')).to.equal(true);
  } finally {
    Reflect.deleteProperty(list, 'remove');
  }
});
