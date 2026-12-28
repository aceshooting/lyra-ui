import { expect } from '@open-wc/testing';
import {
  LegacyVirtualListHost,
  type LegacyVirtualListElement,
  type LegacyVirtualListHostElement,
} from './legacy-virtual-list-host.js';

function createHost(): {
  host: LegacyVirtualListHostElement & { updates: Array<{ name: PropertyKey | undefined; oldValue: unknown }> };
  cleanup: () => void;
} {
  const el = document.createElement('div');
  document.body.append(el);
  const updates: Array<{ name: PropertyKey | undefined; oldValue: unknown }> = [];
  const host = Object.assign(el, {
    hasUpdated: false,
    updates,
    requestUpdate(name?: PropertyKey, oldValue?: unknown) {
      updates.push({ name, oldValue });
    },
  }) as unknown as LegacyVirtualListHostElement & { updates: typeof updates };
  return { host, cleanup: () => el.remove() };
}

describe('LegacyVirtualListHost', () => {
  it('binds base/list refs, synchronizes scrollers, and maps bounded viewport host classes', async () => {
    const { host, cleanup } = createHost();
    try {
      let legacy = true;
      let rangeChanges = 0;
      const helper = new LegacyVirtualListHost(host, {
        registerElement: () => Promise.resolve(),
        isLegacyMode: () => legacy,
        onVisibleRangeChange: () => { rangeChanges += 1; },
      });

      const base = document.createElement('div');
      let listUpdates = 0;
      const list = Object.assign(document.createElement('div'), {
        scrollElement: undefined as Element | Window | null | undefined,
        requestUpdate() { listUpdates += 1; },
        scrollToIndex() {},
      }) as unknown as LegacyVirtualListElement;

      helper.bindBase(base);
      expect(helper.base === base).to.equal(true);
      expect(helper.resolveScroller() === base).to.equal(true);

      helper.bindList(list);
      expect(helper.list === list).to.equal(true);
      expect(list.scrollElement === base).to.equal(true);

      helper.refreshRows();
      expect(listUpdates).to.equal(1);

      const viewport = helper.detectViewport(true, true, '--lr-test-max-height');
      expect(viewport.bounded).to.equal(true);
      expect(helper.baseClass(true, { bounded: true, hostHeightBounded: true, hostMaxBounded: false, scroller: base }))
        .to.equal('host-height-bounded');
      expect(helper.baseClass(true, { bounded: true, hostHeightBounded: false, hostMaxBounded: true, scroller: base }))
        .to.equal('host-max-bounded');
      expect(helper.baseClass(false, { bounded: true, hostHeightBounded: true, hostMaxBounded: false, scroller: base }))
        .to.equal(undefined);

      const event = new CustomEvent('lr-visible-range-change', { bubbles: true });
      let parentSaw = false;
      document.body.addEventListener('lr-visible-range-change', () => { parentSaw = true; }, { once: true });
      helper.onRangeChange(event);
      expect(parentSaw).to.equal(false);

      legacy = false;
      helper.onRangeChange(new CustomEvent('lr-visible-range-change'));
      await Promise.resolve();
      expect(rangeChanges).to.equal(0);
    } finally {
      cleanup();
    }
  });

  it('awaits mounted list updates in settled() and invokes onSettled only while in legacy mode', async () => {
    const { host, cleanup } = createHost();
    try {
      let legacy = true;
      let settledCalls = 0;
      let rangeCalls = 0;
      const helper = new LegacyVirtualListHost(host, {
        registerElement: () => Promise.resolve(),
        isLegacyMode: () => legacy,
        onVisibleRangeChange: () => { rangeCalls += 1; },
        onSettled: () => { settledCalls += 1; },
      });

      const list = Object.assign(document.createElement('div'), {
        updateComplete: Promise.resolve(true),
        requestUpdate() {},
        scrollToIndex() {},
      }) as unknown as LegacyVirtualListElement;
      helper.bindList(list);

      helper.onRangeChange(new CustomEvent('lr-visible-range-change'));
      await Promise.resolve();
      expect(rangeCalls).to.equal(1);

      expect(await helper.settled(() => Promise.resolve(true))).to.equal(true);
      expect(settledCalls).to.equal(1);

      legacy = false;
      expect(await helper.settled(() => Promise.resolve(true))).to.equal(true);
      expect(settledCalls).to.equal(1);

      const toInline = helper.settled(() => Promise.resolve(true));
      legacy = true;
      await toInline;
      expect(settledCalls).to.equal(2);

      const toProvider = helper.settled(() => Promise.resolve(true));
      legacy = false;
      await toProvider;
      expect(settledCalls).to.equal(2);
    } finally {
      cleanup();
    }
  });

  it('does not loop on host.isUpdatePending in settled() outside legacy mode', async () => {
    const { host, cleanup } = createHost();
    try {
      let pending = true;
      Object.defineProperty(host, 'isUpdatePending', { configurable: true, get: () => pending });
      const helper = new LegacyVirtualListHost(host, {
        registerElement: () => Promise.resolve(),
        isLegacyMode: () => false,
        onVisibleRangeChange: () => {},
      });
      let calls = 0;
      const result = await helper.settled(() => {
        calls += 1;
        if (calls > 1) pending = false;
        return Promise.resolve(true);
      });
      expect(result).to.equal(true);
      expect(calls).to.equal(1);
    } finally {
      cleanup();
    }
  });

  for (const fails of [false, true]) {
    it(`updates its host after a reconnect when the list ${fails ? 'failed' : 'loaded'} while it was away`, async () => {
      const { host, cleanup } = createHost();
      try {
        Object.defineProperty(host, 'renderRoot', { value: host });
        let settle!: () => void;
        const helper = new LegacyVirtualListHost(host, {
          registerElement: () => new Promise<void>((resolve, reject) => {
            settle = () => { if (fails) reject(new Error('offline')); else resolve(); };
          }),
          isLegacyMode: () => true,
          onVisibleRangeChange: () => {},
        });
        helper.ensure('rows');
        host.remove();
        settle();
        await new Promise((resolve) => { setTimeout(resolve); });
        expect(host.updates.length).to.equal(0);
        document.body.append(host);
        helper.hostConnected();
        expect(host.updates.length).to.equal(1);
        helper.hostConnected();
        expect(host.updates.length).to.equal(1);
      } finally {
        cleanup();
      }
    });
  }

  it('ignores refreshRows while the bound virtual-list element is not yet upgraded', () => {
    const { host, cleanup } = createHost();
    try {
      const helper = new LegacyVirtualListHost(host, {
        registerElement: () => Promise.resolve(),
        isLegacyMode: () => true,
        onVisibleRangeChange: () => {},
      });
      const unupgraded = document.createElement('div') as unknown as LegacyVirtualListElement;
      helper.bindList(unupgraded);
      expect(() => helper.refreshRows()).to.not.throw();
    } finally {
      cleanup();
    }
  });
});
