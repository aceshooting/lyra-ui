import { expect } from '@open-wc/testing';
import { CustomElementUpgradeObserver } from './custom-element-upgrade-observer.js';

interface UpgradeObserverInternals {
  pending: WeakMap<CustomElementRegistry, Set<string>>;
}

function createStubRegistry(): {
  registry: CustomElementRegistry;
  watched: string[];
  defined: Set<string>;
  resolve: (name: string) => void;
} {
  const watched: string[] = [];
  const defined = new Set<string>();
  const resolvers = new Map<string, () => void>();
  const registry = {
    get(name: string): CustomElementConstructor | undefined {
      return defined.has(name) ? (HTMLElement as unknown as CustomElementConstructor) : undefined;
    },
    whenDefined(name: string): Promise<CustomElementConstructor> {
      watched.push(name);
      return new Promise<CustomElementConstructor>((resolve) => {
        resolvers.set(name, () => {
          defined.add(name);
          resolve(HTMLElement as unknown as CustomElementConstructor);
        });
      });
    },
  } as unknown as CustomElementRegistry;
  return {
    registry,
    watched,
    defined,
    resolve(name: string) {
      resolvers.get(name)?.();
    },
  };
}

describe('CustomElementUpgradeObserver', () => {
  it('resolves a scoped registry via registryForRoot instead of the global window registry', async () => {
    let upgrades = 0;
    const observer = new CustomElementUpgradeObserver(() => {
      upgrades += 1;
    });
    const scoped = createStubRegistry();
    const element = document.createElement('test-scoped-upgrade-observer-item');
    Object.defineProperty(element, 'customElementRegistry', {
      configurable: true,
      value: scoped.registry,
    });

    const originalWhenDefined = window.customElements.whenDefined.bind(window.customElements);
    const globalWatched: string[] = [];
    window.customElements.whenDefined = (name: string): Promise<CustomElementConstructor> => {
      globalWatched.push(name);
      return originalWhenDefined(name);
    };

    try {
      observer.observeElement(document.createElement('div'));
      observer.observeElement(element);
      observer.observeElement(element);

      expect(scoped.watched).to.deep.equal(['test-scoped-upgrade-observer-item']);
      expect(globalWatched).to.deep.equal([]);
      expect(upgrades).to.equal(0);

      scoped.resolve('test-scoped-upgrade-observer-item');
      await Promise.resolve();
      await Promise.resolve();
      expect(upgrades).to.equal(1);

      // Already defined tags are not observed again.
      observer.observeElement(element);
      expect(scoped.watched).to.deep.equal(['test-scoped-upgrade-observer-item']);
    } finally {
      observer.disconnect();
      window.customElements.whenDefined = originalWhenDefined;
    }
  });

  it('tracks pending names in a WeakMap, deletes empty sets after resolution, and clears on disconnect', async () => {
    let upgrades = 0;
    const observer = new CustomElementUpgradeObserver(() => {
      upgrades += 1;
    });
    const internals = observer as unknown as UpgradeObserverInternals;
    expect(internals.pending instanceof WeakMap).to.equal(true);

    const scoped = createStubRegistry();
    const first = document.createElement('test-weakmap-pending-a');
    const second = document.createElement('test-weakmap-pending-b');
    const third = document.createElement('test-weakmap-pending-c');
    for (const el of [first, second, third]) {
      Object.defineProperty(el, 'customElementRegistry', {
        configurable: true,
        value: scoped.registry,
      });
    }

    observer.observeElement(first);
    observer.observeElement(second);
    expect(internals.pending.has(scoped.registry)).to.equal(true);
    expect(internals.pending.get(scoped.registry)?.size).to.equal(2);

    scoped.resolve('test-weakmap-pending-a');
    await Promise.resolve();
    await Promise.resolve();
    expect(upgrades).to.equal(1);
    expect(internals.pending.has(scoped.registry)).to.equal(true);
    expect(internals.pending.get(scoped.registry)?.size).to.equal(1);

    scoped.resolve('test-weakmap-pending-b');
    await Promise.resolve();
    await Promise.resolve();
    expect(upgrades).to.equal(2);
    expect(internals.pending.has(scoped.registry)).to.equal(false);

    observer.observeElement(third);
    expect(internals.pending.has(scoped.registry)).to.equal(true);
    observer.disconnect();
    expect(internals.pending.has(scoped.registry)).to.equal(false);

    scoped.resolve('test-weakmap-pending-c');
    await Promise.resolve();
    await Promise.resolve();
    expect(upgrades).to.equal(2);
  });
});
