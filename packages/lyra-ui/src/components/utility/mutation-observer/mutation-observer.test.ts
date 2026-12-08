import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-mutation-observer.js';
import type { LyraMutationObserver } from './mutation-observer.class.js';

// These fixtures deliberately verify that retired attributes remain inert.
expectStaleAttribute('lr-mutation-observer', 'attributes');
expectStaleAttribute('lr-mutation-observer', 'character-data');
expectStaleAttribute('lr-mutation-observer', 'subtree');
describe('<lr-mutation-observer> retired option aliases', () => {
  it('ignores attributes and observeAttributes while preserving narrow canonical filters', async () => {
    const legacy = await fixture<LyraMutationObserver>(
      html`<lr-mutation-observer attributes><div data-state="before"></div></lr-mutation-observer>`,
    );
    Reflect.set(legacy, 'observeAttributes', true);
    await legacy.updateComplete;
    await aTimeout(0);
    let legacyFired = false;
    legacy.addEventListener('lr-mutation', () => { legacyFired = true; });
    legacy.querySelector('div')!.setAttribute('data-state', 'after');
    // wait-reason: negative assertion, the retired spelling must not emit lr-mutation
    await aTimeout(20);
    expect(legacyFired, 'the retired spelling alone must not enable observation').to.equal(false);

    const filtered = await fixture<LyraMutationObserver>(html`
      <lr-mutation-observer attr="data-state" attr-old-value><div data-state="before" data-other="x"></div></lr-mutation-observer>
    `);
    await filtered.updateComplete;
    await aTimeout(0);
    const target = filtered.querySelector('div')!;
    let mutationCount = 0;
    filtered.addEventListener('lr-mutation', () => { mutationCount += 1; });
    target.setAttribute('data-other', 'y');
    // wait-reason: negative assertion, an ignored mutation must not emit lr-mutation
    await aTimeout(20);
    expect(mutationCount, 'the canonical filter excludes data-other').to.equal(0);
    const eventPromise = oneEvent(filtered, 'lr-mutation');
    target.setAttribute('data-state', 'after');
    const event = await eventPromise as CustomEvent<{ records: readonly MutationRecord[]; mutationList: readonly MutationRecord[] }>;
    expect(event.detail.records).to.have.length(1);
    expect(event.detail.records[0]!.attributeName).to.equal('data-state');
    expect(event.detail.records[0]!.oldValue).to.equal('before');
    expect(event.detail.records).to.equal(event.detail.mutationList);
    expect(mutationCount).to.equal(1);
  });
});

describe('<lr-mutation-observer>', () => {
  it('reflects the mapped observer attributes after property assignment', async () => {
    const el = await fixture<LyraMutationObserver>(html`<lr-mutation-observer></lr-mutation-observer>`);
    el.childList = true;
    el.attr = 'data-state';
    el.attrOldValue = true;
    el.charData = true;
    el.charDataOldValue = true;
    await el.updateComplete;
    expect(el.getAttribute('child-list')).to.equal('');
    expect(el.getAttribute('attr')).to.equal('data-state');
    expect(el.getAttribute('attr-old-value')).to.equal('');
    expect(el.getAttribute('char-data')).to.equal('');
    expect(el.getAttribute('char-data-old-value')).to.equal('');
  });
  it('forwards mutations from slotted content', async () => {
    const el = await fixture<LyraMutationObserver>(html`<lr-mutation-observer child-list><div></div></lr-mutation-observer>`);
    await el.updateComplete;
    const target = el.querySelector('div')!;
    const event = oneEvent(el, 'lr-mutation');
    target.append(document.createElement('span'));
    const result = await event as CustomEvent<{
      readonly records: readonly MutationRecord[];
      readonly mutationList: readonly MutationRecord[];
    }>;
    expect(result.detail.records.length).to.be.greaterThan(0);
    expect(result.detail.mutationList).to.equal(result.detail.records);
    expect(Object.isFrozen(result.detail)).to.equal(true);
    expect(Object.isFrozen(result.detail.records)).to.equal(true);
  });

  it('coalesces synchronous mutations across multiple slotted targets into one shared-observer event', async () => {
    const el = await fixture<LyraMutationObserver>(
      html`<lr-mutation-observer child-list><div id="a"></div><div id="b"></div></lr-mutation-observer>`,
    );
    await el.updateComplete;
    const a = el.querySelector('#a')!;
    const b = el.querySelector('#b')!;

    let eventCount = 0;
    let lastRecordCount = 0;
    el.addEventListener('lr-mutation', ((e: CustomEvent<{ readonly records: readonly MutationRecord[] }>) => {
      eventCount++;
      lastRecordCount = e.detail.records.length;
    }) as EventListener);

    const event = oneEvent(el, 'lr-mutation');
    // Two different observed targets mutated synchronously in the same script -- a single shared
    // MutationObserver instance batches both into one microtask callback (one event, two records);
    // one MutationObserver per target would instead fire one event per target.
    a.textContent = 'x';
    b.textContent = 'y';
    await event;
    await new Promise((r) => setTimeout(r, 0));

    expect(eventCount).to.equal(1);
    expect(lastRecordCount).to.equal(2);
  });

  it('drives observation solely through the internal <slot>, not a host-level slotchange listener', async () => {
    const el = await fixture<LyraMutationObserver>(html`<lr-mutation-observer child-list><div></div></lr-mutation-observer>`);
    await el.updateComplete;

    let hostSlotchangeFired = false;
    el.addEventListener('slotchange', () => {
      hostSlotchangeFired = true;
    });

    const target = el.querySelector('div')!;
    const event = oneEvent(el, 'lr-mutation');
    target.append(document.createElement('span'));
    await event;

    // slotchange bubbles only within the shadow tree (composed: false), so a listener added
    // directly on the host element never observes it -- mutation forwarding must therefore be
    // driven entirely by the internal <slot>'s own @slotchange template binding, confirming
    // there is no host-level slotchange wiring left to maintain.
    expect(hostSlotchangeFired).to.equal(false);
  });

  it('still reports mutations after a bare reconnect with no property change (e.g. a reparent)', async () => {
    const el = await fixture<LyraMutationObserver>(html`<lr-mutation-observer child-list><div></div></lr-mutation-observer>`);
    await el.updateComplete;
    const parent = el.parentElement!;

    // A pure reparent -- no property change, and the slot's assigned-node set
    // is unchanged, so neither updated() nor slotchange re-arms observation;
    // only connectedCallback's own re-arm covers this path.
    el.remove();
    parent.append(el);
    await aTimeout(0);

    const target = el.querySelector('div')!;
    const event = oneEvent(el, 'lr-mutation');
    target.append(document.createElement('span'));
    const result = (await event) as CustomEvent<{ records: MutationRecord[] }>;
    expect(result.detail.records.length).to.be.greaterThan(0);
  });

  it('uses the adopted owner constructor and rejects stale callbacks across disconnect/reconnect', async () => {
    interface ObserverRecord {
      callback: MutationCallback;
      observed: Node[];
      disconnects: number;
    }
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    const frameDocument = iframe.contentDocument!;
    const frameWindow = iframe.contentWindow!;
    const originalObserver = frameWindow.MutationObserver;
    const records: ObserverRecord[] = [];
    class OwnerMutationObserver implements MutationObserver {
      private readonly record: ObserverRecord;
      constructor(callback: MutationCallback) {
        this.record = { callback, observed: [], disconnects: 0 };
        records.push(this.record);
      }
      observe(target: Node): void { this.record.observed.push(target); }
      disconnect(): void { this.record.disconnects += 1; }
      takeRecords(): MutationRecord[] { return []; }
    }
    frameWindow.MutationObserver = OwnerMutationObserver;
    const el = await fixture<LyraMutationObserver>(
      html`<lr-mutation-observer child-list><div></div></lr-mutation-observer>`,
    );
    await aTimeout(0);
    const target = el.querySelector('div')!;
    el.remove();
    let events = 0;
    el.addEventListener('lr-mutation', () => { events += 1; });

    try {
      frameDocument.body.append(frameDocument.adoptNode(el));
      await el.updateComplete;
      await aTimeout(0);
      expect(records.length, 'adoption constructs through the destination window').to.be.greaterThan(0);
      const adoptedCount = records.length;
      const adoptedObserver = records.at(-1)!;
      expect(adoptedObserver.observed.length).to.equal(1);
      expect(adoptedObserver.observed[0] === target).to.equal(true);

      el.remove();
      expect(adoptedObserver.disconnects, 'disconnect tears down the exact owner observer').to.equal(1);
      adoptedObserver.callback([], {} as MutationObserver);
      expect(events, 'a retired callback cannot emit while detached').to.equal(0);

      frameDocument.body.append(el);
      await aTimeout(0);
      expect(records.length, 'reconnect constructs a fresh destination observer').to.be.greaterThan(adoptedCount);
      const reconnectedObserver = records.at(-1)!;
      adoptedObserver.callback([], {} as MutationObserver);
      expect(events, 'the first lifecycle remains stale after reconnect').to.equal(0);
      reconnectedObserver.callback([], {} as MutationObserver);
      expect(events, 'the current lifecycle still forwards records').to.equal(1);
    } finally {
      el.remove();
      frameWindow.MutationObserver = originalObserver;
      if (el.ownerDocument !== document) document.adoptNode(el);
      iframe.remove();
    }
  });

  it('fails closed when the owner window has no MutationObserver capability', async () => {
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    const frameDocument = iframe.contentDocument!;
    const frameWindow = iframe.contentWindow!;
    const originalObserver = frameWindow.MutationObserver;
    const el = await fixture<LyraMutationObserver>(
      html`<lr-mutation-observer child-list><div></div></lr-mutation-observer>`,
    );
    await aTimeout(0);
    el.remove();
    Object.defineProperty(frameWindow, 'MutationObserver', { configurable: true, value: undefined });
    try {
      frameDocument.body.append(frameDocument.adoptNode(el));
      await el.updateComplete;
      await aTimeout(0);
      expect((el as unknown as { slotted: { observer?: MutationObserver } }).slotted.observer === undefined).to.be.true;
    } finally {
      el.remove();
      Object.defineProperty(frameWindow, 'MutationObserver', {
        configurable: true,
        writable: true,
        value: originalObserver,
      });
      if (el.ownerDocument !== document) document.adoptNode(el);
      iframe.remove();
    }
  });

  it('supports disabled observation', async () => {
    const el = await fixture<LyraMutationObserver>(html`<lr-mutation-observer disabled><div></div></lr-mutation-observer>`);
    expect(el.disabled).to.equal(true);
  });

  it('delivers records queued before a reconfiguration instead of dropping them', async () => {
    const el = await fixture<LyraMutationObserver>(
      html`<lr-mutation-observer child-list><div></div></lr-mutation-observer>`,
    );
    await el.updateComplete;
    await aTimeout(0);
    const counts: number[] = [];
    el.addEventListener('lr-mutation', (e) => counts.push((e as CustomEvent<{ records: readonly MutationRecord[] }>).detail.records.length));
    el.querySelector('div')!.append(document.createElement('span'));
    el.childList = false;
    el.charData = true;
    await el.updateComplete;
    await waitUntil(() => counts.length > 0, 'lr-mutation after the property swap');
    expect(counts).to.deep.equal([1]);
  });

  describe('mapped observer defaults and compatibility aliases', () => {
    it('defaults child-list to false while retaining Lyra\'s subtree default', async () => {
      const el = await fixture<LyraMutationObserver>(
        html`<lr-mutation-observer><div></div></lr-mutation-observer>`,
      );
      expect(el.childList).to.equal(false);
      expect(el.withoutSubtree).to.equal(false);
      expect(Reflect.has(el, 'subtree')).to.equal(false);
    });

    it('without-subtree excludes a nested-descendant mutation that the default includes (unset regression)', async () => {
      const scoped = await fixture<LyraMutationObserver>(
        html`<lr-mutation-observer child-list without-subtree><div><span></span></div></lr-mutation-observer>`,
      );
      expect(scoped.withoutSubtree).to.equal(true);
      await scoped.updateComplete;
      const nestedGrandchild = scoped.querySelector('span')!;

      let fired = false;
      scoped.addEventListener('lr-mutation', () => {
        fired = true;
      });
      nestedGrandchild.append(document.createElement('em'));
      // wait-reason: negative assertion, a nested mutation must not emit lr-mutation without subtree
      await aTimeout(20);
      expect(fired, 'a mutation nested below the direct slotted child must NOT be reported without-subtree').to.equal(false);

      // Contrast: the identical nested mutation, observed with the true default, IS reported --
      // proving the assertion above exercises subtree's real MutationObserverInit wiring rather
      // than some other suppression.
      const defaulted = await fixture<LyraMutationObserver>(
        html`<lr-mutation-observer child-list><div><span></span></div></lr-mutation-observer>`,
      );
      await defaulted.updateComplete;
      const defaultedGrandchild = defaulted.querySelector('span')!;
      const event = oneEvent(defaulted, 'lr-mutation');
      defaultedGrandchild.append(document.createElement('em'));
      const result = (await event) as CustomEvent<{ records: MutationRecord[] }>;
      expect(result.detail.records.length).to.be.greaterThan(0);
    });

    it('ignores subtree="false" while without-subtree remains the canonical opt-out', async () => {
      const legacy = await fixture<LyraMutationObserver>(
        html`<lr-mutation-observer child-list subtree="false"><div><span></span></div></lr-mutation-observer>`,
      );
      await legacy.updateComplete;
      await aTimeout(0);
      let descendantMutationObserved = false;
      legacy.addEventListener('lr-mutation', () => { descendantMutationObserved = true; });
      legacy.querySelector('span')!.append(document.createElement('em'));
      await waitUntil(() => descendantMutationObserved, 'descendant mutation observed');
      expect(descendantMutationObserved, 'the retired subtree spelling leaves the true default in effect').to.equal(true);

      const canonical = await fixture<LyraMutationObserver>(
        html`<lr-mutation-observer child-list without-subtree><div><span></span></div></lr-mutation-observer>`,
      );
      await canonical.updateComplete;
      await aTimeout(0);
      let fired = false;
      canonical.addEventListener('lr-mutation', () => { fired = true; });
      canonical.querySelector('span')!.append(document.createElement('em'));
      // wait-reason: negative assertion, without-subtree must not report a nested mutation
      await aTimeout(20);
      expect(fired).to.equal(false);
    });

    it('ignores character-data while char-data remains the canonical text observer option', async () => {
      const legacy = await fixture<LyraMutationObserver>(html`
        <lr-mutation-observer character-data><div>before</div></lr-mutation-observer>
      `);
      Reflect.set(legacy, 'characterData', true);
      await legacy.updateComplete;
      await aTimeout(0);
      let legacyFired = false;
      legacy.addEventListener('lr-mutation', () => { legacyFired = true; });
      legacy.querySelector('div')!.firstChild!.textContent = 'after';
      // wait-reason: negative assertion, the retired spelling must not emit lr-mutation
      await aTimeout(20);
      expect(legacyFired, 'the retired spelling must not enable character-data observation').to.equal(false);

      const canonical = await fixture<LyraMutationObserver>(html`
        <lr-mutation-observer char-data><div>before</div></lr-mutation-observer>
      `);
      await canonical.updateComplete;
      await aTimeout(0);
      const event = oneEvent(canonical, 'lr-mutation');
      canonical.querySelector('div')!.firstChild!.textContent = 'after';
      const result = await event as CustomEvent<{ records: readonly MutationRecord[] }>;
      expect(result.detail.records[0]?.type).to.equal('characterData');
    });

    it('enables child-list from its plain HTML boolean attribute', async () => {
      const el = await fixture<LyraMutationObserver>(html`<lr-mutation-observer child-list><div></div></lr-mutation-observer>`);
      expect(el.childList).to.equal(true);
    });

    it('an observer with child-list="false" ignores child mutations but still reports attribute mutations', async () => {
      const el = await fixture<LyraMutationObserver>(
        html`<lr-mutation-observer attr="*"><div></div></lr-mutation-observer>`,
      );
      await el.updateComplete;
      const target = el.querySelector('div')!;

      let fired = false;
      el.addEventListener('lr-mutation', () => {
        fired = true;
      });

      target.append(document.createElement('span'));
      // wait-reason: negative assertion, a child-list mutation must not emit lr-mutation
      await aTimeout(20);
      expect(fired, 'child-list mutation must NOT be reported').to.equal(false);

      const event = oneEvent(el, 'lr-mutation');
      target.setAttribute('data-x', '1');
      const result = (await event) as CustomEvent<{ records: MutationRecord[] }>;
      expect(result.detail.records.length).to.be.greaterThan(0);
    });

  });

  it('supports attr/attr-old-value and char-data/char-data-old-value mapped aliases', async () => {
    const el = await fixture<LyraMutationObserver>(html`
      <lr-mutation-observer attr="data-state" attr-old-value char-data char-data-old-value>
        <div data-state="before">Before</div>
      </lr-mutation-observer>
    `);
    await el.updateComplete;
    await aTimeout(0);
    const target = el.querySelector('div')!;

    const attributeEvent = oneEvent(el, 'lr-mutation');
    target.setAttribute('data-state', 'after');
    const attributeResult = (await attributeEvent) as CustomEvent<{ mutationList: MutationRecord[] }>;
    expect(attributeResult.detail.mutationList[0]?.oldValue).to.equal('before');

    const textEvent = oneEvent(el, 'lr-mutation');
    target.firstChild!.textContent = 'After';
    const textResult = (await textEvent) as CustomEvent<{ mutationList: MutationRecord[] }>;
    expect(textResult.detail.mutationList[0]?.oldValue).to.equal('Before');
  });

  it('treats a non-empty attributeFilter as enabling attribute observation', async () => {
    const el = await fixture<LyraMutationObserver>(
      html`<lr-mutation-observer><div></div></lr-mutation-observer>`,
    );
    el.attributeFilter = ['data-state'];
    await el.updateComplete;
    await aTimeout(0);

    const target = el.querySelector('div')!;
    const event = oneEvent(el, 'lr-mutation');
    target.setAttribute('data-state', 'ready');
    const result = (await event) as CustomEvent<{ records: MutationRecord[] }>;
    expect(result.detail.records.length).to.equal(1);
  });

  it('is accessible', async () => {
    const el = await fixture<LyraMutationObserver>(html`<lr-mutation-observer><button>Observed</button></lr-mutation-observer>`);
    await expect(el).to.be.accessible();
  });
});

it('contains a hostile attributeFilter option and keeps a valid observation alive', async () => {
  const OriginalMutationObserver = window.MutationObserver;
  let observed = 0;
  class TestMutationObserver {
    constructor(_callback: MutationCallback) {}
    observe(): void { observed += 1; }
    disconnect(): void {}
    takeRecords(): MutationRecord[] { return []; }
  }
  window.MutationObserver = TestMutationObserver as unknown as typeof MutationObserver;
  const hostileFilter = new Proxy([], {
    get() {
      throw new Error('filter trap must not run');
    },
  });
  let el: LyraMutationObserver | undefined;
  try {
    el = await fixture<LyraMutationObserver>(html`
      <lr-mutation-observer child-list><div>Observed</div></lr-mutation-observer>
    `);
    (el as unknown as { attributeFilter: unknown }).attributeFilter = hostileFilter;
    let rejected = false;
    try {
      await el.updateComplete;
      await aTimeout(0);
    } catch {
      rejected = true;
    }
    expect(rejected).to.equal(false);
    expect(observed).to.be.greaterThan(0);
  } finally {
    el?.remove();
    window.MutationObserver = OriginalMutationObserver;
  }
});

it('contains failed MutationObserver construction and one failed target while admitting a later target', async () => {
  const OriginalMutationObserver = window.MutationObserver;
  const observed: Element[] = [];
  let failConstruction = false;
  class TestMutationObserver {
    constructor(_callback: MutationCallback) {
      if (failConstruction) throw new Error('constructor failure');
    }
    observe(target: Node): void {
      if ((target as HTMLElement).id === 'bad') throw new Error('target failure');
      observed.push(target as Element);
    }
    disconnect(): void {}
    takeRecords(): MutationRecord[] { return []; }
  }
  window.MutationObserver = TestMutationObserver as unknown as typeof MutationObserver;
  let el: LyraMutationObserver | undefined;
  try {
    el = document.createElement('lr-mutation-observer') as LyraMutationObserver;
    el.childList = true;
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
    el.attr = 'data-state';
    rejected = false;
    try {
      await el.updateComplete;
      await aTimeout(0);
    } catch {
      rejected = true;
    }
    expect(rejected).to.equal(false);
    expect((el as unknown as { slotted: { observer?: MutationObserver } }).slotted.observer).to.equal(undefined);
  } finally {
    el?.remove();
    window.MutationObserver = OriginalMutationObserver;
  }
});

it('contains a throwing owner capability lookup and resumes after it is restored', async () => {
  const originalCapability = Object.getOwnPropertyDescriptor(window, 'MutationObserver');
  const observed: Node[] = [];
  class TestMutationObserver {
    constructor(_callback: MutationCallback) {}
    observe(target: Node): void { observed.push(target); }
    disconnect(): void {}
    takeRecords(): MutationRecord[] { return []; }
  }
  Object.defineProperty(window, 'MutationObserver', {
    configurable: true,
    writable: true,
    value: TestMutationObserver,
  });
  let el: LyraMutationObserver | undefined;
  try {
    el = await fixture<LyraMutationObserver>(html`
      <lr-mutation-observer child-list><div>Observed</div></lr-mutation-observer>
    `);
    await aTimeout(0);
    const target = el.querySelector('div')!;
    expect(observed.includes(target)).to.equal(true);

    Object.defineProperty(window, 'MutationObserver', {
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
    expect((el as unknown as { slotted: { observer?: MutationObserver } }).slotted.observer).to.equal(undefined);

    Object.defineProperty(window, 'MutationObserver', {
      configurable: true,
      writable: true,
      value: TestMutationObserver,
    });
    (el as unknown as { slotted: { rebuild(): void } }).slotted.rebuild();
    expect(observed.filter((entry) => entry === target).length).to.be.greaterThan(1);
  } finally {
    el?.remove();
    if (originalCapability) Object.defineProperty(window, 'MutationObserver', originalCapability);
    else Reflect.deleteProperty(window, 'MutationObserver');
  }
});

it('contains a throwing disconnect hook across rebuild and reconnect', async () => {
  const originalCapability = Object.getOwnPropertyDescriptor(window, 'MutationObserver');
  const observed: Node[] = [];
  let throwDisconnect = false;
  class TestMutationObserver {
    constructor(_callback: MutationCallback) {
      return new Proxy(
        {
          observe(target: Node): void { observed.push(target); },
          disconnect(): void {},
          takeRecords(): MutationRecord[] { return []; },
        },
        {
          get(target, key, receiver) {
            if (throwDisconnect && key === 'disconnect') {
              throw new Error('disconnect hook must stay contained');
            }
            return Reflect.get(target, key, receiver);
          },
        },
      ) as unknown as TestMutationObserver;
    }
  }
  Object.defineProperty(window, 'MutationObserver', {
    configurable: true,
    writable: true,
    value: TestMutationObserver,
  });
  let el: LyraMutationObserver | undefined;
  try {
    el = await fixture<LyraMutationObserver>(html`
      <lr-mutation-observer child-list><div>Observed</div></lr-mutation-observer>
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
    if (originalCapability) Object.defineProperty(window, 'MutationObserver', originalCapability);
    else Reflect.deleteProperty(window, 'MutationObserver');
  }
});

it('keeps its observer for a structurally equal attributeFilter and rebuilds for a different one', async () => {
  const el = await fixture<LyraMutationObserver>(
    html`<lr-mutation-observer .attributeFilter=${['data-state']}><div data-state="a"></div></lr-mutation-observer>`,
  );
  await aTimeout(0);
  const seam = (el as unknown as { slotted: { rebuild: () => void } }).slotted;
  const original = seam.rebuild;
  let rebuilds = 0;
  seam.rebuild = () => {
    rebuilds += 1;
    original();
  };
  el.attributeFilter = ['data-state'];
  await el.updateComplete;
  await aTimeout(0);
  expect(rebuilds).to.equal(0);
  el.attributeFilter = ['data-other'];
  await el.updateComplete;
  await aTimeout(0);
  expect(rebuilds).to.equal(1);
});

it('rebuilds for a comma-joined lookalike filter and after an in-place mutation of the old array', async () => {
  const filter = ['data-state'];
  const el = await fixture<LyraMutationObserver>(
    html`<lr-mutation-observer .attributeFilter=${filter}><div data-state="a" data-other="a"></div></lr-mutation-observer>`,
  );
  await aTimeout(0);
  const seam = (el as unknown as { slotted: { rebuild: () => void } }).slotted;
  const original = seam.rebuild;
  let rebuilds = 0;
  seam.rebuild = () => {
    rebuilds += 1;
    original();
  };
  filter[0] = 'data-other';
  el.attributeFilter = ['data-other'];
  await el.updateComplete;
  await aTimeout(0);
  expect(rebuilds, 'the observer was configured with the pre-mutation names').to.equal(1);
  const target = el.querySelector('div')!;
  const received = oneEvent(el, 'lr-mutation');
  target.setAttribute('data-other', 'b');
  const event = (await received) as CustomEvent<{ records: readonly MutationRecord[] }>;
  expect(event.detail.records[0]!.attributeName).to.equal('data-other');

  el.attributeFilter = ['a,b'];
  await el.updateComplete;
  await aTimeout(0);
  el.attributeFilter = ['a', 'b'];
  await el.updateComplete;
  await aTimeout(0);
  expect(rebuilds, 'a comma inside one name is not two names').to.equal(3);
});
