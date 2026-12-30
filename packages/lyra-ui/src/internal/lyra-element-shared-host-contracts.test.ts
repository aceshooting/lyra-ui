import { expectLocaleFallback } from '../../test/expected-locale-fallbacks.js';
import { fixture, expect, html } from '@open-wc/testing';
import { LitElement, type PropertyValues } from 'lit';
import { property } from 'lit/decorators.js';
import { LyraElement, SEED_FIRST_RENDER_STATE } from './lyra-element.js';
import { observeLyraHostAttribute } from './host-attribute-observer.js';
import type { LyraLocaleStrings } from './localization.js';
import { tag } from './prefix.js';
import '../components/lr-heatmap.js';
import '../components/lr-task-list.js';
import '../components/lr-highlight-layer.js';
import {
  Demo,
  StyledDemo,
  WarnDemo,
  DemoOwnedCollection,
  DemoOwnedRecord,
  DemoIdentityCollection,
  DemoLocale,
  DemoHydration,
  DemoHydrationThrow,
  DemoDirection,
  DemoUpdatedDirection,
  DemoInheritedContext,
  DemoHostAria,
  DemoAfterUpdate,
} from '../../test/lyra-element-fixtures.js';

customElements.define(tag("demo-base"), Demo);

customElements.define(tag('demo-styled'), StyledDemo);

customElements.define(tag('warn-demo'), WarnDemo);

customElements.define(tag("demo-owned-collection"), DemoOwnedCollection);

customElements.define(tag('demo-owned-record'), DemoOwnedRecord);

customElements.define(tag("demo-identity-collection"), DemoIdentityCollection);

customElements.define(tag("demo-locale"), DemoLocale);

expectLocaleFallback('x-memo', ['cancel']);

expectLocaleFallback('tr', ['cancel']);

expectLocaleFallback('lt', ['cancel']);

customElements.define(tag("demo-hydration"), DemoHydration);

customElements.define(tag("demo-hydration-throw"), DemoHydrationThrow);

customElements.define(tag("demo-direction"), DemoDirection);

customElements.define(tag("demo-updated-direction"), DemoUpdatedDirection);

customElements.define(tag("demo-inherited-context"), DemoInheritedContext);

customElements.define(tag("demo-host-aria"), DemoHostAria);

customElements.define(tag("demo-after-update"), DemoAfterUpdate);

describe('dev-mode unknown-attribute warning wiring', () => {
  let restoreWarn: () => void;
  let calls: string[][];

  beforeEach(() => {
    (globalThis as { litIssuedWarnings?: Set<string> }).litIssuedWarnings = new Set();
    const original = console.warn;
    calls = [];
    console.warn = (...args: unknown[]) => {
      calls.push(args.map(String));
    };
    restoreWarn = () => {
      console.warn = original;
    };
  });

  afterEach(() => {
    restoreWarn();
    delete (globalThis as { litIssuedWarnings?: Set<string> }).litIssuedWarnings;
  });

  it('warns on connect for an attribute the component does not observe', async () => {
    const el = document.createElement(tag('warn-demo'));
    el.setAttribute('chart-axsi', '');
    document.body.append(el);
    await (el as WarnDemo).updateComplete;
    el.remove();

    expect(calls).to.have.length(1);
    expect(calls[0]![0]).to.contain('chart-axsi');
    expect(calls[0]![0]).to.contain("did you mean 'chart-axis'");
  });

  it('does not warn for a real observed attribute', async () => {
    const el = document.createElement(tag('warn-demo'));
    el.setAttribute('chart-axis', 'x');
    document.body.append(el);
    await (el as WarnDemo).updateComplete;
    el.remove();

    expect(calls).to.have.length(0);
  });
});

describe('LyraElement per-instance and per-call work', () => {
  class CountingLocale extends DemoLocale {
    renders = 0;
    override render() {
      this.renders += 1;
      return super.render();
    }
  }
  customElements.define(tag('demo-counting-locale'), CountingLocale);

  class StringsParent extends LitElement {
    static readonly overrides = Object.freeze({ cancel: 'Bound text' });
    @property({ type: Number }) tick = 0;
    override render() {
      return html`<span>${this.tick}</span
        ><lr-demo-counting-locale .strings=${StringsParent.overrides}></lr-demo-counting-locale>`;
    }
  }
  customElements.define(tag('demo-strings-parent'), StringsParent);

  class DemoDefaults extends LyraElement {
    protected static override readonly defaultStrings = Object.freeze({
      'lyra-demo-default': 'Default text',
      'lyra-demo-plural': Object.freeze({ one: '{count} item', other: '{count} items' }),
    }) as unknown as Readonly<LyraLocaleStrings>;
    exposeLocalize(key: string, values?: Record<string, string | number>): string {
      return this.localize(key, undefined, values);
    }
    override render() {
      return html`<span>${this.localize('lyra-demo-default')}</span>`;
    }
  }
  customElements.define(tag('demo-defaults'), DemoDefaults);

  class DemoSeed extends LyraElement {
    seedNow(seed: () => void): void {
      this.seedFirstRenderState(seed);
    }
  }
  customElements.define(tag('demo-seed'), DemoSeed);

  class CountingObserved extends LyraElement {
    static observedReads = 0;
    static override get observedAttributes(): string[] {
      CountingObserved.observedReads += 1;
      return super.observedAttributes;
    }
  }
  customElements.define(tag('demo-counting-observed'), CountingObserved);

  it('ignores a same-reference strings assignment instead of re-snapshotting and re-rendering', async () => {
    const el = await fixture<DemoLocale>(`<lr-demo-locale></lr-demo-locale>`);
    const overrides = { cancel: 'Never mind' };
    el.strings = overrides;
    await el.updateComplete;
    const snapshot = el.strings;

    el.strings = overrides;
    expect(el.strings === snapshot, 'the source object is unchanged').to.equal(true);
    expect(el.isUpdatePending).to.equal(false);
    el.strings = snapshot;
    expect(el.isUpdatePending).to.equal(false);

    el.strings = { cancel: 'Changed' };
    expect(el.isUpdatePending).to.equal(true);
    await el.updateComplete;
    expect(el.shadowRoot?.textContent?.trim()).to.equal('Changed');
  });

  it('does not re-render a child whose bound strings object a parent re-commits on every render', async () => {
    const parent = await fixture<StringsParent>(html`<lr-demo-strings-parent></lr-demo-strings-parent>`);
    const child = parent.shadowRoot!.querySelector(tag('demo-counting-locale')) as CountingLocale;
    await child.updateComplete;
    expect(child.shadowRoot?.textContent?.trim()).to.equal('Bound text');
    const renders = child.renders;
    for (let tick = 1; tick <= 3; tick++) {
      parent.tick = tick;
      await parent.updateComplete;
      await child.updateComplete;
    }
    expect(child.renders - renders).to.equal(0);
  });

  it('shares one immutable empty strings snapshot across elements that never set strings', async () => {
    const first = await fixture<DemoLocale>(`<lr-demo-locale></lr-demo-locale>`);
    const second = await fixture<DemoLocale>(`<lr-demo-locale></lr-demo-locale>`);
    expect(first.strings === second.strings).to.equal(true);
    expect(Object.isFrozen(first.strings)).to.equal(true);
    expect(Object.keys(first.strings)).to.deep.equal([]);
  });

  it('resolves class default strings without re-reading or re-snapshotting them on every call', async () => {
    const el = await fixture<DemoDefaults>(html`<lr-demo-defaults></lr-demo-defaults>`);
    el.exposeLocalize('lyra-demo-default');
    el.exposeLocalize('lyra-demo-plural', { count: 2 });
    const getOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
    const freeze = Object.freeze;
    const results: string[] = [];
    let descriptorReads = 0;
    let freezes = 0;
    Object.getOwnPropertyDescriptor = ((target: object, key: PropertyKey) => {
      descriptorReads += 1;
      return getOwnPropertyDescriptor(target, key);
    }) as typeof Object.getOwnPropertyDescriptor;
    Object.freeze = (<T>(value: T): Readonly<T> => {
      freezes += 1;
      return freeze(value);
    }) as typeof Object.freeze;
    try {
      for (let call = 0; call < 50; call++) {
        results.push(el.exposeLocalize('lyra-demo-default'), el.exposeLocalize('lyra-demo-plural', { count: 2 }));
      }
    } finally {
      Object.getOwnPropertyDescriptor = getOwnPropertyDescriptor;
      Object.freeze = freeze;
    }
    expect(new Set(results)).to.deep.equal(new Set(['Default text', '2 items']));
    expect({ descriptorReads, freezes }).to.deep.equal({ descriptorReads: 0, freezes: 0 });
  });

  it('forwards the new value a standard-decorator accessor passes to requestUpdate()', async () => {
    const el = await fixture<DemoLocale>(`<lr-demo-locale></lr-demo-locale>`);
    await el.updateComplete;
    const request = el.requestUpdate as (
      name?: PropertyKey,
      oldValue?: unknown,
      options?: object,
      useNewValue?: boolean,
      newValue?: unknown,
    ) => void;
    // A TC39 `@state() accessor #items` stores its value privately, so `this[name]` stays
    // undefined and only the forwarded new value can tell Lit a change happened.
    request.call(el, 'privateAccessorBacked', undefined, undefined, true, ['value']);
    expect(el.isUpdatePending).to.equal(true);
    await el.updateComplete;
  });

  it('runs every keyed after-update callback even when an earlier one throws, then reports the error', async () => {
    const el = (await fixture(html`<lr-demo-after-update></lr-demo-after-update>`)) as DemoAfterUpdate;
    await el.updateComplete;
    el.ran = [];
    const originalQueueMicrotask = globalThis.queueMicrotask;
    let drain: (() => void) | undefined;
    globalThis.queueMicrotask = (callback: VoidFunction) => {
      drain = callback;
    };
    try {
      el.scheduleThrowingThenSearch();
    } finally {
      globalThis.queueMicrotask = originalQueueMicrotask;
    }
    expect(drain).to.be.a('function');
    expect(() => drain!()).to.throw('load failed synchronously');
    expect(el.ran).to.deep.equal(['search']);
  });

  it('resolves the event-detail snapshot policy once per class instead of on every emit()', async () => {
    const el = await fixture<Demo>('<lr-demo-base></lr-demo-base>');
    const emit = (el as unknown as { emit(name: string, detail: unknown): CustomEvent }).emit.bind(el);
    emit('lr-snapshot', { rows: [] });
    const getOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
    let constructorReads = 0;
    Object.getOwnPropertyDescriptor = ((target: object, key: PropertyKey) => {
      if (key === 'constructor') constructorReads += 1;
      return getOwnPropertyDescriptor(target, key);
    }) as typeof Object.getOwnPropertyDescriptor;
    try {
      for (let index = 0; index < 20; index++) emit('lr-plain', undefined);
    } finally {
      Object.getOwnPropertyDescriptor = getOwnPropertyDescriptor;
    }
    expect(constructorReads).to.equal(0);
  });

  it('does not recompute observed attribute names on every dev-mode connect', async () => {
    const lit = globalThis as { litIssuedWarnings?: Set<string> };
    const previous = lit.litIssuedWarnings;
    lit.litIssuedWarnings = new Set();
    const el = document.createElement(tag('demo-counting-observed')) as CountingObserved;
    el.setAttribute('data-probe', '');
    try {
      document.body.append(el);
      await el.updateComplete;
      const reads = CountingObserved.observedReads;
      for (let cycle = 0; cycle < 5; cycle++) {
        el.remove();
        document.body.append(el);
      }
      expect(CountingObserved.observedReads - reads).to.equal(0);
    } finally {
      el.remove();
      if (previous) lit.litIssuedWarnings = previous;
      else delete lit.litIssuedWarnings;
    }
  });

  it('never runs a first-render seed during server rendering', () => {
    const el = document.createElement(tag('demo-seed')) as DemoSeed;
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'Node')!;
    let seeded = false;
    Reflect.deleteProperty(globalThis, 'Node');
    try {
      el.seedNow(() => {
        seeded = true;
      });
    } finally {
      Object.defineProperty(globalThis, 'Node', descriptor);
    }
    expect(seeded).to.equal(false);
  });
});

describe('LyraElement shared host contracts', () => {
  class CountingDemo extends LyraElement {
    updates = 0;
    protected override updated(changed: PropertyValues<this>): void {
      super.updated(changed);
      this.updates += 1;
    }
  }
  customElements.define(tag('demo-counting-updates'), CountingDemo);

  function hydratingDemo(): CountingDemo {
    const el = document.createElement(tag('demo-counting-updates')) as CountingDemo;
    // The state a declarative server shadow root leaves before the first browser update.
    (el as unknown as { hydratingServerShadow: boolean }).hydratingServerShadow = true;
    return el;
  }

  async function settleHydration(el: CountingDemo): Promise<void> {
    await el.updateComplete;
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));
    await el.updateComplete;
  }

  it('restores the empty locale default when the locale attribute is removed', async () => {
    const el = await fixture<Demo>(html`<lr-demo-base locale="fr"></lr-demo-base>`);
    el.removeAttribute('locale');
    await el.updateComplete;
    expect(el.locale).to.equal('');
  });

  it('drains a repeatedly queued hydration seed with one corrective update', async () => {
    const el = hydratingDemo();
    let seeds = 0;
    const seed = (): void => { seeds += 1; };
    for (let index = 0; index < 3; index += 1) el[SEED_FIRST_RENDER_STATE](seed);
    document.body.append(el);
    try {
      await settleHydration(el);
      expect(seeds).to.equal(1);
      expect(el.updates, 'the first update plus one correction').to.equal(2);
    } finally {
      el.remove();
    }
  });

  it('runs the remaining hydration seeds and the correction after one seed throws', async () => {
    const el = hydratingDemo();
    const reported: unknown[] = [];
    const originalReportError = globalThis.reportError;
    globalThis.reportError = (error: unknown) => { reported.push(error); };
    let ran = false;
    el[SEED_FIRST_RENDER_STATE](() => { throw new Error('seed failed'); });
    el[SEED_FIRST_RENDER_STATE](() => { ran = true; });
    document.body.append(el);
    try {
      await settleHydration(el);
      expect(ran).to.equal(true);
      expect(reported.length).to.equal(1);
      expect(el.updates).to.equal(2);
    } finally {
      globalThis.reportError = originalReportError;
      el.remove();
    }
  });

  it('releases hydratingServerShadow from firstUpdated() even when no seed was queued, without extra renders', async () => {
    class UnseededHydrationDemo extends LyraElement {
      updates = 0;
      protected override updated(changed: PropertyValues<this>): void {
        super.updated(changed);
        this.updates += 1;
      }
      runBrowserUpdate(callback: () => void): void {
        this.updateBrowserDerivedState(callback);
      }
      override render() {
        return html`<span>plain</span>`;
      }
    }
    const name = tag('demo-unseeded-hydration');
    if (!customElements.get(name)) customElements.define(name, UnseededHydrationDemo);
    const el = document.createElement(name) as UnseededHydrationDemo;
    el.attachShadow({ mode: 'open' });
    document.body.append(el);
    try {
      await el.updateComplete;
      expect(el.updates).to.equal(1);
      // Wait for the one-shot post-hydration timer scheduled from firstUpdated().
      await new Promise((resolve) => setTimeout(resolve, 0));
      await new Promise((resolve) => setTimeout(resolve, 0));
      await el.updateComplete;
      expect(el.updates, 'no redundant update runs when no seeds were deferred').to.equal(1);
      let ranSynchronously = false;
      el.runBrowserUpdate(() => { ranSynchronously = true; });
      expect(ranSynchronously, 'hydratingServerShadow was cleared after hydration').to.equal(true);
    } finally {
      el.remove();
    }
  });

  it('runs deferred hydration seeds and the correction after a same-task move of a hydrated element', async () => {
    const el = hydratingDemo();
    let seeds = 0;
    el[SEED_FIRST_RENDER_STATE](() => { seeds += 1; });
    const first = document.createElement('div');
    const second = document.createElement('div');
    document.body.append(first, second);
    first.append(el);
    try {
      await el.updateComplete;
      expect(el.updates).to.equal(1);
      // Disconnect and reconnect in one task, before the post-hydration timer fires.
      second.append(el);
      await settleHydration(el);
      expect(seeds, 'the deferred seed survives the move').to.equal(1);
      expect(el.updates, 'the corrective update still runs after the move').to.equal(2);
      let ranSynchronously = false;
      el[SEED_FIRST_RENDER_STATE](() => { ranSynchronously = true; });
      expect(ranSynchronously, 'hydration is released after the moved drain').to.equal(true);
    } finally {
      first.remove();
      second.remove();
    }
  });

  it('runs deferred hydration seeds once a hydrated element removed before the drain reconnects', async () => {
    const el = hydratingDemo();
    let seeds = 0;
    el[SEED_FIRST_RENDER_STATE](() => { seeds += 1; });
    document.body.append(el);
    try {
      await el.updateComplete;
      el.remove();
      await new Promise((resolve) => setTimeout(resolve, 0));
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(seeds, 'nothing runs while detached').to.equal(0);
      document.body.append(el);
      await settleHydration(el);
      expect(seeds).to.equal(1);
      expect(el.updates).to.equal(2);
    } finally {
      el.remove();
    }
  });

  it('cancels the post-hydration timer and holds deferred seeds on disconnect using owner realm timers', async () => {
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    const frameDoc = iframe.contentDocument!;
    const frameWin = iframe.contentWindow!;
    const originalSetTimeout = frameWin.setTimeout;
    const originalClearTimeout = frameWin.clearTimeout;
    const scheduled: { id: number; callback: () => void; cleared: boolean }[] = [];
    let nextId = 1;
    frameWin.setTimeout = ((handler: TimerHandler) => {
      const entry = { id: nextId++, callback: handler as () => void, cleared: false };
      scheduled.push(entry);
      return entry.id;
    }) as typeof frameWin.setTimeout;
    frameWin.clearTimeout = ((id?: number) => {
      const entry = scheduled.find((item) => item.id === id);
      if (entry) entry.cleared = true;
    }) as typeof frameWin.clearTimeout;

    const el = document.createElement(tag('demo-counting-updates')) as CountingDemo;
    el.attachShadow({ mode: 'open' });
    frameDoc.adoptNode(el);
    let seedRuns = 0;
    try {
      frameDoc.body.append(el);
      el[SEED_FIRST_RENDER_STATE](() => { seedRuns += 1; });
      await el.updateComplete;
      await Promise.resolve();
      expect(scheduled.length).to.equal(1);
      expect(scheduled[0]!.cleared).to.equal(false);

      el.remove();
      expect(scheduled[0]!.cleared, 'disconnect cancels the owner-realm hydration timer').to.equal(true);
      // Even if a stale callback were invoked after disconnect, isConnected guards it.
      scheduled[0]!.callback();
      expect(seedRuns).to.equal(0);
    } finally {
      frameWin.setTimeout = originalSetTimeout;
      frameWin.clearTimeout = originalClearTimeout;
      el.remove();
      iframe.remove();
    }
  });

  it('defers remaining scheduleAfterUpdate callbacks when an earlier callback disconnects the host mid-drain', async () => {
    class MidDrainDisconnectDemo extends LyraElement {
      ran: string[] = [];
      scheduleDisconnectingPair(): void {
        this.scheduleAfterUpdate(() => {
          this.ran.push('first');
          this.remove();
        }, 'first');
        this.scheduleAfterUpdate(() => {
          this.ran.push('second');
        }, 'second');
      }
      override render() {
        return html`<span>drain</span>`;
      }
    }
    const name = tag('demo-mid-drain-disconnect');
    if (!customElements.get(name)) customElements.define(name, MidDrainDisconnectDemo);
    const el = document.createElement(name) as MidDrainDisconnectDemo;
    document.body.append(el);
    try {
      await el.updateComplete;
      el.scheduleDisconnectingPair();
      await new Promise<void>((resolve) => queueMicrotask(() => queueMicrotask(() => resolve())));
      expect(el.ran).to.deep.equal(['first']);

      document.body.append(el);
      await new Promise<void>((resolve) => queueMicrotask(() => queueMicrotask(() => resolve())));
      expect(el.ran).to.deep.equal(['first', 'second']);
    } finally {
      el.remove();
    }
  });

  it('rethrows a single host-attribute observer error without wrapping it while sibling observers still run', async () => {
    const el = await fixture<Demo>(html`<lr-demo-base></lr-demo-base>`);
    let siblingRan = false;
    const stopFirst = observeLyraHostAttribute(el, 'aria-describedby', () => {
      throw new Error('single-observer-failure');
    })!;
    const stopSecond = observeLyraHostAttribute(el, 'aria-describedby', () => {
      siblingRan = true;
    })!;
    try {
      let caught: unknown;
      try {
        el.attributeChangedCallback('aria-describedby', null, 'desc-single-err');
      } catch (error) {
        caught = error;
      }
      expect(siblingRan).to.equal(true);
      expect(caught instanceof Error).to.equal(true);
      expect(caught instanceof AggregateError).to.equal(false);
      expect((caught as Error).message).to.equal('single-observer-failure');
    } finally {
      stopFirst();
      stopSecond();
    }
  });

  it('skips browser autofocus work in firstUpdated when global Node is absent', () => {
    class SsrFirstUpdatedDemo extends LyraElement {
      focused = false;
      override focus(): void {
        this.focused = true;
      }
    }
    const name = tag('demo-ssr-first-updated');
    if (!customElements.get(name)) customElements.define(name, SsrFirstUpdatedDemo);
    const el = document.createElement(name) as SsrFirstUpdatedDemo;
    el.autofocus = true;
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'Node')!;
    Reflect.deleteProperty(globalThis, 'Node');
    try {
      (el as unknown as { firstUpdated(changed: PropertyValues): void }).firstUpdated(new Map());
    } finally {
      Object.defineProperty(globalThis, 'Node', descriptor);
    }
    expect(el.focused).to.equal(false);
  });

  it('skips disconnected, unflagged, or already-subscribed hosts when draining pending inherited-context hosts', async () => {
    const lyraUrl = new URL('./lyra-element.ts', import.meta.url).href;
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const doc = frame.contentDocument!;
      const view = frame.contentWindow!;
      const result = new Promise<{
        disconnectedEnrolled: boolean;
        unflaggedEnrolled: boolean;
        existingPreserved: boolean;
        eligibleEnrolled: boolean;
      }>((resolve, reject) => {
        view.addEventListener('message', (event) => resolve(event.data), { once: true });
        setTimeout(() => reject(new Error('pending inherited drain iframe timed out')), 5000);
      });
      const script = doc.createElement('script');
      script.type = 'module';
      script.textContent = `
        import { LyraElement } from ${JSON.stringify(lyraUrl)};
        class PendingDrainProbe extends LyraElement {
          readDir() { return this.effectiveDirection; }
        }
        customElements.define('lr-pending-drain-probe', PendingDrainProbe);
        const hosts = Array.from({ length: 4 }, () => document.createElement('lr-pending-drain-probe'));
        document.body.append(...hosts);
        await Promise.all(hosts.map((host) => host.updateComplete));
        for (const host of hosts) host.readDir();
        const existingStop = () => {};
        Object.defineProperty(hosts[0], 'isConnected', { configurable: true, get: () => false });
        hosts[1]._lf &= ~8;
        hosts[2]._stopCtx = existingStop;
        const deadline = Date.now() + 3000;
        while (typeof hosts[3]._stopCtx !== 'function' && Date.now() < deadline) {
          await new Promise((resolve) => setTimeout(resolve, 10));
        }
        window.postMessage({
          disconnectedEnrolled: hosts[0]._stopCtx !== undefined,
          unflaggedEnrolled: hosts[1]._stopCtx !== undefined,
          existingPreserved: hosts[2]._stopCtx === existingStop,
          eligibleEnrolled: typeof hosts[3]._stopCtx === 'function',
        });
      `;
      doc.head.append(script);
      expect(await result).to.deep.equal({
        disconnectedEnrolled: false,
        unflaggedEnrolled: false,
        existingPreserved: true,
        eligibleEnrolled: true,
      });
    } finally {
      frame.remove();
    }
  });
});
