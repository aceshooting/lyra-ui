import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import { AUTOLOADER_PENDING_ATTRIBUTE, discover, start, stop } from '../src/autoloader.js';
import { installAutoloaderIntegrations } from '../src/internal/autoloader-integrations.js';
import { resetNativeGetterCache } from '../src/internal/rendered-tree-traversal.js';
import { constructorForTag, createScopedRegistry, override } from './autoloader-fixtures.js';

export function registerAutoloaderIntegrationFailureTests(): void {
  it('finishes a healthy sibling and its rendered children when a companion integration rejects', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Integration failure"></iframe>`);
    const doc = frame.contentDocument!;
    const win = doc.defaultView!;
    const failure = new Error('synthetic integration failure');
    override('lr-card', async () => class extends win.HTMLElement {});
    override('lr-badge', async () => class extends win.HTMLElement {});
    installAutoloaderIntegrations(doc, new Map([['lr-gen-view', { load: async () => { throw failure; } }]]));
    const companion = doc.createElement('lr-gen-view');
    const valid = doc.createElement('lr-card');
    Object.defineProperty(valid, 'updateComplete', {
      configurable: true,
      value: Promise.resolve().then(() => {
        valid.attachShadow({ mode: 'open' }).append(doc.createElement('lr-badge'));
      }),
    });
    doc.body.append(companion, valid);
    let error: unknown;
    try {
      await discover(doc);
    } catch (caught) {
      error = caught;
    }
    expect(error).to.equal(failure);
    expect(typeof win.customElements.get('lr-badge')).to.equal('function');
    expect(companion.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(false);
  });

  it('keeps only the first concurrent integration failure and skips integrations for scoped registries', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Scoped integration"></iframe>`);
    const doc = frame.contentDocument!;
    const win = doc.defaultView!;
    const firstError = new Error('first integration failure');
    const secondError = new Error('second integration failure');
    let globalCalls = 0;
    override('lr-card', async () => class extends win.HTMLElement {});
    installAutoloaderIntegrations(
      doc,
      new Map([
        ['lr-gen-view', { load: async () => { throw firstError; } }],
        ['lr-doc-view', { load: async () => { throw secondError; } }],
        ['lr-card', { load: async () => { globalCalls += 1; } }],
      ]),
    );
    // Scoped shadow root owns a separate registry so global integrations do not apply there.
    const scopedHost = doc.createElement('div');
    const scopedShadow = scopedHost.attachShadow({ mode: 'open' });
    const scopedRegistry = createScopedRegistry();
    Object.defineProperty(scopedShadow, 'customElementRegistry', { configurable: true, value: scopedRegistry });
    const scopedCard = doc.createElement('lr-card');
    scopedShadow.append(scopedCard);
    doc.body.append(scopedHost);
    expect(await discover(scopedHost)).to.deep.equal(['lr-card']);
    expect(globalCalls).to.equal(0);

    // Pre-defined lr-card in the global registry still invokes its global integration; concurrent failures propagate the first.
    win.customElements.define('lr-card', class extends win.HTMLElement {});
    doc.body.append(doc.createElement('lr-card'), doc.createElement('lr-gen-view'), doc.createElement('lr-doc-view'));
    let caught: unknown;
    try {
      await discover(doc, { maxConcurrency: 4 });
    } catch (error) {
      caught = error;
    }
    expect(caught === firstError || caught === secondError).to.equal(true);
    expect(globalCalls).to.equal(1);
    delete (scopedShadow as unknown as Record<string, unknown>)['customElementRegistry'];
  });

  it('degrades gracefully when CustomEvent or MutationObserver globals are unavailable on a detached document', async () => {
    const detached = document.implementation.createHTMLDocument('autoloader-no-globals');
    const registry = createScopedRegistry();
    Object.defineProperty(detached, 'customElements', { configurable: true, value: registry });
    override('lr-badge', async () => constructorForTag());
    detached.body.append(detached.createElement('lr-badge'));

    const customEventDesc = Object.getOwnPropertyDescriptor(globalThis, 'CustomEvent');
    const observerDesc = Object.getOwnPropertyDescriptor(globalThis, 'MutationObserver');
    try {
      if (customEventDesc?.configurable) {
        Object.defineProperty(globalThis, 'CustomEvent', { value: undefined, configurable: true, writable: true });
      }
      if (observerDesc?.configurable) {
        Object.defineProperty(globalThis, 'MutationObserver', { value: undefined, configurable: true, writable: true });
      }
      expect(await start(detached, { events: true })).to.deep.equal(['lr-badge']);
    } finally {
      stop();
      if (customEventDesc?.configurable) Object.defineProperty(globalThis, 'CustomEvent', customEventDesc);
      if (observerDesc?.configurable) Object.defineProperty(globalThis, 'MutationObserver', observerDesc);
      delete (detached as unknown as Record<string, unknown>)['customElements'];
    }
  });

  it('exits ancestry walks on cyclic parent chains, non-element shadow hosts, and empty native localNames', async () => {
    const root = await fixture<HTMLElement>(html`<div><section></section></div>`);
    const host = root.querySelector('section')!;
    const shadow = host.attachShadow({ mode: 'open' });
    const originalMutationObserver = window.MutationObserver;
    let callback!: MutationCallback;
    let observer!: MutationObserver;
    class ControlledObserver implements MutationObserver {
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
    window.MutationObserver = ControlledObserver;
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

      // ShadowRoot.prototype.host returning a non-element fails closed (returns null/undefined).
      const hostDesc = Object.getOwnPropertyDescriptor(ShadowRoot.prototype, 'host')!;
      try {
        Object.defineProperty(ShadowRoot.prototype, 'host', {
          configurable: true,
          get() {
            return document.createTextNode('not-an-element');
          },
        });
        resetNativeGetterCache();
        callback([record(host, [shadow])], observer);
      } finally {
        Object.defineProperty(ShadowRoot.prototype, 'host', hostDesc);
        resetNativeGetterCache();
      }

      // Cyclic native parentNode exits renderedDepthFromRoot without infinite recursion.
      const cyclic = document.createElement('div');
      root.append(cyclic);
      const parentDesc = Object.getOwnPropertyDescriptor(Node.prototype, 'parentNode')!;
      try {
        Object.defineProperty(Node.prototype, 'parentNode', {
          configurable: true,
          get(this: Node) {
            return this === cyclic ? cyclic : parentDesc.get!.call(this);
          },
        });
        resetNativeGetterCache();
        callback([record(root, [cyclic])], observer);
      } finally {
        Object.defineProperty(Node.prototype, 'parentNode', parentDesc);
        resetNativeGetterCache();
      }

      // An element whose native localName reads empty is skipped cleanly during prepareDiscoveryBatch.
      const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Empty localName"></iframe>`);
      const frameDoc = frame.contentDocument!;
      const frameWin = frameDoc.defaultView!;
      const weird = frameDoc.createElement('div');
      frameDoc.body.append(weird);
      Object.defineProperty(frameWin.Element.prototype, 'localName', {
        configurable: true,
        get() {
          return '';
        },
      });
      resetNativeGetterCache();
      try {
        expect(await discover(frameDoc)).to.deep.equal([]);
      } finally {
        resetNativeGetterCache();
      }
    } finally {
      stop();
      window.MutationObserver = originalMutationObserver;
    }
  });

  it('drains all pending marker claims when attribute removal throws and rolls back partial claims on setAttribute failures', async () => {
    // Part 1: stop() and executeDiscoveryBatch drain every remaining claim even if earlier ones throw.
    const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Marker drain"></iframe>`);
    const doc = frame.contentDocument!;
    const win = doc.defaultView!;
    let resolveCard!: (ctor: CustomElementConstructor) => void;
    let cardLoadStarted = false;
    override('lr-card', () => new Promise<CustomElementConstructor>((resolve) => { resolveCard = resolve; cardLoadStarted = true; }));

    const first = doc.createElement('lr-card');
    const second = doc.createElement('lr-card');
    const third = doc.createElement('lr-card');
    const firstError = new Error('first removeAttribute failed');
    const secondError = new Error('second removeAttribute failed');
    first.removeAttribute = (name: string) => {
      if (name === AUTOLOADER_PENDING_ATTRIBUTE) throw firstError;
      win.Element.prototype.removeAttribute.call(first, name);
    };
    second.removeAttribute = (name: string) => {
      if (name === AUTOLOADER_PENDING_ATTRIBUTE) throw secondError;
      win.Element.prototype.removeAttribute.call(second, name);
    };
    doc.body.append(first, second, third);

    const started = start(doc);
    expect(first.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(true);
    expect(second.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(true);
    expect(third.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(true);
    // Loaders run on a microtask (a synchronous throw becomes a rejection), so the card load is
    // only in flight once the override has been called.
    await waitUntil(() => cardLoadStarted, 'the lr-card loader starts');

    let stopError: unknown;
    try {
      stop();
    } catch (error) {
      stopError = error;
    }
    expect(stopError).to.equal(firstError);
    expect(third.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(false);
    resolveCard(class extends win.HTMLElement {});
    await started;

    // Part 2: executeDiscoveryBatch preserves primary cleanup error while draining healthy siblings.
    const batchFrame = await fixture<HTMLIFrameElement>(html`<iframe title="Batch drain"></iframe>`);
    const batchDoc = batchFrame.contentDocument!;
    const batchWin = batchDoc.defaultView!;
    override('lr-badge', async () => class extends batchWin.HTMLElement {});
    const batchA = batchDoc.createElement('lr-badge');
    const batchB = batchDoc.createElement('lr-badge');
    const batchC = batchDoc.createElement('lr-badge');
    const errA = new Error('batchA removeAttribute');
    const errB = new Error('batchB removeAttribute');
    batchA.removeAttribute = (name: string) => {
      if (name === AUTOLOADER_PENDING_ATTRIBUTE) throw errA;
      batchWin.Element.prototype.removeAttribute.call(batchA, name);
    };
    batchB.removeAttribute = (name: string) => {
      if (name === AUTOLOADER_PENDING_ATTRIBUTE) throw errB;
      batchWin.Element.prototype.removeAttribute.call(batchB, name);
    };
    batchDoc.body.append(batchA, batchB, batchC);
    let batchError: unknown;
    try {
      await discover(batchDoc, { maxConcurrency: 1 });
    } catch (error) {
      batchError = error;
    }
    expect(batchError).to.equal(errA);
    expect(batchC.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(false);

    // Part 3: prepareDiscoveryBatch rolls back earlier claims when setAttribute throws.
    const markFrame = await fixture<HTMLIFrameElement>(html`<iframe title="Mark rollback"></iframe>`);
    const markDoc = markFrame.contentDocument!;
    const markWin = markDoc.defaultView!;
    override('lr-badge', async () => class extends markWin.HTMLElement {});
    const healthy = markDoc.createElement('lr-badge');
    const hostile = markDoc.createElement('lr-badge');
    const setFailure = new Error('setAttribute blocked');
    hostile.setAttribute = (name: string, value: string) => {
      if (name === AUTOLOADER_PENDING_ATTRIBUTE) throw setFailure;
      markWin.Element.prototype.setAttribute.call(hostile, name, value);
    };
    markDoc.body.append(healthy, hostile);
    let markError: unknown;
    try {
      await discover(markDoc);
    } catch (error) {
      markError = error;
    }
    expect(markError).to.equal(setFailure);
    expect(healthy.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(false);
    expect(hostile.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(false);

    Reflect.deleteProperty(hostile, 'setAttribute');
    expect(await discover(markDoc)).to.deep.equal(['lr-badge']);
    expect(healthy.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(false);
    expect(hostile.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(false);

    // Part 4: queueObservedDiscovery rolls back earlier claims if setAttribute throws on a later added root.
    const obsFrame = await fixture<HTMLIFrameElement>(html`<iframe title="Observed rollback"></iframe>`);
    const obsDoc = obsFrame.contentDocument!;
    const obsWin = obsDoc.defaultView!;
    override('lr-badge', async () => class extends obsWin.HTMLElement {});
    await start(obsDoc);
    const obsHealthy = obsDoc.createElement('lr-badge');
    const obsHostile = obsDoc.createElement('lr-badge');
    obsHostile.setAttribute = (name: string, value: string) => {
      if (name === AUTOLOADER_PENDING_ATTRIBUTE) throw setFailure;
      obsWin.Element.prototype.setAttribute.call(obsHostile, name, value);
    };
    obsDoc.body.append(obsHealthy, obsHostile);
    await aTimeout(0);
    expect(obsHealthy.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(false);
    expect(obsHostile.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(false);
    Reflect.deleteProperty(obsHostile, 'setAttribute');
    obsDoc.body.append(obsDoc.createElement('lr-badge'));
    await obsWin.customElements.whenDefined('lr-badge');
    expect(typeof obsWin.customElements.get('lr-badge')).to.equal('function');
  });

  it('memoizes observer ancestry walks across sibling adds and skips unnecessary work on removal-only mutations', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Observer work budget"></iframe>`);
    const doc = frame.contentDocument!;
    const win = doc.defaultView!;
    override('lr-badge', async () => class extends win.HTMLElement {});

    let container: HTMLElement = doc.body;
    for (let depth = 0; depth < 15; depth += 1) {
      const next = doc.createElement('div');
      container.append(next);
      container = next;
    }
    const shadowHost = doc.createElement('section');
    shadowHost.attachShadow({ mode: 'open' });
    container.append(shadowHost);

    const traversalErrors: string[] = [];
    doc.addEventListener('lr-autoload-traversal-error', (event) => {
      traversalErrors.push((event as CustomEvent<{ limit: string }>).detail.limit);
    });

    await start(doc, { events: true, maxWork: 200 });

    // 30 sibling spans + 1 badge added under depth ~17 would exceed maxWork (200) without ancestry memoization.
    const spans = Array.from({ length: 30 }, () => doc.createElement('span'));
    const badge = doc.createElement('lr-badge');
    container.append(...spans, badge);
    await win.customElements.whenDefined('lr-badge');
    expect(traversalErrors).to.deep.equal([]);

    // Text-node removals do not trigger shadow-root pruning or target reachability walks.
    const texts = Array.from({ length: 30 }, (_, index) => doc.createTextNode(`t${index}`));
    container.append(...texts);
    await aTimeout(0);
    for (const text of texts) text.remove();
    await aTimeout(0);
    expect(traversalErrors).to.deep.equal([]);

    // 30 element removals under depth ~17 skip target reachability checks for removal-only records.
    for (const span of spans) span.remove();
    await aTimeout(0);
    expect(traversalErrors).to.deep.equal([]);
  });
}
