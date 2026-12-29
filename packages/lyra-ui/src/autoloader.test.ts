import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { AUTOLOADER_PENDING_ATTRIBUTE, discover, start, stop } from './autoloader.js';
import { LyraAutoloadLoadedEvent } from './event-classes.js';
import { LyraEvent } from './internal/lyra-event.js';
import { setAutoloaderDefinitionChildrenForTesting } from './internal/autoloader-loaders.js';
import { INDEPENDENT_WATCH, installAutoloaderIntegrations } from './internal/autoloader-integrations.js';
import {
  ObservedButton,
  constructorForTag,
  createScopedRegistry,
  installAutoloaderTestHooks,
  override,
} from '../test/autoloader-fixtures.js';
import { registerAutoloaderDiscoveryPolicyTests } from '../test/autoloader-discovery-policy.test.js';
import { registerAutoloaderIntegrationFailureTests } from '../test/autoloader-integration-failures.test.js';
import { registerAutoloaderLifecycleTests } from '../test/autoloader-lifecycle.test.js';
import { registerAutoloaderObserverTests } from '../test/autoloader-observer.test.js';

customElements.define('lr-button', ObservedButton);
installAutoloaderTestHooks();

function finishFirstUpdate(element: HTMLElement): void {
  const finishUpdate = Reflect.get(element, 'finishUpdate');
  if (typeof finishUpdate !== 'function') throw new Error('Expected a finishUpdate() test hook');
  Reflect.apply(finishUpdate, element, []);
}

describe('autoloader', () => {
  it('loads an existing tag through its generated literal class-module import', async () => {
    const root = await fixture<HTMLElement>(html`<div><lr-badge>Ready</lr-badge></div>`);
    const loaded = await discover(root);

    expect(loaded).to.include('lr-badge');
    expect(customElements.get('lr-badge')).to.be.a('function');
    expect(root.querySelector('lr-badge')!.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(false);
  });

  it('marks a tag while its import is pending and clears the FOUCE marker after definition', async () => {
    const tag = 'lr-progress-ring';
    let resolve!: (constructor: CustomElementConstructor) => void;
    const module = new Promise<CustomElementConstructor>((done) => {
      resolve = done;
    });
    override(tag, () => module);
    const root = await fixture<HTMLElement>(html`<div><lr-progress-ring></lr-progress-ring></div>`);
    const element = root.querySelector(tag)!;

    const discovered = discover(root);
    expect(element.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(true);
    resolve(constructorForTag());
    await discovered;

    expect(customElements.get(tag)).to.be.a('function');
    expect(element.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(false);
  });

  it('keeps the FOUCE marker through the first render and emits loaded after definition', async () => {
    const tag = 'lr-kbd';
    let resolveUpdate!: () => void;
    const updateComplete = new Promise<void>((resolve) => {
      resolveUpdate = resolve;
    });
    override(
      tag,
      async () =>
        class extends HTMLElement {
          readonly updateComplete = updateComplete;
        },
    );
    const root = await fixture<HTMLElement>(html`<div><lr-kbd></lr-kbd></div>`);
    const element = root.querySelector(tag)!;
    const events: string[] = [];
    root.addEventListener('lr-autoload-preload', () => events.push('preload'));
    root.addEventListener('lr-autoload-loaded', () => events.push('loaded'));

    const loadedEvent = oneEvent(root, 'lr-autoload-loaded');
    const pending = discover(root, { events: true });
    await customElements.whenDefined(tag);
    await loadedEvent;
    expect(events.join(',')).to.equal('preload,loaded');
    expect(element.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(true);

    resolveUpdate();
    await pending;
    expect(element.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(false);
  });

  it('tracks each insertion through its own first update when a definition load is shared', async () => {
    const tag = 'lr-live-region';
    let resolveConstructor!: (constructor: CustomElementConstructor) => void;
    const constructor = new Promise<CustomElementConstructor>((resolve) => {
      resolveConstructor = resolve;
    });
    override(tag, () => constructor);
    const root = await fixture<HTMLElement>(html`<div></div>`);
    await start(root);

    const first = document.createElement(tag);
    root.append(first);
    await aTimeout(0);
    const second = document.createElement(tag);
    root.append(second);
    await aTimeout(0);
    expect(first.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(true);
    expect(second.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(true);

    resolveConstructor(
      class extends HTMLElement {
        private resolveUpdate!: () => void;
        readonly updateComplete = new Promise<void>((resolve) => {
          this.resolveUpdate = resolve;
        });

        finishUpdate(): void {
          this.resolveUpdate();
        }
      },
    );
    await customElements.whenDefined(tag);

    finishFirstUpdate(first);
    await aTimeout(0);
    expect(first.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(false);
    expect(second.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(true);

    finishFirstUpdate(second);
    await aTimeout(0);
    expect(second.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(false);
  });

  it('discovers delayed shadow content from an instance inserted after its host was defined', async () => {
    const hostTag = 'lr-stat';
    const childTag = 'lr-poll-status';
    let childLoads = 0;
    override(childTag, async () => {
      childLoads += 1;
      return constructorForTag();
    });
    customElements.define(
      hostTag,
      class extends HTMLElement {
        private resolveUpdate!: () => void;
        readonly updateComplete = new Promise<void>((resolve) => {
          this.resolveUpdate = resolve;
        });

        finishUpdate(): void {
          const shadow = this.attachShadow({ mode: 'open' });
          shadow.append(document.createElement(childTag));
          this.resolveUpdate();
        }
      },
    );
    const root = await fixture<HTMLElement>(html`<div></div>`);
    await start(root);

    const host = document.createElement(hostTag);
    root.append(host);
    await aTimeout(0);
    expect(host.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(true);

    finishFirstUpdate(host);
    await aTimeout(0);
    await aTimeout(0);
    expect(childLoads).to.equal(1);
    expect(customElements.get(childTag)).to.be.a('function');
    expect(host.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(false);
  });

  it('observes dynamically inserted tags and ignores insertions after stop()', async () => {
    const dynamicTag = 'lr-breadcrumb';
    const stoppedTag = 'lr-breadcrumb-item';
    override(dynamicTag, async () => constructorForTag());
    override(stoppedTag, async () => constructorForTag());
    const root = await fixture<HTMLElement>(html`<div></div>`);

    await start(root);
    root.append(document.createElement(dynamicTag));
    await customElements.whenDefined(dynamicTag);
    expect(customElements.get(dynamicTag)).to.be.a('function');

    stop();
    root.append(document.createElement(stoppedTag));
    await aTimeout(0);
    expect(customElements.get(stoppedTag)).to.equal(undefined);
  });

  it('discovers a Turbo-style replacement subtree and can restart after stop()', async () => {
    const replacementTag = 'lr-card';
    const restartTag = 'lr-callout';
    override(replacementTag, async () => constructorForTag());
    override(restartTag, async () => constructorForTag());
    const root = await fixture<HTMLElement>(html`<main><p>old body</p></main>`);

    await start(root);
    const replacement = document.createElement('section');
    replacement.append(document.createElement(replacementTag));
    root.replaceChildren(replacement);
    await customElements.whenDefined(replacementTag);
    expect(customElements.get(replacementTag)).to.be.a('function');

    stop();
    await start(root);
    root.append(document.createElement(restartTag));
    await customElements.whenDefined(restartTag);
    expect(customElements.get(restartTag)).to.be.a('function');
  });

  it('observes caller-owned open shadow roots without escaping the caller subtree', async () => {
    const shadowTag = 'lr-skeleton';
    const outsideTag = 'lr-spinner';
    override(shadowTag, async () => constructorForTag());
    override(outsideTag, async () => constructorForTag());
    const root = await fixture<HTMLElement>(html`<div><section></section></div>`);
    const shadow = root.querySelector('section')!.attachShadow({ mode: 'open' });
    shadow.append(document.createElement(shadowTag));

    const outside = document.createElement(outsideTag);
    document.body.append(outside);
    try {
      await start(root);
      await customElements.whenDefined(shadowTag);
      await aTimeout(0);
      expect(customElements.get(shadowTag)).to.be.a('function');
      expect(customElements.get(outsideTag)).to.equal(undefined);
    } finally {
      outside.remove();
    }
  });

  it('stops observing an open shadow root after its host leaves the caller subtree', async () => {
    const tag = 'lr-agent-eval-dashboard';
    let loads = 0;
    let loadedEvents = 0;
    override(tag, async () => {
      loads += 1;
      return constructorForTag();
    });
    const root = await fixture<HTMLElement>(html`<div><section></section></div>`);
    const host = root.querySelector('section')!;
    const shadow = host.attachShadow({ mode: 'open' });
    const registry = createScopedRegistry();
    Object.defineProperty(shadow, 'customElementRegistry', {
      configurable: true,
      value: registry,
    });
    root.addEventListener('lr-autoload-loaded', () => {
      loadedEvents += 1;
    });

    try {
      await start(root, { events: true });
      host.remove();
      await aTimeout(0);

      shadow.append(document.createElement(tag));
      await aTimeout(0);
      expect(loads).to.equal(0);
      expect(loadedEvents).to.equal(0);
      expect(typeof registry.get(tag)).to.equal('undefined');

      root.append(host);
      await registry.whenDefined(tag);
      await aTimeout(0);
      expect(loads).to.equal(1);
      expect(loadedEvents).to.equal(1);
    } finally {
      delete (shadow as unknown as Record<string, unknown>)['customElementRegistry'];
    }
  });

  it('leaves a queued subtree alone that has left the caller subtree, also for another document', async () => {
    const tag = 'lr-sparkline';
    let imports = 0;
    override(tag, async () => { imports += 1; return constructorForTag(); });
    const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Destination"></iframe>`);
    for (const [earlier, destination] of [
      ['lr-avatar-group', document.createElement('div')], ['lr-bar-list', frame.contentDocument!.body],
    ] as const) {
      let release!: () => void;
      const gate = new Promise<void>((resolve) => { release = resolve; });
      override(earlier, async () => { await gate; return constructorForTag(); });
      const root = await fixture<HTMLElement>(html`<div></div>`);
      await start(root);
      root.append(document.createElement(earlier));
      await aTimeout(0);
      // This section waits for the element before it, and leaves in the meantime.
      const section = document.createElement('section');
      section.append(document.createElement(tag));
      root.append(section);
      await aTimeout(0);
      destination.append(section);
      release();
      await aTimeout(40);
      expect(customElements.get(earlier) !== undefined).to.equal(true);
      expect(imports).to.equal(0);
      expect(section.firstElementChild!.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(false);
      stop();
    }
  });

  it('defines into the scoped registry associated with an open shadow root', async () => {
    const tag = 'lr-activity-feed';
    override(tag, async () => constructorForTag());
    const host = await fixture<HTMLElement>(html`<section></section>`);
    const shadow = host.attachShadow({ mode: 'open' });
    const registry = createScopedRegistry();
    Object.defineProperty(shadow, 'customElementRegistry', {
      configurable: true,
      value: registry,
    });
    shadow.append(document.createElement(tag));
    try {
      expect(await discover(host)).to.deep.equal([tag]);
      expect(typeof registry.get(tag)).to.equal('function');
      expect(customElements.get(tag)).to.equal(undefined);
    } finally {
      delete (shadow as unknown as Record<string, unknown>)['customElementRegistry'];
    }
  });

  it('defines the children a host composes before the host, as its registration entry does', async () => {
    const tag = 'lr-copy-button';
    const children = ['lr-icon-button', 'lr-tooltip'] as const;
    setAutoloaderDefinitionChildrenForTesting(true);
    for (const name of [tag, ...children] as const) override(name, async () => constructorForTag());
    const host = await fixture<HTMLElement>(html`<section></section>`);
    const shadow = host.attachShadow({ mode: 'open' });
    const registry = createScopedRegistry();
    const order: string[] = [];
    const define = registry.define.bind(registry);
    registry.define = (name, constructor) => {
      order.push(name);
      define(name, constructor);
    };
    Object.defineProperty(shadow, 'customElementRegistry', { configurable: true, value: registry });
    shadow.append(document.createElement(tag));
    try {
      expect(await discover(host)).to.deep.equal([tag]);
      expect(order.at(-1)).to.equal(tag);
      expect(order.slice(0, -1).sort()).to.deep.equal([...children]);
    } finally {
      delete (shadow as unknown as Record<string, unknown>)['customElementRegistry'];
    }
  });

  it('leaves out a composed child that the peer policy does not allow', async () => {
    const tag = 'lr-dashboard-grid';
    setAutoloaderDefinitionChildrenForTesting(true);
    for (const name of [
      tag, 'lr-badge', 'lr-button', 'lr-card', 'lr-empty', 'lr-markdown', 'lr-media-card', 'lr-result-card',
      'lr-result-field', 'lr-stat', 'lr-widget', 'lr-widget-renderer',
    ] as const) {
      override(name, async () => constructorForTag());
    }
    for (const [optionalPeers, expected] of [[[], false], [['dompurify', 'marked'], true]] as const) {
      const host = await fixture<HTMLElement>(html`<section></section>`);
      const shadow = host.attachShadow({ mode: 'open' });
      const registry = createScopedRegistry();
      Object.defineProperty(shadow, 'customElementRegistry', { configurable: true, value: registry });
      shadow.append(document.createElement(tag));
      await discover(host, { optionalPeers });
      for (const name of [tag, 'lr-widget-renderer']) expect(registry.get(name) !== undefined, name).to.equal(true);
      expect(registry.get('lr-markdown') !== undefined, 'lr-markdown').to.equal(expected);
    }
  });

  it('preserves application child registrations and defines the host after a child name conflict', async () => {
    const tag = 'lr-copy-button';
    setAutoloaderDefinitionChildrenForTesting(true);
    for (const name of [tag, 'lr-icon-button', 'lr-tooltip'] as const) {
      override(name, async () => constructorForTag());
    }
    const host = await fixture<HTMLElement>(html`<section></section>`);
    const shadow = host.attachShadow({ mode: 'open' });
    const registry = createScopedRegistry();
    const appButton = constructorForTag();
    registry.define('lr-icon-button', appButton);
    const define = registry.define.bind(registry);
    registry.define = (name, constructor) => {
      if (name === 'lr-tooltip') throw new DOMException('Constructor already registered', 'NotSupportedError');
      define(name, constructor);
    };
    Object.defineProperty(shadow, 'customElementRegistry', { configurable: true, value: registry });
    shadow.append(document.createElement(tag));

    expect(await discover(host)).to.deep.equal([tag]);
    expect(registry.get('lr-icon-button')).to.equal(appButton);
    expect(typeof registry.get(tag)).to.equal('function');
    expect(registry.get('lr-tooltip')).to.equal(undefined);
  });

  it('waits for a distribution component and discovers its rendered children in the owning document', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Component preview"></iframe>`);
    const doc = frame.contentDocument!;
    const win = doc.defaultView!;
    const companion = doc.createElement('lr-gen-view');
    doc.body.append(companion);
    let release!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    const loaded: string[] = [];
    override('lr-kbd', async () => class extends win.HTMLElement {});
    installAutoloaderIntegrations(doc, new Map([['lr-gen-view', { load: async () => {
      await pending;
      companion.attachShadow({ mode: 'open' }).append(doc.createElement('lr-kbd'));
      loaded.push('companion');
    } }]]));
    const scopedHost = doc.createElement('div');
    doc.body.append(scopedHost);
    const shadow = scopedHost.attachShadow({ mode: 'open' });
    Object.defineProperty(shadow, 'customElementRegistry', { configurable: true, value: createScopedRegistry() });
    const scoped = doc.createElement('lr-gen-view');
    shadow.append(scoped);

    const finished = discover(doc);
    expect(companion.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(true);
    expect(scoped.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(false);
    release();
    expect(await finished).to.deep.equal(['lr-kbd']);
    expect(loaded).to.deep.equal(['companion']);
    expect(typeof win.customElements.get('lr-kbd')).to.equal('function');
    expect(companion.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(false);
  });

  it('applies each scan\'s own optional peers to the integrations of a document', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Integration peers"></iframe>`);
    const doc = frame.contentDocument!;
    const loaded: string[] = [];
    const entry = (name: string, peer?: string) => [name, { peer, load: async () => { loaded.push(name); } }] as const;
    installAutoloaderIntegrations(doc, new Map([entry('lr-first', 'peer-a'), entry('lr-second', 'peer-b'), entry('lr-third')]), new Set(['peer-b']));
    const container = doc.createElement('div');
    container.append(doc.createElement('lr-first'), doc.createElement('lr-second'), doc.createElement('lr-third'));
    const scan = async (options?: Parameters<typeof discover>[1]) => {
      loaded.length = 0;
      await discover(container, options);
      return loaded.slice().sort();
    };
    expect(await scan(), 'a scan that names no peers uses the document default').to.deep.equal(['lr-second', 'lr-third']);
    expect(await scan({ optionalPeers: ['peer-a'] })).to.deep.equal(['lr-first', 'lr-third']);
    expect(await scan({ optionalPeers: [] })).to.deep.equal(['lr-third']);
    expect(await scan({ optionalPeers: 'all' })).to.deep.equal(['lr-first', 'lr-second', 'lr-third']);
  });

  for (const method of ['discover', 'start'] as const) for (const moment of ['before the scan', 'while a module loads'] as const) {
    it(`${method}() ends without a definition when its frame is removed ${moment}`, async () => {
      const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Removed"></iframe>`);
      const doc = frame.contentDocument!;
      const registry = frame.contentWindow!.customElements;
      doc.body.append(doc.createElement('lr-badge'));
      if (moment === 'before the scan') frame.remove();
      else doc.addEventListener('lr-autoload-preload', () => frame.remove());
      const scan = method === 'discover' ? discover(doc, { events: true }) : start(doc, { events: true });
      // wait-reason: only a scan that never ends reaches this limit.
      const answer = await Promise.race([scan, aTimeout(3000).then(() => 'pending')]);
      stop();
      expect(answer).to.deep.equal([]);
      expect(registry.get('lr-badge') === undefined).to.equal(true);
    });
  }

  it('runs an independent watch beside the one of the page, each with its own peers and end', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Two watches"></iframe>`);
    const doc = frame.contentDocument!;
    const loaded: string[] = [];
    installAutoloaderIntegrations(doc, new Map(['lr-first', 'lr-second', 'lr-third'].map((name) => [name, { peer: 'peer-a', load: async () => { loaded.push(name); } }])));
    const controller = new AbortController();
    const independent = { optionalPeers: ['peer-a'], [INDEPENDENT_WATCH]: controller.signal };
    await start(doc, independent);
    await start(doc, { optionalPeers: [] });
    doc.body.append(doc.createElement('lr-first'));
    await waitUntil(() => loaded.includes('lr-first'), 'the independent watch survives start()');
    stop();
    doc.body.append(doc.createElement('lr-second'));
    await waitUntil(() => loaded.includes('lr-second'), 'the independent watch survives stop()');
    await start(doc, { optionalPeers: ['peer-a'] });
    loaded.length = 0;
    controller.abort();
    doc.body.append(doc.createElement('lr-third'));
    await waitUntil(() => loaded.length > 0, 'the watch of the page survives the end of the other one');
    expect(loaded).to.deep.equal(['lr-third']);
    stop();
    expect(await start(doc, independent), 'an ended signal starts nothing').to.deep.equal([]);
  });

  it('dispatches events that the event classes recognise, and leaves SVG elements alone', async () => {
    const tag = 'lr-kbd';
    override(tag, async () => constructorForTag());
    const root = await fixture<HTMLElement>(html`<section></section>`);
    const shadow = root.attachShadow({ mode: 'open' });
    Object.defineProperty(shadow, 'customElementRegistry', { configurable: true, value: createScopedRegistry() });
    const foreign = document.createElementNS('http://www.w3.org/2000/svg', tag);
    shadow.append(foreign);
    expect(await discover(root, { events: true })).to.deep.equal([]);
    expect(foreign.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(false);
    shadow.append(document.createElement(tag));
    const loaded = oneEvent(root, 'lr-autoload-loaded');
    await discover(root, { events: true });
    const event = await loaded;
    expect([event instanceof LyraEvent, event instanceof LyraAutoloadLoadedEvent, event.bubbles, event.composed, event.cancelable]).to.deep.equal([true, true, true, true, false]);
  });

  it('does not import a composed child that the application registered already', async () => {
    const tag = 'lr-copy-button', loads: string[] = [];
    setAutoloaderDefinitionChildrenForTesting(true);
    for (const name of [tag, 'lr-icon-button', 'lr-tooltip'] as const) {
      override(name, async () => { loads.push(name); return constructorForTag(); });
    }
    const host = await fixture<HTMLElement>(html`<section></section>`);
    const shadow = host.attachShadow({ mode: 'open' });
    const registry = createScopedRegistry(), own = constructorForTag();
    registry.define('lr-tooltip', own);
    Object.defineProperty(shadow, 'customElementRegistry', { configurable: true, value: registry });
    shadow.append(document.createElement(tag));
    expect(await discover(host)).to.deep.equal([tag]);
    expect(loads.sort()).to.deep.equal([tag, 'lr-icon-button']);
    expect(registry.get('lr-tooltip')).to.equal(own);
  });

  it('still defines the host when one composed child fails to import', async () => {
    const tag = 'lr-copy-button';
    setAutoloaderDefinitionChildrenForTesting(true);
    override(tag, async () => constructorForTag());
    override('lr-icon-button', async () => constructorForTag());
    override('lr-tooltip', async () => {
      throw new Error('tooltip chunk unavailable');
    });
    const host = await fixture<HTMLElement>(html`<section></section>`);
    const shadow = host.attachShadow({ mode: 'open' });
    const registry = createScopedRegistry();
    Object.defineProperty(shadow, 'customElementRegistry', { configurable: true, value: registry });
    shadow.append(document.createElement(tag));
    try {
      expect(await discover(host)).to.deep.equal([tag]);
      expect(typeof registry.get(tag)).to.equal('function');
      expect(typeof registry.get('lr-icon-button')).to.equal('function');
      expect(registry.get('lr-tooltip')).to.equal(undefined);
    } finally {
      delete (shadow as unknown as Record<string, unknown>)['customElementRegistry'];
    }
  });

  it('leaves known tags in a detached document without a registry untouched', async () => {
    const tag = 'lr-pagination';
    let loads = 0;
    override(tag, async () => {
      loads += 1;
      return constructorForTag();
    });
    const detachedDocument = document.implementation.createHTMLDocument('autoloader-without-registry');
    const element = detachedDocument.createElement(tag);
    detachedDocument.body.append(element);

    expect(detachedDocument.defaultView).to.equal(null);
    expect(await discover(detachedDocument)).to.deep.equal([]);
    expect(loads).to.equal(0);
    expect(element.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(false);
  });

  registerAutoloaderLifecycleTests();
  registerAutoloaderDiscoveryPolicyTests();
  registerAutoloaderObserverTests();

  it('rejects roots whose querySelectorAll member is not callable', async () => {
    const invalidRoot = { querySelectorAll: true } as unknown as DocumentFragment;
    expect(await discover(invalidRoot)).to.deep.equal([]);
    expect(await start(invalidRoot)).to.deep.equal([]);
  });
});

it('defaults discovery to the ambient document when no root is given', async () => {
  const host = document.createElement('div');
  document.body.append(host);
  try {
    // No manifest tag is present, so this exercises the default-root path and returns an
    // empty result rather than defining anything.
    expect(await discover()).to.deep.equal([]);
  } finally {
    host.remove();
  }
});

it('makes default discovery safe in a document-less worker', async () => {
  const moduleUrl = new URL('./autoloader.ts', import.meta.url).href;
  const source = `
    const hasDocument = typeof document !== 'undefined';
    import(${JSON.stringify(moduleUrl)}).then(async ({ discover, start }) => {
      try {
        postMessage({ hasDocument, discovered: await discover(), started: await start() });
      } catch (error) {
        postMessage({
          hasDocument,
          errorName: error instanceof Error ? error.name : typeof error,
        });
      }
    }).catch((error) => {
      postMessage({
        hasDocument,
        importError: error instanceof Error ? error.message : String(error),
      });
    });
  `;
  const workerUrl = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
  const worker = new Worker(workerUrl);
  try {
    const result = await new Promise<{
      hasDocument: boolean;
      discovered?: string[];
      started?: string[];
      errorName?: string;
      importError?: string;
    }>((resolve, reject) => {
      worker.addEventListener('message', (event) => resolve(event.data), {
        once: true,
      });
      worker.addEventListener('error', () => reject(new Error('The document-less autoloader probe failed to run')), {
        once: true,
      });
    });
    expect(result.hasDocument).to.equal(false);
    expect(result.importError).to.equal(undefined);
    expect(result.errorName).to.equal(undefined);
    expect(result.discovered).to.deep.equal([]);
    expect(result.started).to.deep.equal([]);
  } finally {
    worker.terminate();
    URL.revokeObjectURL(workerUrl);
  }
});

describe('autoloader aliases', () => {
  it('startLoader and stopLoader are the start and stop functions themselves', async () => {
    const mod = await import('./autoloader.js');
    expect(mod.startLoader).to.equal(mod.start);
    expect(mod.stopLoader).to.equal(mod.stop);
  });
});

describe('autoloader integration failures', registerAutoloaderIntegrationFailureTests);
