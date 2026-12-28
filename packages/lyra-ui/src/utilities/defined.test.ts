import { expect, fixture, html } from '@open-wc/testing';
import { allDefined } from './defined.js';

describe('allDefined', () => {
  it('waits for a known tag at the root itself using the owning document registry', async () => {
    const root = await fixture<HTMLElement>(html`<lr-animation></lr-animation>`);
    let resolved = false;
    const pending = allDefined(root).then(() => {
      resolved = true;
    });
    await Promise.resolve();
    expect(resolved).to.equal(false);

    customElements.define('lr-animation', class extends HTMLElement {});
    await pending;
    expect(resolved).to.equal(true);
  });

  it('takes a form with fields named like node members for a root', async () => {
    const form = await fixture<HTMLElement>(html`<form><input name="nodeType"><input name="match"></form>`);
    await allDefined(form);
    form.append(document.createElement('lr-qr-code'));
    let resolved = false;
    const pending = allDefined(form).then(() => { resolved = true; });
    await Promise.resolve();
    expect(resolved).to.equal(false);
    customElements.define('lr-qr-code', class extends HTMLElement {});
    await pending;
  });

  it('does not wait for an SVG element with the name of a component', async () => {
    const root = await fixture<HTMLElement>(html`<div></div>`);
    root.append(document.createElementNS('http://www.w3.org/2000/svg', 'lr-never-an-element'), document.createElementNS('http://www.w3.org/2000/svg', 'lr-barcode-scanner'));
    await allDefined(root);
  });

  it('traverses open shadow roots and honors their scoped registry when present', async () => {
    const host = await fixture<HTMLElement>(html`<div></div>`);
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.append(document.createElement('lr-avatar'));
    const calls: string[] = [];
    const constructor = class extends HTMLElement {};
    const registry = {
      get(name: string) {
        return name === 'lr-avatar' ? constructor : undefined;
      },
      whenDefined(name: string) {
        calls.push(name);
        return Promise.resolve(constructor);
      },
    } as unknown as CustomElementRegistry;
    Object.defineProperty(shadow, 'customElementRegistry', {
      configurable: true,
      value: registry,
    });
    try {
      await allDefined(host);
      expect(calls).to.deep.equal(['lr-avatar']);
    } finally {
      delete (shadow as unknown as Record<string, unknown>)['customElementRegistry'];
    }
  });

  it('repeats after first render to wait for newly rendered known tags', async () => {
    const root = await fixture<HTMLElement>(html`<div><lr-avatar-group></lr-avatar-group></div>`);
    let resolved = false;
    const pending = allDefined(root).then(() => {
      resolved = true;
    });

    customElements.define(
      'lr-avatar-group',
      class extends HTMLElement {
        readonly updateComplete = Promise.resolve().then(() => {
          const shadow = this.shadowRoot ?? this.attachShadow({ mode: 'open' });
          shadow.append(document.createElement('lr-avatar'));
        });
      },
    );
    await customElements.whenDefined('lr-avatar-group');
    await Promise.resolve();
    await Promise.resolve();
    expect(resolved).to.equal(false);

    customElements.define('lr-avatar', class extends HTMLElement {});
    await pending;
    expect(resolved).to.equal(true);
  });

  it('ignores unknown lr-* names rather than waiting forever', async () => {
    const root = await fixture<HTMLElement>(html`<div><lr-not-a-library-component></lr-not-a-library-component></div>`);
    await allDefined(root);
  });

  it('skips hostile registry discovery for one element while waiting for valid siblings', async () => {
    const host = await fixture<HTMLElement>(html`<div></div>`);
    const shadow = host.attachShadow({ mode: 'open' });
    const hostileGetter = document.createElement('lr-badge');
    Object.defineProperty(hostileGetter, 'getRootNode', {
      configurable: true,
      get(): never {
        throw new Error('hostile getter');
      },
    });
    const hostileFunction = document.createElement('lr-button');
    Object.defineProperty(hostileFunction, 'getRootNode', {
      configurable: true,
      value(): never {
        throw new Error('hostile function');
      },
    });
    const valid = document.createElement('lr-avatar');
    shadow.append(hostileGetter, valid, hostileFunction);

    const calls: string[] = [];
    const constructor = class extends HTMLElement {};
    const registry = {
      get(name: string) {
        return name === 'lr-avatar' ? constructor : undefined;
      },
      whenDefined(name: string) {
        calls.push(name);
        return Promise.resolve(constructor);
      },
    } as unknown as CustomElementRegistry;
    Object.defineProperty(shadow, 'customElementRegistry', {
      configurable: true,
      value: registry,
    });
    try {
      await allDefined(host);
      expect(calls).to.deep.equal(['lr-avatar']);
    } finally {
      delete (shadow as unknown as Record<string, unknown>)['customElementRegistry'];
    }
  });

  it('resolves safely when no root is available', async () => {
    await allDefined(undefined);
  });

  it('walks 5,000 nested open shadow roots without recursive-stack exhaustion', async () => {
    const root = document.createDocumentFragment();
    let parent: DocumentFragment | ShadowRoot = root;
    for (let index = 0; index < 5_000; index += 1) {
      const host = document.createElement('div');
      parent.append(host);
      parent = host.attachShadow({ mode: 'open' });
    }

    await allDefined(root, {
      maxElements: 5_001,
      maxRoots: 5_001,
      maxDepth: 5_001,
      maxWork: 25_000,
    });
  });

  it('rejects truthfully when the rendered element ceiling is exceeded', async () => {
    const root = document.createDocumentFragment();
    root.append(document.createElement('div'), document.createElement('div'), document.createElement('div'));

    let error: unknown;
    try {
      await allDefined(root, { maxElements: 2 });
    } catch (caught) {
      error = caught;
    }
    expect(error instanceof Error).to.equal(true);
    expect((error as Error).message).to.include('maxElements');
  });

  it('applies the element ceiling cumulatively across render-discovery passes', async () => {
    const host = await fixture<HTMLElement>(html`<section></section>`);
    const shadow = host.attachShadow({ mode: 'open' });
    const first = document.createElement('lr-avatar');
    const second = document.createElement('lr-badge');
    Object.defineProperty(first, 'updateComplete', {
      configurable: true,
      value: Promise.resolve().then(() => shadow.replaceChildren(second)),
    });
    shadow.append(first);
    const constructor = class extends HTMLElement {};
    const registry = {
      get(name: string) {
        return name === 'lr-avatar' || name === 'lr-badge' ? constructor : undefined;
      },
      whenDefined() {
        return Promise.resolve(constructor);
      },
    } as unknown as CustomElementRegistry;
    Object.defineProperty(shadow, 'customElementRegistry', {
      configurable: true,
      value: registry,
    });

    try {
      let error: unknown;
      try {
        await allDefined(shadow, { maxElements: 1 });
      } catch (caught) {
        error = caught;
      }
      expect(error instanceof Error).to.equal(true);
      expect((error as Error).message).to.include('maxElements');
    } finally {
      delete (shadow as unknown as Record<string, unknown>)['customElementRegistry'];
    }
  });

  it('uses maxPasses for productive passes and permits the final empty confirmation scan', async () => {
    const host = await fixture<HTMLElement>(html`<section></section>`);
    const shadow = host.attachShadow({ mode: 'open' });
    const element = document.createElement('lr-avatar');
    Object.defineProperty(element, 'updateComplete', {
      configurable: true,
      value: Promise.resolve(),
    });
    shadow.append(element);
    const constructor = class extends HTMLElement {};
    const registry = {
      get: () => constructor,
      whenDefined: () => Promise.resolve(constructor),
    } as unknown as CustomElementRegistry;
    Object.defineProperty(shadow, 'customElementRegistry', {
      configurable: true,
      value: registry,
    });

    try {
      await allDefined(shadow, { maxPasses: 1 });
    } finally {
      delete (shadow as unknown as Record<string, unknown>)['customElementRegistry'];
    }
  });

  it('contains missing and throwing scoped-registry methods without blocking readiness', async () => {
    const host = await fixture<HTMLElement>(html`<section></section>`);
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.append(document.createElement('lr-avatar'), document.createElement('lr-avatar'));
    const constructor = class extends HTMLElement {};
    let definitionCalls = 0;
    const throwingGet = {
      get(): never {
        throw new Error('registry get unavailable');
      },
      whenDefined() {
        definitionCalls += 1;
        return Promise.resolve(constructor);
      },
    } as unknown as CustomElementRegistry;
    Object.defineProperty(shadow, 'customElementRegistry', {
      configurable: true,
      value: throwingGet,
    });

    try {
      await allDefined(shadow);
      expect(definitionCalls, 'duplicate tags share one registry wait').to.equal(1);

      Object.defineProperty(shadow, 'customElementRegistry', {
        configurable: true,
        value: { get: () => constructor, whenDefined: undefined },
      });
      await allDefined(shadow);

      Object.defineProperty(shadow, 'customElementRegistry', {
        configurable: true,
        value: {
          get: () => constructor,
          whenDefined(): never {
            throw new Error('registry wait unavailable');
          },
        },
      });
      await allDefined(shadow);
    } finally {
      delete (shadow as unknown as Record<string, unknown>)['customElementRegistry'];
    }
  });

  it('rejects when a completed update keeps discovering new known elements beyond maxPasses', async () => {
    const host = await fixture<HTMLElement>(html`<section></section>`);
    const shadow = host.attachShadow({ mode: 'open' });
    const first = document.createElement('lr-avatar');
    const second = document.createElement('lr-badge');
    Object.defineProperty(first, 'updateComplete', {
      configurable: true,
      value: Promise.resolve().then(() => shadow.replaceChildren(second)),
    });
    shadow.append(first);
    const constructor = class extends HTMLElement {};
    const registry = {
      get: () => constructor,
      whenDefined: () => Promise.resolve(constructor),
    } as unknown as CustomElementRegistry;
    Object.defineProperty(shadow, 'customElementRegistry', {
      configurable: true,
      value: registry,
    });

    try {
      let error: unknown;
      try {
        await allDefined(shadow, { maxPasses: 1 });
      } catch (caught) {
        error = caught;
      }
      expect(error instanceof Error).to.equal(true);
      expect((error as Error).message).to.include('maxPasses (1)');
    } finally {
      delete (shadow as unknown as Record<string, unknown>)['customElementRegistry'];
    }
  });

  it('bypasses hostile traversal and update getters without blocking valid siblings', async () => {
    const host = await fixture<HTMLElement>(html`<section></section>`);
    const shadow = host.attachShadow({ mode: 'open' });
    const hostile = document.createElement('lr-badge');
    for (const property of [
      'nodeType',
      'localName',
      'firstElementChild',
      'nextElementSibling',
      'shadowRoot',
      'updateComplete',
    ]) {
      Object.defineProperty(hostile, property, {
        configurable: true,
        get(): never {
          throw new Error(`hostile ${property}`);
        },
      });
    }
    let validUpdateReads = 0;
    const valid = document.createElement('lr-avatar');
    Object.defineProperty(valid, 'updateComplete', {
      configurable: true,
      get() {
        validUpdateReads += 1;
        return Promise.resolve();
      },
    });
    shadow.append(hostile, valid);
    const constructor = class extends HTMLElement {};
    const registry = {
      get: () => constructor,
      whenDefined: () => Promise.resolve(constructor),
    } as unknown as CustomElementRegistry;
    Object.defineProperty(shadow, 'customElementRegistry', {
      configurable: true,
      value: registry,
    });

    try {
      await allDefined(shadow);
      expect(validUpdateReads).to.equal(1);
    } finally {
      delete (shadow as unknown as Record<string, unknown>)['customElementRegistry'];
    }
  });

  it('rejects truthfully when open-shadow-root or total-work ceilings are exceeded', async () => {
    const root = document.createDocumentFragment();
    const outer = document.createElement('div');
    const inner = document.createElement('div');
    root.append(outer);
    outer.attachShadow({ mode: 'open' }).append(inner);
    inner.attachShadow({ mode: 'open' });

    for (const options of [{ maxRoots: 2 }, { maxWork: 1 }]) {
      let error: unknown;
      try {
        await allDefined(root, options);
      } catch (caught) {
        error = caught;
      }
      expect(error instanceof Error).to.equal(true);
      expect((error as Error).message).to.match(/maxRoots|maxWork/);
    }
  });

  it('rejects invalid traversal ceilings before walking the tree', async () => {
    for (const options of [
      { maxElements: Number.NaN },
      { maxRoots: -1 },
      { maxDepth: -1 },
      { maxWork: Number.POSITIVE_INFINITY },
      { maxPasses: 0 },
    ]) {
      let error: unknown;
      try {
        await allDefined(document.createDocumentFragment(), options);
      } catch (caught) {
        error = caught;
      }
      expect(error instanceof RangeError).to.equal(true);
    }
  });

  describe('options form', () => {
    it('waits for matched undefined elements and additionalElements', async () => {
      const host = await fixture<HTMLElement>(html`<div><dx-late-a></dx-late-a></div>`);
      let resolved = false;
      const pending = allDefined({
        root: host.getRootNode() as Document,
        match: (tag) => tag.startsWith('dx-late-'),
        additionalElements: 'dx-late-b',
      }).then(() => {
        resolved = true;
      });
      customElements.define('dx-late-a', class extends HTMLElement {});
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(resolved).to.equal(false);
      customElements.define('dx-late-b', class extends HTMLElement {});
      await pending;
      expect(resolved).to.equal(true);
    });

    it('warns with the pending tags and resolves when the timeout expires', async () => {
      const warnings: string[] = [];
      const original = console.warn;
      console.warn = (...args: unknown[]) => void warnings.push(args.join(' '));
      try {
        await allDefined({ additionalElements: ['dx-never-defined'], timeout: 10 });
      } finally {
        console.warn = original;
      }
      expect(warnings.some((message) => message.includes('dx-never-defined'))).to.equal(true);
    });

    it('rejects a negative timeout and leaves the root form without a timeout', async () => {
      let thrown: unknown;
      try {
        await allDefined({ timeout: -5 });
      } catch (error) {
        thrown = error;
      }
      expect(thrown).to.be.instanceOf(RangeError);
      await allDefined(document);
    });

    it('lists pending known lr-* tags on timeout when match is omitted and cancels late passes', async () => {
      const host = await fixture<HTMLElement>(html`<section></section>`);
      const shadow = host.attachShadow({ mode: 'open' });
      const pendingEl = document.createElement('lr-divider');
      let updateReads = 0;
      Object.defineProperty(pendingEl, 'updateComplete', {
        configurable: true,
        get() {
          updateReads += 1;
          return Promise.resolve();
        },
      });
      shadow.append(pendingEl);

      let resolveDefined!: (ctor: CustomElementConstructor) => void;
      const ctor = class extends HTMLElement {};
      let defined = false;
      const registry = {
        get: (name: string) => (defined && name === 'lr-divider' ? ctor : undefined),
        whenDefined: () => new Promise<CustomElementConstructor>((resolve) => { resolveDefined = resolve; }),
      } as unknown as CustomElementRegistry;
      Object.defineProperty(shadow, 'customElementRegistry', {
        configurable: true,
        value: registry,
      });

      const warnings: string[] = [];
      const original = console.warn;
      console.warn = (...args: unknown[]) => void warnings.push(args.join(' '));
      try {
        await allDefined({ root: host, timeout: 15 });
        expect(warnings.some((message) => message.includes('lr-divider'))).to.equal(true);
        defined = true;
        resolveDefined(ctor);
        await new Promise((resolve) => setTimeout(resolve, 10));
        expect(updateReads).to.equal(0);
      } finally {
        console.warn = original;
        delete (shadow as unknown as Record<string, unknown>)['customElementRegistry'];
      }
    });

    it('traverses root itself, open shadow roots, and scoped registries when match is supplied', async () => {
      const rootSelf = await fixture<HTMLElement>(html`<dx-match-root-self></dx-match-root-self>`);
      const shadow = rootSelf.attachShadow({ mode: 'open' });
      shadow.append(document.createElement('dx-match-shadow-child'));

      let scopedDefined = false;
      const scopedCtor = class extends HTMLElement {};
      let resolveScoped!: (ctor: CustomElementConstructor) => void;
      const scopedRegistry = {
        get: (name: string) => (scopedDefined && name === 'dx-match-shadow-child' ? scopedCtor : undefined),
        whenDefined: () => new Promise<CustomElementConstructor>((resolve) => { resolveScoped = resolve; }),
      } as unknown as CustomElementRegistry;
      Object.defineProperty(shadow, 'customElementRegistry', {
        configurable: true,
        value: scopedRegistry,
      });

      const warnings: string[] = [];
      const original = console.warn;
      console.warn = (...args: unknown[]) => void warnings.push(args.join(' '));
      try {
        await allDefined({
          root: rootSelf,
          match: (tag) => tag.startsWith('dx-match-'),
          timeout: 15,
        });
        expect(warnings.some((message) => message.includes('dx-match-root-self') && message.includes('dx-match-shadow-child'))).to.equal(true);
        scopedDefined = true;
        resolveScoped(scopedCtor);
      } finally {
        console.warn = original;
        delete (shadow as unknown as Record<string, unknown>)['customElementRegistry'];
      }
    });

    it('ignores invalid additionalElements without rejecting or leaking unhandled rejections', async () => {
      const unhandled: unknown[] = [];
      const onUnhandled = (event: PromiseRejectionEvent): void => {
        event.preventDefault();
        unhandled.push(event.reason);
      };
      window.addEventListener('unhandledrejection', onUnhandled);
      try {
        await allDefined({
          root: document.createDocumentFragment(),
          additionalElements: ['div', 'font-face'],
          timeout: 50,
        });
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(unhandled.length).to.equal(0);
      } finally {
        window.removeEventListener('unhandledrejection', onUnhandled);
      }
    });

    it('awaits updateComplete on already-defined matched parents to discover undefined shadow children', async () => {
      let releaseParent!: () => void;
      const parentTag = 'dx-already-defined-parent';
      const childTag = 'dx-already-defined-child';
      customElements.define(
        parentTag,
        class extends HTMLElement {
          readonly updateComplete = new Promise<void>((resolve) => {
            releaseParent = () => {
              const shadow = this.shadowRoot ?? this.attachShadow({ mode: 'open' });
              shadow.append(document.createElement(childTag));
              resolve();
            };
          });
        },
      );
      const container = await fixture<HTMLElement>(html`<div></div>`);
      container.append(document.createElement(parentTag));
      let resolved = false;
      const pending = allDefined({
        root: container,
        match: (tag) => tag.startsWith('dx-already-defined-'),
        timeout: 2000,
      }).then(() => {
        resolved = true;
      });
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(resolved).to.equal(false);

      releaseParent();
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(resolved).to.equal(false);

      customElements.define(childTag, class extends HTMLElement {});
      await pending;
      expect(resolved).to.equal(true);
    });
  });
});

it('waits for additional elements in the page registry when the root belongs to a document without one', async () => {
  const root = document.implementation.createHTMLDocument('').body;
  let ready = false;
  const waiting = allDefined({ root, additionalElements: ['windowless-extra'] }).then(() => { ready = true; });
  await Promise.resolve();
  expect(ready).to.equal(false);
  customElements.define('windowless-extra', class extends HTMLElement {});
  await waiting;
});
