import { aTimeout, expect, fixture, html } from '@open-wc/testing';
import { AUTOLOADER_PENDING_ATTRIBUTE, discover, start, stop } from '../src/autoloader.js';
import { resetNativeGetterCache } from '../src/internal/rendered-tree-traversal.js';
import { constructorForTag, createScopedRegistry, override } from './autoloader-fixtures.js';

export function registerAutoloaderObserverTests(): void {
  it('ignores text and comment mutations before loading a later element insertion', async () => {
    const tag = 'lr-pagination';
    let loads = 0;
    override(tag, async () => {
      loads += 1;
      return constructorForTag();
    });
    const root = await fixture<HTMLElement>(html`<div></div>`);
    await start(root);

    root.append(document.createTextNode('Loading…'), document.createComment('autoloader boundary'));
    await aTimeout(0);
    expect(loads).to.equal(0);

    root.append(document.createElement(tag));
    await customElements.whenDefined(tag);
    expect(loads).to.equal(1);
  });

  it('skips an element whose scoped registry throws from get() without failing the whole batch', async () => {
    const hostileTag = 'lr-rating';
    const host = await fixture<HTMLElement>(html`<section></section>`);
    const shadow = host.attachShadow({ mode: 'open' });
    const hostileRegistry = {
      get(name: string): CustomElementConstructor | undefined {
        if (name === hostileTag) throw new Error('hostile registry.get');
        return undefined;
      },
      define() {},
      whenDefined() {
        return new Promise<CustomElementConstructor>(() => {});
      },
    } as unknown as CustomElementRegistry;
    Object.defineProperty(shadow, 'customElementRegistry', {
      configurable: true,
      value: hostileRegistry,
    });
    shadow.append(document.createElement(hostileTag));

    try {
      expect(await discover(host)).to.deep.equal([]);
    } finally {
      delete (shadow as unknown as Record<string, unknown>)['customElementRegistry'];
    }
  });

  it('keeps observing a surviving shadow root after pruning an unrelated detached one', async () => {
    const removedTag = 'lr-alert';
    const laterTag = 'lr-avatar';
    let removedLoads = 0;
    let laterLoads = 0;
    override(removedTag, async () => {
      removedLoads += 1;
      return constructorForTag();
    });
    override(laterTag, async () => {
      laterLoads += 1;
      return constructorForTag();
    });
    const root = await fixture<HTMLElement>(html`<div><section id="a"></section><section id="b"></section></div>`);
    const hostA = root.querySelector('#a')!;
    const hostB = root.querySelector('#b')!;
    const shadowA = hostA.attachShadow({ mode: 'open' });
    const shadowB = hostB.attachShadow({ mode: 'open' });

    await start(root);
    shadowA.append(document.createElement(removedTag));
    await customElements.whenDefined(removedTag);
    expect(removedLoads).to.equal(1);

    hostA.remove();
    await aTimeout(0);
    shadowA.append(document.createElement(removedTag));
    // wait-reason: asserting a pruned shadow root is no longer observed (no load happens)
    await aTimeout(20);
    expect(removedLoads, 'a pruned shadow root must not still be observed').to.equal(1);

    shadowB.append(document.createElement(laterTag));
    await customElements.whenDefined(laterTag);
    expect(laterLoads, 'a surviving shadow root must still be observed after pruning').to.equal(1);
  });

  it('falls back to the ambient MutationObserver constructor when the owner document has no browsing context', async () => {
    const tag = 'lr-badge';
    let loads = 0;
    override(tag, async () => {
      loads += 1;
      return constructorForTag();
    });
    const detachedDocument = document.implementation.createHTMLDocument('autoloader-ambient-observer');
    const registry = createScopedRegistry();
    Object.defineProperty(detachedDocument, 'customElements', {
      configurable: true,
      value: registry,
    });
    expect(detachedDocument.defaultView).to.equal(null);

    try {
      const host = detachedDocument.createElement('section');
      const shadow = host.attachShadow({ mode: 'open' });
      Object.defineProperty(shadow, 'customElementRegistry', { configurable: true, value: registry });
      detachedDocument.body.append(host);
      await start(detachedDocument);
      shadow.append(detachedDocument.createElement(tag));
      await registry.whenDefined(tag);
      expect(loads).to.equal(1);
    } finally {
      delete (detachedDocument as unknown as Record<string, unknown>)['customElements'];
    }
  });

  it('bypasses hostile added-node type and parent getters without blocking a valid sibling', async () => {
    const tag = 'lr-zoomable-frame';
    let loads = 0;
    override(tag, async () => {
      loads += 1;
      return constructorForTag();
    });
    const root = await fixture<HTMLElement>(html`<div></div>`);
    await start(root);
    const hostile = document.createElement('div');
    Object.defineProperty(hostile, 'nodeType', {
      configurable: true,
      get(): never {
        throw new Error('hostile nodeType');
      },
    });
    Object.defineProperty(hostile, 'localName', {
      configurable: true,
      get(): never {
        throw new Error('hostile localName');
      },
    });
    const cyclicParent = document.createElement('div');
    Object.defineProperty(cyclicParent, 'parentNode', {
      configurable: true,
      get() {
        return cyclicParent;
      },
    });

    root.append(hostile, cyclicParent, document.createElement(tag));
    await customElements.whenDefined(tag);
    expect(loads).to.equal(1);
  });

  it('fails soft for hostile observer records and drops queued work invalidated by stop()', async () => {
    const loadedTag = 'lr-animation';
    const stoppedTag = 'lr-format-bytes';
    let loadedCalls = 0;
    let stoppedCalls = 0;
    override(loadedTag, async () => {
      loadedCalls += 1;
      return constructorForTag();
    });
    override(stoppedTag, async () => {
      stoppedCalls += 1;
      return constructorForTag();
    });
    const root = await fixture<HTMLElement>(html`<div><section></section></div>`);
    const host = root.querySelector('section')!;
    const shadow = host.attachShadow({ mode: 'open' });
    const originalMutationObserver = window.MutationObserver;
    let callback!: MutationCallback;
    let observer!: MutationObserver;
    class ControlledMutationObserver implements MutationObserver {
      constructor(next: MutationCallback) {
        callback = next;
        observer = this;
      }
      observe(): void {}
      disconnect(): void {}
      takeRecords(): MutationRecord[] {
        return [];
      }
    }
    window.MutationObserver = ControlledMutationObserver;

    const record = (target: Node, addedNodes: readonly Node[]): MutationRecord => ({
      type: 'childList',
      target,
      addedNodes: addedNodes as unknown as NodeList,
      removedNodes: [] as unknown as NodeList,
      previousSibling: null,
      nextSibling: null,
      attributeName: null,
      attributeNamespace: null,
      oldValue: null,
    });

    try {
      await start(root);
      callback([record(host, [shadow])], observer);
      await aTimeout(0);

      const hostDescriptor = Object.getOwnPropertyDescriptor(ShadowRoot.prototype, 'host')!;
      try {
        Object.defineProperty(ShadowRoot.prototype, 'host', {
          configurable: true,
          get(): never {
            throw new Error('hostile shadow host');
          },
        });
        resetNativeGetterCache();
        callback([record(host, [shadow])], observer);
      } finally {
        Object.defineProperty(ShadowRoot.prototype, 'host', hostDescriptor);
        resetNativeGetterCache();
      }

      const loaded = document.createElement(loadedTag);
      root.append(loaded);
      const detached = document.createElement('div');
      const hostileTarget = new Proxy(root, {}) as Node;
      const revokedAdded = Proxy.revocable<Node>(loaded, {});
      revokedAdded.revoke();
      callback(
        [
          record(hostileTarget, []),
          record(root, [revokedAdded.proxy, detached, loaded]),
        ],
        observer
      );
      await customElements.whenDefined(loadedTag);
      expect(loadedCalls).to.equal(1);

      const stopped = document.createElement(stoppedTag);
      root.append(stopped);
      callback([record(root, [stopped])], observer);
      expect(stopped.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(true);
      stop();
      callback([record(root, [document.createElement(stoppedTag)])], observer);
      await aTimeout(0);
      expect(stoppedCalls).to.equal(0);
      expect(stopped.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(false);
    } finally {
      stop();
      window.MutationObserver = originalMutationObserver;
    }
  });

  it('preserves a caller-owned pending marker', async () => {
    const tag = 'lr-format-bytes';
    override(tag, async () => constructorForTag());
    const root = await fixture<HTMLElement>(html`<div><lr-format-bytes></lr-format-bytes></div>`);
    const element = root.querySelector(tag)!;
    element.setAttribute(AUTOLOADER_PENDING_ATTRIBUTE, 'caller');

    await discover(root);

    expect(element.getAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal('caller');
  });

  it('waits for every bounded worker before propagating a hostile marker cleanup failure', async () => {
    const tag = 'lr-qr-code';
    const failure = new Error('hostile removeAttribute');
    override(
      tag,
      async () => class extends HTMLElement {
        override removeAttribute(name: string): void {
          if (name === AUTOLOADER_PENDING_ATTRIBUTE) throw failure;
          super.removeAttribute(name);
        }
      }
    );
    const root = await fixture<HTMLElement>(html`<div><lr-qr-code></lr-qr-code></div>`);
    let error: unknown;

    try {
      await discover(root, { optionalPeers: 'all' });
    } catch (caught) {
      error = caught;
    }

    expect(error).to.equal(failure);
    expect(root.querySelector(tag)!.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(true);
  });

  it('handles an element whose owner-document accessor becomes hostile during upgrade', async () => {
    const tag = 'lr-animated-image';
    override(
      tag,
      async () => class extends HTMLElement {
        constructor() {
          super();
          Object.defineProperty(this, 'ownerDocument', {
            configurable: true,
            get(): never {
              throw new Error('hostile ownerDocument');
            },
          });
        }
      }
    );
    const root = await fixture<HTMLElement>(html`<div><lr-animated-image></lr-animated-image></div>`);

    expect(await discover(root)).to.deep.equal([tag]);
    expect(root.querySelector(tag)!.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(false);
  });

  it('skips observer additions with a missing or hostile scoped registry', async () => {
    const missingTag = 'lr-format-bytes';
    const hostileTag = 'lr-animation';
    let loads = 0;
    override(missingTag, async () => {
      loads += 1;
      return constructorForTag();
    });
    override(hostileTag, async () => {
      loads += 1;
      return constructorForTag();
    });
    const detachedDocument = document.implementation.createHTMLDocument('autoloader-missing-registry');
    await start(detachedDocument);
    detachedDocument.body.append(detachedDocument.createElement(missingTag));
    await aTimeout(0);
    expect(loads).to.equal(0);

    const host = await fixture<HTMLElement>(html`<section></section>`);
    const shadow = host.attachShadow({ mode: 'open' });
    const hostileRegistry = {
      get(): never {
        throw new Error('hostile registry.get');
      },
      define() {},
      whenDefined() {
        return new Promise<CustomElementConstructor>(() => {});
      },
    } as unknown as CustomElementRegistry;
    Object.defineProperty(shadow, 'customElementRegistry', {
      configurable: true,
      value: hostileRegistry,
    });
    try {
      await start(host);
      shadow.append(document.createElement(hostileTag));
      await aTimeout(0);
      expect(loads).to.equal(0);
    } finally {
      delete (shadow as unknown as Record<string, unknown>)['customElementRegistry'];
    }
  });

  it('skips an observer-inserted optional-peer tag until its peer is allowed', async () => {
    const tag = 'lr-chart';
    let loads = 0;
    override(tag, async () => {
      loads += 1;
      return constructorForTag();
    });
    const root = await fixture<HTMLElement>(html`<div></div>`);
    await start(root);

    const element = document.createElement(tag);
    root.append(element);
    await aTimeout(0);

    expect(loads).to.equal(0);
    expect(element.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(false);
  });

  it('stops the active observer when initial start discovery rejects', async () => {
    const root = await fixture<HTMLElement>(html`<div><section><span></span></section></div>`);
    let error: unknown;
    try {
      await start(root, { maxDepth: 0 });
    } catch (caught) {
      error = caught;
    }

    expect(error instanceof Error).to.equal(true);
    expect((error as Error).message).to.include('maxDepth');
    expect(root.querySelectorAll(`[${AUTOLOADER_PENDING_ATTRIBUTE}]`)).to.have.length(0);
  });
}
