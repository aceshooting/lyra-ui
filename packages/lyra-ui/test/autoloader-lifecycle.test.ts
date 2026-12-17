import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { AUTOLOADER_PENDING_ATTRIBUTE, discover, start, stop } from '../src/autoloader.js';
import { ObservedButton, constructorForTag, createScopedRegistry, override } from './autoloader-fixtures.js';

export function registerAutoloaderLifecycleTests(): void {
  it('releases markers owned by a replacement started during marker removal', async () => {
    const root = await fixture<HTMLElement>(html`<section></section>`);
    const button = new ObservedButton();
    root.append(button);
    const first = start(root);
    let replacement: ReturnType<typeof start> | undefined;
    button.onRemoveMarker = () => {
      button.onRemoveMarker = undefined;
      replacement = start(root);
    };
    stop();
    expect(button.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(true);
    await Promise.all([first, replacement, button.updateComplete]);
    expect(button.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(false);
    stop();
    expect(button.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(false);
  });

  it('keeps a watcher installed from marker removal while another start is stopping its predecessor', async () => {
    const root = await fixture<HTMLElement>(html`<section></section>`);
    const other = await fixture<HTMLElement>(html`<section></section>`);
    const original = new ObservedButton();
    const replacementButton = new ObservedButton();
    root.append(original);
    other.append(replacementButton);
    const first = start(root);
    let replacement: ReturnType<typeof start> | undefined;
    original.onRemoveMarker = () => {
      original.onRemoveMarker = undefined;
      replacement = start(other);
    };
    const superseded = start(root);
    expect(original.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(false);
    expect(replacementButton.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(true);
    stop();
    expect(replacementButton.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(false);
    await Promise.all([first, superseded, replacement]);
  });

  it('clears a predefined element marker when stopped before its first update settles', async () => {
    const tag = 'lr-color-picker';
    const host = await fixture<HTMLElement>(html`<section></section>`);
    const shadow = host.attachShadow({ mode: 'open' });
    const registry = createScopedRegistry();
    let resolveUpdate!: () => void;
    const updateComplete = new Promise<void>((resolve) => {
      resolveUpdate = resolve;
    });
    let updateRead = false;
    const element = document.createElement(tag);
    Object.defineProperty(element, 'updateComplete', {
      configurable: true,
      get() {
        updateRead = true;
        return updateComplete;
      },
    });
    Object.defineProperty(shadow, 'customElementRegistry', {
      configurable: true,
      value: registry,
    });
    registry.define(tag, constructorForTag());
    shadow.append(element);

    try {
      const started = start(host);
      expect(element.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(true);
      for (let attempts = 0; attempts < 10 && !updateRead; attempts += 1) await aTimeout(0);
      expect(updateRead).to.equal(true);

      stop();
      expect(element.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(false);
      resolveUpdate();
      await started;
      expect(element.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(false);
    } finally {
      resolveUpdate();
      delete (shadow as unknown as Record<string, unknown>)['customElementRegistry'];
      host.remove();
    }
  });

  it('emits autoload events from a detached explicitly registered document', async () => {
    const tag = 'lr-menu';
    override(tag, async () => constructorForTag());
    const detachedDocument = document.implementation.createHTMLDocument('autoloader-events');
    const registry = createScopedRegistry();
    Object.defineProperty(detachedDocument, 'customElements', {
      configurable: true,
      value: registry,
    });
    detachedDocument.body.append(detachedDocument.createElement(tag));
    const loadedEvent = oneEvent(detachedDocument, 'lr-autoload-loaded');

    try {
      expect(await discover(detachedDocument, { events: true })).to.deep.equal([tag]);
      const event = (await loadedEvent) as CustomEvent<{ tag: string }>;
      expect(event instanceof CustomEvent).to.equal(true);
      expect(event.detail.tag).to.equal(tag);
      expect(typeof registry.get(tag)).to.equal('function');
    } finally {
      delete (detachedDocument as unknown as Record<string, unknown>)['customElements'];
    }
  });

  it('invalidates a pending generation on stop and lets a restart define the tag', async () => {
    const tag = 'lr-relative-time';
    let resolve!: (constructor: CustomElementConstructor) => void;
    const module = new Promise<CustomElementConstructor>((done) => {
      resolve = done;
    });
    override(tag, () => module);
    const root = await fixture<HTMLElement>(html`<div><lr-relative-time></lr-relative-time></div>`);
    const element = root.querySelector(tag)!;

    const firstStart = start(root);
    expect(element.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(true);
    stop();
    expect(element.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(false);
    resolve(constructorForTag());
    await firstStart;
    expect(customElements.get(tag)).to.equal(undefined);

    override(tag, async () => constructorForTag());
    await start(root);
    expect(customElements.get(tag)).to.be.a('function');
  });

  it('retries a rejected import without creating duplicate in-flight loads', async () => {
    const tag = 'lr-rating';
    let calls = 0;
    const failure = new Error('synthetic import failure');
    override(tag, async () => {
      calls += 1;
      throw failure;
    });
    const root = await fixture<HTMLElement>(html`<div><lr-rating></lr-rating></div>`);

    const first = discover(root);
    const concurrent = discover(root);
    for (const pending of [first, concurrent]) {
      try {
        await pending;
        expect.fail('the synthetic import should reject');
      } catch (error) {
        expect(error).to.equal(failure);
      }
    }
    expect(calls).to.equal(1);
    expect(root.querySelector(tag)!.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(false);

    override(tag, async () => {
      calls += 1;
      return constructorForTag();
    });
    await discover(root);
    expect(calls).to.equal(2);
    expect(customElements.get(tag)).to.be.a('function');
  });

  it('skips loading a queued tag that the application defined while an earlier import was pending', async () => {
    const first = 'lr-budget-meter';
    const second = 'lr-branch-picker';
    let releaseFirst!: (constructor: CustomElementConstructor) => void;
    let secondLoads = 0;
    override(first, () => new Promise<CustomElementConstructor>((resolve) => { releaseFirst = resolve; }));
    override(second, async () => { secondLoads += 1; return constructorForTag(); });
    const host = await fixture<HTMLElement>(html`<section></section>`);
    const shadow = host.attachShadow({ mode: 'open' });
    const registry = createScopedRegistry();
    Object.defineProperty(shadow, 'customElementRegistry', { configurable: true, value: registry });
    shadow.append(document.createElement(first), document.createElement(second));
    try {
      // One worker: the second tag's definition waits behind the first import.
      const pending = discover(host, { maxConcurrency: 1 });
      await waitUntil(() => releaseFirst !== undefined);
      const appDefined = constructorForTag();
      registry.define(second, appDefined);
      releaseFirst(constructorForTag());
      const loaded = await pending;
      expect(loaded).to.include(first);
      expect(loaded).to.not.include(second);
      expect(secondLoads).to.equal(0);
      expect(registry.get(second) === appDefined).to.equal(true);
      expect(shadow.querySelector(second)!.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(false);
    } finally {
      delete (shadow as unknown as Record<string, unknown>)['customElementRegistry'];
    }
  });

  it('never starts a queued definition after stop() and clears its pending marker', async () => {
    const first = 'lr-budget-meter';
    const second = 'lr-branch-picker';
    let releaseFirst!: (constructor: CustomElementConstructor) => void;
    let secondLoads = 0;
    override(first, () => new Promise<CustomElementConstructor>((resolve) => { releaseFirst = resolve; }));
    override(second, async () => { secondLoads += 1; return constructorForTag(); });
    const host = await fixture<HTMLElement>(html`<section></section>`);
    const shadow = host.attachShadow({ mode: 'open' });
    const registry = createScopedRegistry();
    Object.defineProperty(shadow, 'customElementRegistry', { configurable: true, value: registry });
    shadow.append(document.createElement(first), document.createElement(second));
    try {
      const pending = start(host, { maxConcurrency: 1 });
      await waitUntil(() => releaseFirst !== undefined);
      expect(shadow.querySelector(second)!.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(true);
      stop();
      releaseFirst(constructorForTag());
      expect(await pending).to.deep.equal([]);
      expect(secondLoads).to.equal(0);
      expect(registry.get(second)).to.equal(undefined);
      for (const tag of [first, second]) {
        expect(shadow.querySelector(tag)!.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE), tag).to.equal(false);
      }
    } finally {
      delete (shadow as unknown as Record<string, unknown>)['customElementRegistry'];
    }
  });

  it('propagates only the first of several concurrent definition failures', async () => {
    const tagA = 'lr-rating';
    const tagB = 'lr-card';
    const errorA = new Error('first concurrent failure');
    const errorB = new Error('second concurrent failure');
    override(tagA, async () => {
      throw errorA;
    });
    override(tagB, async () => {
      throw errorB;
    });
    const host = await fixture<HTMLElement>(html`<section></section>`);
    const shadow = host.attachShadow({ mode: 'open' });
    const registry = createScopedRegistry();
    Object.defineProperty(shadow, 'customElementRegistry', {
      configurable: true,
      value: registry,
    });
    shadow.append(document.createElement(tagA), document.createElement(tagB));

    try {
      let error: unknown;
      try {
        await discover(host);
      } catch (caught) {
        error = caught;
      }
      expect(error === errorA || error === errorB).to.equal(true);
      expect(typeof registry.get(tagA)).to.equal('undefined');
      expect(typeof registry.get(tagB)).to.equal('undefined');
    } finally {
      delete (shadow as unknown as Record<string, unknown>)['customElementRegistry'];
    }
  });

  it('rejects when a loader throws undefined', async () => {
    const tag = 'lr-rating';
    override(tag, async () => {
      throw undefined;
    });
    const host = await fixture<HTMLElement>(html`<section></section>`);
    const shadow = host.attachShadow({ mode: 'open' });
    const registry = createScopedRegistry();
    Object.defineProperty(shadow, 'customElementRegistry', {
      configurable: true,
      value: registry,
    });
    const element = document.createElement(tag);
    shadow.append(element);

    try {
      let rejected = false;
      try {
        await discover(host);
      } catch (error) {
        rejected = true;
        expect(error).to.equal(undefined);
      }
      expect(rejected).to.equal(true);
      expect(element.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(false);
    } finally {
      delete (shadow as unknown as Record<string, unknown>)['customElementRegistry'];
    }
  });

  it('finishes valid siblings and their rendered shadow content when another import fails', async () => {
    const failedTag = 'lr-rating';
    const validTag = 'lr-card';
    const childTag = 'lr-badge';
    const failure = new Error('synthetic sibling import failure');
    override(failedTag, async () => {
      throw failure;
    });
    override(validTag, async () => constructorForTag());
    override(childTag, async () => constructorForTag());
    const host = await fixture<HTMLElement>(html`<section></section>`);
    const shadow = host.attachShadow({ mode: 'open' });
    const registry = createScopedRegistry();
    Object.defineProperty(shadow, 'customElementRegistry', {
      configurable: true,
      value: registry,
    });
    const failed = document.createElement(failedTag);
    const valid = document.createElement(validTag);
    Object.defineProperty(valid, 'updateComplete', {
      configurable: true,
      value: Promise.resolve().then(() => {
        const rendered = valid.attachShadow({ mode: 'open' });
        Object.defineProperty(rendered, 'customElementRegistry', {
          configurable: true,
          value: registry,
        });
        rendered.append(document.createElement(childTag));
      }),
    });
    shadow.append(failed, valid);

    try {
      let error: unknown;
      try {
        await discover(host);
      } catch (caught) {
        error = caught;
      }
      expect(error).to.equal(failure);
      expect(typeof registry.get(failedTag)).to.equal('undefined');
      expect(typeof registry.get(validTag)).to.equal('function');
      expect(typeof registry.get(childTag)).to.equal('function');
      expect(failed.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(false);
      expect(valid.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(false);
    } finally {
      delete (shadow as unknown as Record<string, unknown>)['customElementRegistry'];
      const rendered = valid.shadowRoot;
      if (rendered) delete (rendered as unknown as Record<string, unknown>)['customElementRegistry'];
    }
  });

  it('clears a failed import marker without waiting for a valid sibling render', async () => {
    const failedTag = 'lr-rating';
    const validTag = 'lr-card';
    const failure = new Error('synthetic sibling import failure');
    override(failedTag, async () => {
      throw failure;
    });
    const host = await fixture<HTMLElement>(html`<section></section>`);
    const shadow = host.attachShadow({ mode: 'open' });
    const registry = createScopedRegistry();
    registry.define(validTag, constructorForTag());
    Object.defineProperty(shadow, 'customElementRegistry', {
      configurable: true,
      value: registry,
    });
    const failed = document.createElement(failedTag);
    const valid = document.createElement(validTag);
    let resolveValid!: () => void;
    Object.defineProperty(valid, 'updateComplete', {
      configurable: true,
      value: new Promise<void>((resolve) => {
        resolveValid = resolve;
      }),
    });
    shadow.append(failed, valid);

    try {
      const importError = oneEvent(host, 'lr-autoload-error');
      const pending = discover(host, { events: true });
      await importError;
      await aTimeout(0);
      expect(failed.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(false);
      expect(valid.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(true);

      resolveValid();
      let error: unknown;
      try {
        await pending;
      } catch (caught) {
        error = caught;
      }
      expect(error).to.equal(failure);
      expect(valid.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(false);
    } finally {
      resolveValid();
      delete (shadow as unknown as Record<string, unknown>)['customElementRegistry'];
    }
  });

  it('fails soft for a hostile first-update getter while finishing a valid sibling', async () => {
    const hostileTag = 'lr-rating';
    const validTag = 'lr-card';
    const host = await fixture<HTMLElement>(html`<section></section>`);
    const shadow = host.attachShadow({ mode: 'open' });
    const registry = createScopedRegistry();
    registry.define(hostileTag, constructorForTag());
    registry.define(validTag, constructorForTag());
    Object.defineProperty(shadow, 'customElementRegistry', {
      configurable: true,
      value: registry,
    });
    const hostile = document.createElement(hostileTag);
    Object.defineProperty(hostile, 'updateComplete', {
      configurable: true,
      get(): never {
        throw new Error('hostile updateComplete');
      },
    });
    let validUpdateReads = 0;
    const valid = document.createElement(validTag);
    Object.defineProperty(valid, 'updateComplete', {
      configurable: true,
      get() {
        validUpdateReads += 1;
        return Promise.resolve();
      },
    });
    shadow.append(hostile, valid);

    try {
      await discover(host);
      expect(validUpdateReads).to.equal(1);
      expect(hostile.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(false);
      expect(valid.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(false);
    } finally {
      delete (shadow as unknown as Record<string, unknown>)['customElementRegistry'];
    }
  });

  it('serializes overlapping observer batches without clearing a later first-update marker', async () => {
    const tag = 'lr-rating';
    const host = await fixture<HTMLElement>(html`<section></section>`);
    const shadow = host.attachShadow({ mode: 'open' });
    const registry = createScopedRegistry();
    registry.define(tag, constructorForTag());
    Object.defineProperty(shadow, 'customElementRegistry', {
      configurable: true,
      value: registry,
    });
    const resolvers: Array<() => void> = [];
    const element = document.createElement(tag);
    Object.defineProperty(element, 'updateComplete', {
      configurable: true,
      get() {
        return new Promise<void>((resolve) => resolvers.push(resolve));
      },
    });

    try {
      await start(host);
      shadow.append(element);
      await aTimeout(0);
      expect(resolvers.length).to.equal(1);
      element.remove();
      shadow.append(element);
      await aTimeout(0);
      expect(resolvers.length).to.equal(1);

      resolvers[0]!();
      await aTimeout(0);
      await aTimeout(0);
      expect(resolvers.length).to.equal(2);
      expect(element.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(true);

      resolvers[1]!();
      await aTimeout(0);
      expect(element.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(false);
    } finally {
      for (const resolve of resolvers) resolve();
      delete (shadow as unknown as Record<string, unknown>)['customElementRegistry'];
    }
  });

  it('retains the first-update marker across concurrent discovery contexts', async () => {
    const tag = 'lr-rating';
    const host = await fixture<HTMLElement>(html`<section></section>`);
    const shadow = host.attachShadow({ mode: 'open' });
    const registry = createScopedRegistry();
    registry.define(tag, constructorForTag());
    Object.defineProperty(shadow, 'customElementRegistry', {
      configurable: true,
      value: registry,
    });
    const resolvers: Array<() => void> = [];
    const element = document.createElement(tag);
    Object.defineProperty(element, 'updateComplete', {
      configurable: true,
      get() {
        return new Promise<void>((resolve) => resolvers.push(resolve));
      },
    });

    try {
      await start(host);
      shadow.append(element);
      for (let attempts = 0; attempts < 10 && resolvers.length < 1; attempts += 1) await aTimeout(0);
      expect(resolvers.length).to.equal(1);

      const explicitDiscovery = discover(host);
      for (let attempts = 0; attempts < 10 && resolvers.length < 2; attempts += 1) await aTimeout(0);
      expect(resolvers.length).to.equal(2);
      expect(element.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(true);

      resolvers[0]!();
      await aTimeout(0);
      expect(element.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(true);

      resolvers[1]!();
      await explicitDiscovery;
      await aTimeout(0);
      expect(element.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(false);
    } finally {
      for (const resolve of resolvers) resolve();
      delete (shadow as unknown as Record<string, unknown>)['customElementRegistry'];
    }
  });

  it('preserves rendered depth when first-update shadow content is discovered', async () => {
    const tag = 'lr-rating';
    const element = document.createElement(tag);
    const registry = createScopedRegistry();
    registry.define(tag, constructorForTag());
    Object.defineProperty(element, 'customElementRegistry', {
      configurable: true,
      value: registry,
    });
    Object.defineProperty(element, 'updateComplete', {
      configurable: true,
      value: Promise.resolve().then(() => element.attachShadow({ mode: 'open' })),
    });

    try {
      let error: unknown;
      try {
        await discover(element, { maxDepth: 0 });
      } catch (caught) {
        error = caught;
      }
      expect(error instanceof Error).to.equal(true);
      expect((error as Error).message).to.include('maxDepth');
    } finally {
      delete (element as unknown as Record<string, unknown>)['customElementRegistry'];
    }
  });

  it('retries an observer-driven failure on the next insertion', async () => {
    const tag = 'lr-divider';
    let calls = 0;
    override(tag, async () => {
      calls += 1;
      if (calls === 1) throw new Error('synthetic first observer failure');
      return constructorForTag();
    });
    const root = await fixture<HTMLElement>(html`<div></div>`);
    await start(root, { events: true });

    const errorEvent = oneEvent(root, 'lr-autoload-error');
    root.append(document.createElement(tag));
    const error = (await errorEvent) as CustomEvent<{ tag: string }>;
    expect(error.detail.tag).to.equal(tag);
    await aTimeout(0);

    root.append(document.createElement(tag));
    await customElements.whenDefined(tag);
    expect(calls).to.equal(2);
    expect(customElements.get(tag)).to.be.a('function');
  });

  it('emits opt-in prefixed preload, loaded, and error events', async () => {
    const loadedTag = 'lr-resize-observer';
    const failedTag = 'lr-copy-button';
    const events: string[] = [];
    override(loadedTag, async () => constructorForTag());
    override(failedTag, async () => {
      throw new Error('synthetic event failure');
    });
    const loadedRoot = await fixture<HTMLElement>(html`<div><lr-resize-observer></lr-resize-observer></div>`);
    loadedRoot.addEventListener('lr-autoload-preload', () => events.push('preload'));
    loadedRoot.addEventListener('lr-autoload-loaded', () => events.push('loaded'));
    await discover(loadedRoot, { events: true });
    expect(events.join(',')).to.equal('preload,loaded');

    const failedRoot = await fixture<HTMLElement>(html`<div><lr-copy-button></lr-copy-button></div>`);
    let detail: { tag?: string; error?: unknown } | undefined;
    failedRoot.addEventListener('lr-autoload-error', (event) => {
      detail = (event as CustomEvent<{ tag: string; error: unknown }>).detail;
    });
    try {
      await discover(failedRoot, { events: true });
    } catch {
      // Asserted through the event detail below.
    }
    expect(detail?.tag).to.equal(failedTag);
    expect(detail?.error).to.be.an('error');
  });
}
