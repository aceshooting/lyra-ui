import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-intersection-observer.js';
import type { LyraIntersectionObserver } from './intersection-observer.class.js';

class BoundaryObserver implements IntersectionObserver {
  static instances: BoundaryObserver[] = [];
  readonly root: Element | Document | null;
  readonly rootMargin: string;
  readonly scrollMargin = '0px';
  readonly thresholds: readonly number[];
  observed: Element[] = [];
  cleanupFails = false;
  constructor(readonly callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
    this.root = options?.root ?? null;
    this.rootMargin = options?.rootMargin ?? '0px';
    const threshold = options?.threshold ?? 0;
    this.thresholds = Array.isArray(threshold) ? threshold : [threshold];
    BoundaryObserver.instances.push(this);
  }
  observe(target: Element): void { this.observed.push(target); }
  unobserve(): void { if (this.cleanupFails) throw new TypeError('cleanup unavailable'); }
  disconnect(): void { this.observed = []; }
  takeRecords(): IntersectionObserverEntry[] { return []; }
}

function latestObserver(): BoundaryObserver {
  const latest = BoundaryObserver.instances.at(-1);
  if (!latest) throw new Error('Expected a connected observer');
  return latest;
}

function entry(target: Element): IntersectionObserverEntry {
  const bounds = target.getBoundingClientRect();
  return {
    target, time: 0, rootBounds: null, boundingClientRect: bounds,
    intersectionRect: bounds, isIntersecting: true, intersectionRatio: 1,
  };
}

describe('intersection observer capability boundaries', () => {
  let originalObserver: typeof IntersectionObserver;
  beforeEach(() => {
    originalObserver = window.IntersectionObserver;
    BoundaryObserver.instances = [];
    window.IntersectionObserver = BoundaryObserver;
  });
  afterEach(() => { window.IntersectionObserver = originalObserver; });

  it('continues native notifications after malformed entries and a target class-list failure', async () => {
    const wrapper = await fixture<LyraIntersectionObserver>(html`<lr-intersection-observer intersect-class="visible"><div>Target</div></lr-intersection-observer>`);
    await aTimeout(0);
    const target = wrapper.firstElementChild!;
    const malformed = Object.defineProperty({}, 'target', { get() { throw new TypeError('inaccessible callback target'); } });
    const lookalike = { target: {}, isIntersecting: true };
    const native = entry(target);
    const itemTargets: string[] = [];
    let batches = 0;
    wrapper.addEventListener('lr-intersect', event => itemTargets.push(event.detail.entry.target.localName));
    wrapper.addEventListener('lr-intersection', event => { batches += 1; expect(event.detail.entries.length).to.equal(1); });
    Object.defineProperty(target, 'classList', { configurable: true, get() { throw new TypeError('class-list unavailable'); } });
    try {
      const observer = latestObserver();
      observer.callback([malformed, lookalike, native] as IntersectionObserverEntry[], observer);
      expect(itemTargets).to.deep.equal(['div']);
      expect(batches).to.equal(1);
    } finally {
      Reflect.deleteProperty(target, 'classList');
    }
  });

  it('releases class ownership after exit and preserves a later author-applied class', async () => {
    const wrapper = await fixture<LyraIntersectionObserver>(html`
      <lr-intersection-observer intersect-class="inside visible" threshold="0.25 0.75"><div></div></lr-intersection-observer>
    `);
    await aTimeout(0);
    const observer = latestObserver();
    expect(observer.thresholds).to.deep.equal([0.25, 0.75]);
    const target = wrapper.firstElementChild!;
    const visible = entry(target);
    const outside = { ...visible, isIntersecting: false, intersectionRatio: 0 };
    observer.callback([outside, visible], observer);
    expect([...target.classList]).to.deep.equal(['inside', 'visible']);
    observer.callback([outside], observer);
    expect(target.className).to.equal('');
    target.classList.add('visible');
    wrapper.intersectClass = 'different';
    await wrapper.updateComplete;
    await aTimeout(0);
    expect(target.className).to.equal('visible');
    const changed = latestObserver();
    changed.callback([visible], changed);
    expect([...target.classList]).to.deep.equal(['visible', 'different']);
  });

  it('consumes a once target within a batch and preserves other entries', async () => {
    const wrapper = await fixture<LyraIntersectionObserver>(html`
      <lr-intersection-observer once intersect-class="visible"><div>First</div><div>Second</div></lr-intersection-observer>
    `);
    await aTimeout(0);
    const [first, second] = [...wrapper.children];
    const observer = latestObserver();
    const items: number[] = [], batches: number[][] = [];
    wrapper.addEventListener('lr-intersect', event => items.push(event.detail.entry.time));
    wrapper.addEventListener('lr-intersection', event => batches.push(event.detail.entries.map(item => item.time)));
    observer.callback([
      { ...entry(first!), time: 1, isIntersecting: false },
      { ...entry(first!), time: 2 },
      { ...entry(first!), time: 3, isIntersecting: false },
      { ...entry(second!), time: 4 },
    ], observer);
    observer.callback([{ ...entry(first!), time: 5, isIntersecting: false }], observer);
    expect(items).to.deep.equal([1, 2, 4]);
    expect(batches).to.deep.equal([[1, 2, 4]]);
    expect([first, second].map(target => target!.classList.contains('visible'))).to.deep.equal([true, true]);
  });

  it('retains earlier callback entries when iteration fails and keeps once targets consumed after failed cleanup', async () => {
    const wrapper = await fixture<LyraIntersectionObserver>(html`<lr-intersection-observer once><div>Target</div></lr-intersection-observer>`);
    await aTimeout(0);
    const target = wrapper.firstElementChild!;
    const native = entry(target);
    const entries = [native];
    Object.defineProperty(entries, Symbol.iterator, {
      configurable: true,
      value: function* () { yield native; throw new TypeError('callback iteration unavailable'); },
    });
    let items = 0;
    let batches = 0;
    wrapper.addEventListener('lr-intersect', () => { items += 1; });
    wrapper.addEventListener('lr-intersection', () => { batches += 1; });
    const observer = latestObserver();
    const initialObserverCount = BoundaryObserver.instances.length;
    observer.cleanupFails = true;
    observer.callback(entries, observer);
    expect(items).to.equal(1);
    expect(batches).to.equal(1);
    observer.callback([native], observer);
    expect(items).to.equal(1);
    wrapper.threshold = 0.5;
    await wrapper.updateComplete;
    await aTimeout(0);
    expect(BoundaryObserver.instances.length).to.equal(initialObserverCount);
    wrapper.once = false;
    await wrapper.updateComplete;
    await aTimeout(0);
    const resumed = latestObserver();
    expect(resumed.observed.length).to.equal(1);
    resumed.callback([native], resumed);
    expect(items).to.equal(2);
  });

  it('normalizes a revoked threshold array and invalid class value and rejects an element lookalike without reading its properties', async () => {
    const wrapper = await fixture<LyraIntersectionObserver>(html`<lr-intersection-observer><div>Target</div></lr-intersection-observer>`);
    await aTimeout(0);
    const revoked = Proxy.revocable([0.5], {});
    revoked.revoke();
    let propertyReads = 0;
    const lookalike = Object.defineProperty({}, 'nodeType', { get() { propertyReads += 1; return 1; } });
    wrapper.threshold = revoked.proxy;
    Reflect.set(wrapper, 'root', lookalike);
    Reflect.set(wrapper, 'intersectClass', { toString() { throw new TypeError('class coercion unavailable'); } });
    await wrapper.updateComplete;
    await aTimeout(0);
    expect(latestObserver().thresholds).to.deep.equal([0]);
    expect(latestObserver().root === null).to.equal(true);
    expect(latestObserver().observed.length).to.equal(1);
    expect(propertyReads).to.equal(0);
    const target = wrapper.firstElementChild!;
    let items = 0;
    wrapper.addEventListener('lr-intersect', () => { items += 1; });
    const observer = latestObserver();
    observer.callback([entry(target)], observer);
    expect(items).to.equal(1);
    expect(target.className).to.equal('');
  });

  it('stops observation when slot assignment is unavailable and recovers on the next option update', async () => {
    const wrapper = await fixture<LyraIntersectionObserver>(html`<lr-intersection-observer><div>Target</div></lr-intersection-observer>`);
    await aTimeout(0);
    const slot = wrapper.shadowRoot!.querySelector('slot')!;
    const previous = latestObserver();
    const initialObserverCount = BoundaryObserver.instances.length;
    Object.defineProperty(slot, 'assignedElements', { configurable: true, value() { throw new TypeError('assignment unavailable'); } });
    try {
      wrapper.threshold = 0.5;
      await wrapper.updateComplete;
      await aTimeout(0);
      expect(previous.observed.length).to.equal(0);
      expect(BoundaryObserver.instances.length).to.equal(initialObserverCount);
    } finally {
      Reflect.deleteProperty(slot, 'assignedElements');
    }
    wrapper.threshold = 0.75;
    await wrapper.updateComplete;
    await aTimeout(0);
    expect(latestObserver().observed.length).to.equal(1);
    expect(latestObserver().thresholds).to.deep.equal([0.75]);
  });

  it('resolves a root id inside the host shadow tree', async () => {
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML =
      '<div id="scroller"></div><lr-intersection-observer root="scroller"><div>Target</div></lr-intersection-observer>';
    const wrapper = shadow.querySelector('lr-intersection-observer') as LyraIntersectionObserver;
    await wrapper.updateComplete;
    await aTimeout(0);
    expect(latestObserver().root === shadow.getElementById('scroller')).to.equal(true);
  });

  it('keeps its observer for a structurally equal threshold array and rebuilds for a different one', async () => {
    const wrapper = await fixture<LyraIntersectionObserver>(html`<lr-intersection-observer .threshold=${[0, 0.5]}><div>Target</div></lr-intersection-observer>`);
    await aTimeout(0);
    const count = BoundaryObserver.instances.length;
    wrapper.threshold = [0, 0.5];
    await wrapper.updateComplete;
    await aTimeout(0);
    expect(BoundaryObserver.instances.length).to.equal(count);
    wrapper.threshold = [0, 1];
    await wrapper.updateComplete;
    await aTimeout(0);
    expect(BoundaryObserver.instances.length).to.equal(count + 1);
  });

  it('applies a new threshold also after the array of the former one was changed', async () => {
    const thresholds = [0.25];
    const wrapper = await fixture<LyraIntersectionObserver>(html`<lr-intersection-observer .threshold=${thresholds}><div>Target</div></lr-intersection-observer>`);
    await aTimeout(0);
    thresholds[0] = 0.75;
    wrapper.threshold = [0.75];
    await wrapper.updateComplete;
    await aTimeout(0);
    expect(latestObserver().thresholds).to.deep.equal([0.75]);
  });
});

describe('intersection observer option and lifecycle edges', () => {
  let originalObserver: typeof IntersectionObserver;
  beforeEach(() => {
    originalObserver = window.IntersectionObserver;
    BoundaryObserver.instances = [];
    window.IntersectionObserver = BoundaryObserver;
  });
  afterEach(() => { window.IntersectionObserver = originalObserver; });

  it('falls back to a zero threshold when every listed threshold is out of range', async () => {
    await fixture<LyraIntersectionObserver>(html`<lr-intersection-observer threshold="1.5 -1 nope"><div>Target</div></lr-intersection-observer>`);
    await aTimeout(0);
    expect(latestObserver().thresholds).to.deep.equal([0]);
  });

  it('treats a bare # root as the viewport and equivalent scalar/string/array thresholds as unchanged', async () => {
    const wrapper = await fixture<LyraIntersectionObserver>(html`<lr-intersection-observer root="#" threshold="0"><div>Target</div></lr-intersection-observer>`);
    await aTimeout(0);
    expect(latestObserver().root === null).to.equal(true);
    expect(latestObserver().observed.length).to.equal(1);
    const count = BoundaryObserver.instances.length;
    wrapper.threshold = 0;
    await wrapper.updateComplete;
    wrapper.threshold = [0];
    await wrapper.updateComplete;
    await aTimeout(0);
    expect(BoundaryObserver.instances.length).to.equal(count);
  });

  it('removes applied intersect-class tokens from a consumed once target when the class option changes', async () => {
    const wrapper = await fixture<LyraIntersectionObserver>(html`<lr-intersection-observer once intersect-class="seen"><div>Target</div></lr-intersection-observer>`);
    await aTimeout(0);
    const observer = latestObserver();
    const target = wrapper.firstElementChild!;
    observer.callback([entry(target)], observer);
    expect(target.classList.contains('seen')).to.equal(true);
    wrapper.intersectClass = 'other';
    await wrapper.updateComplete;
    await aTimeout(0);
    expect(target.classList.contains('seen')).to.equal(false);
  });

  it('ignores a callback delivered to an observer retired by disconnection', async () => {
    const wrapper = await fixture<LyraIntersectionObserver>(html`<lr-intersection-observer><div>Target</div></lr-intersection-observer>`);
    await aTimeout(0);
    const observer = latestObserver();
    const target = wrapper.firstElementChild!;
    let events = 0;
    wrapper.addEventListener('lr-intersect', () => (events += 1));
    wrapper.addEventListener('lr-intersection', () => (events += 1));
    wrapper.remove();
    observer.callback([entry(target)], observer);
    expect(events).to.equal(0);
  });

  it('stops a native batch once an item listener disconnects the wrapper', async () => {
    const wrapper = await fixture<LyraIntersectionObserver>(html`<lr-intersection-observer><div>One</div><div>Two</div></lr-intersection-observer>`);
    await aTimeout(0);
    const observer = latestObserver();
    const [first, second] = [...wrapper.children];
    const items: string[] = [];
    let batches = 0;
    wrapper.addEventListener('lr-intersect', (event) => {
      items.push(event.detail.entry.target.textContent ?? '');
      wrapper.remove();
    });
    wrapper.addEventListener('lr-intersection', () => (batches += 1));
    observer.callback([entry(first!), entry(second!)], observer);
    expect(items).to.deep.equal(['One']);
    expect(batches).to.equal(0);
  });

  it('disconnects an observer that could not observe any target', async () => {
    class RejectingObserver extends BoundaryObserver {
      disconnects = 0;
      override observe(): void { throw new TypeError('target rejected'); }
      override disconnect(): void { this.disconnects += 1; super.disconnect(); }
    }
    window.IntersectionObserver = RejectingObserver;
    await fixture<LyraIntersectionObserver>(html`<lr-intersection-observer><div>Target</div></lr-intersection-observer>`);
    await aTimeout(0);
    const observer = latestObserver() as RejectingObserver;
    expect(observer.observed.length).to.equal(0);
    expect(observer.disconnects).to.be.greaterThan(0);
  });
});

it('drops a garbage-collected target and still clears the class of a live one when the class changes', async () => {
  const Original = globalThis.WeakRef;
  const refs: Array<{ target: object | undefined }> = [];
  class CollectableRef {
    target: object | undefined;
    constructor(target: object) { this.target = target; refs.push(this); }
    deref(): object | undefined { return this.target; }
  }
  globalThis.WeakRef = CollectableRef as unknown as typeof WeakRef;
  try {
    const wrapper = await fixture<LyraIntersectionObserver>(html`<lr-intersection-observer intersect-class="seen" threshold=" ">
      <div>First</div><div>Second</div></lr-intersection-observer>`);
    const [first, second] = [...wrapper.children] as [HTMLElement, HTMLElement];
    await waitUntil(() => first.classList.contains('seen') && second.classList.contains('seen'));
    const collected = refs.find((ref) => ref.target === first)!;
    collected.target = undefined;
    wrapper.intersectClass = 'other';
    await wrapper.updateComplete;
    await waitUntil(() => second.classList.contains('other'));
    expect(second.classList.contains('seen')).to.equal(false);
  } finally {
    globalThis.WeakRef = Original;
  }
});

it('observes with safe defaults when root and threshold are unusable values', async () => {
  const original = window.IntersectionObserver;
  BoundaryObserver.instances = [];
  window.IntersectionObserver = BoundaryObserver;
  try {
    const wrapper = await fixture<LyraIntersectionObserver>(html`<lr-intersection-observer><div>Target</div></lr-intersection-observer>`);
    for (const [threshold, expected] of [[2, 0], [Number.NaN, 0], [0.5, 0.5]] as const) {
      Object.assign(wrapper, { root: threshold === 2 ? 'main' : {}, threshold });
      await wrapper.updateComplete;
      await aTimeout(0);
      expect(latestObserver().root === null).to.equal(true);
      expect(latestObserver().thresholds).to.deep.equal([expected]);
    }
  } finally {
    window.IntersectionObserver = original;
  }
});
