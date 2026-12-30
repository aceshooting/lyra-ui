import { createScopedRegistry, supportsScopedRegistries } from '../utilities/scoped-registry.js';
import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { trustedTypesFrame } from '../../test/trusted-types-frame.js';
import { captureConsoleWarnings } from '../../test/expected-dev-warnings.js';
import { LyraElement } from './lyra-element.js';
import { createElementFor, missingInScope, ownRegistry, registryForRoot, scopeOf, type LyraDefinitionRoot } from './definition-registry.js';

/** Overrides an element's `getRootNode()` for one test: an own, configurable property shadows
 *  the native prototype method, exactly as active-element.test.ts's `breakActiveElement` shadows
 *  a getter. The returned restore function deletes it again. */
function stubGetRootNode(root: Element, value: unknown): () => void {
  Object.defineProperty(root, 'getRootNode', {
    configurable: true,
    value: () => value,
  });
  return () => {
    delete (root as unknown as Record<string, unknown>)['getRootNode'];
  };
}

describe('registryForRoot', () => {
  it('resolves a plain element via its owner document\'s window registry', async () => {
    const el = (await fixture(html`<div></div>`)) as HTMLElement;
    expect(registryForRoot(el)).to.equal(customElements);
  });

  it('resolves a Document node passed directly via its own window registry', () => {
    expect(registryForRoot(document)).to.equal(customElements);
  });

  it('resolves a scoped registry exposed as customElementRegistry on the getRootNode() result', () => {
    const el = document.createElement('div');
    const scopedRegistry = {} as unknown as CustomElementRegistry;
    const restore = stubGetRootNode(el, { customElementRegistry: scopedRegistry });
    try {
      expect(registryForRoot(el)).to.equal(scopedRegistry);
    } finally {
      restore();
    }
  });

  it('resolves a scoped registry exposed as customElements on the getRootNode() result', () => {
    const el = document.createElement('div');
    const scopedRegistry = {} as unknown as CustomElementRegistry;
    const restore = stubGetRootNode(el, { customElements: scopedRegistry });
    try {
      expect(registryForRoot(el)).to.equal(scopedRegistry);
    } finally {
      restore();
    }
  });

  it('resolves via the direct branch when a getRootNode-less root exposes customElements', () => {
    const scopedRegistry = {} as unknown as CustomElementRegistry;
    const root = { customElements: scopedRegistry } as unknown as LyraDefinitionRoot;
    expect(registryForRoot(root)).to.equal(scopedRegistry);
  });

  it('resolves via the direct branch when a getRootNode-less root exposes customElementRegistry', () => {
    const scopedRegistry = {} as unknown as CustomElementRegistry;
    const root = { customElementRegistry: scopedRegistry } as unknown as LyraDefinitionRoot;
    expect(registryForRoot(root)).to.equal(scopedRegistry);
  });

  it('falls through without throwing when getRootNode() returns null, then falls back to the owner document', async () => {
    const el = (await fixture(html`<div></div>`)) as HTMLElement;
    const restore = stubGetRootNode(el, null);
    try {
      expect(() => registryForRoot(el)).to.not.throw();
      expect(registryForRoot(el)).to.equal(customElements);
    } finally {
      restore();
    }
  });

  it('falls through without throwing when getRootNode() returns a primitive, then falls back to the owner document', async () => {
    const el = (await fixture(html`<div></div>`)) as HTMLElement;
    const restore = stubGetRootNode(el, 42);
    try {
      expect(() => registryForRoot(el)).to.not.throw();
      expect(registryForRoot(el)).to.equal(customElements);
    } finally {
      restore();
    }
  });

  it('fails closed when a consumer-owned getRootNode getter or function throws', () => {
    for (const descriptor of [
      {
        configurable: true,
        get(): never {
          throw new Error('hostile getter');
        },
      },
      {
        configurable: true,
        value(): never {
          throw new Error('hostile function');
        },
      },
    ]) {
      const element = document.createElement('div');
      Object.defineProperty(element, 'getRootNode', descriptor);
      expect(() => registryForRoot(element)).to.not.throw();
      expect(registryForRoot(element)).to.equal(undefined);
    }
  });

  it('fails closed when a scoped-registry accessor throws', () => {
    const element = document.createElement('div');
    const restore = stubGetRootNode(element, {
      get customElementRegistry(): never {
        throw new Error('hostile scoped registry');
      },
    });
    try {
      expect(() => registryForRoot(element)).to.not.throw();
      expect(registryForRoot(element)).to.equal(undefined);
    } finally {
      restore();
    }
  });

  it('returns undefined when the owner document has no defaultView', () => {
    const detachedDocument = document.implementation.createHTMLDocument('detached');
    const el = detachedDocument.createElement('div');
    expect(detachedDocument.defaultView).to.equal(null);
    expect(registryForRoot(el)).to.equal(undefined);
  });

  it('ignores the registry that the document of a removed frame keeps', async () => {
    const frame = (await fixture(html`<iframe title="Removed"></iframe>`)) as HTMLIFrameElement;
    const removed = frame.contentDocument!;
    const el = removed.body.appendChild(removed.createElement('div'));
    expect(registryForRoot(el) === frame.contentWindow!.customElements).to.equal(true);
    frame.remove();
    expect(registryForRoot(el) === undefined).to.equal(true);
    expect(registryForRoot(removed) === undefined).to.equal(true);
  });

  it('finds the scoped registry of another window on a document without a window', function () {
    if (!supportsScopedRegistries()) this.skip();
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const view = frame.contentWindow! as Window & typeof globalThis;
    const scoped = new view.CustomElementRegistry() as CustomElementRegistry & { initialize(root: Node): void };
    const detached = frame.contentDocument!.implementation.createHTMLDocument('');
    scoped.initialize(detached);
    const check = (when: string): void => {
      expect(registryForRoot(detached) === scoped, `the document ${when}`).to.equal(true);
      expect(registryForRoot(detached.createElement('div')) === scoped, `an element ${when}`).to.equal(true);
    };
    check('with the frame');
    frame.remove();
    check('after its removal');
  });

  it('ignores that registry also for a copy of this module that runs inside the removed frame', async () => {
    const frame = (await fixture(html`<iframe title="Removed"></iframe>`)) as HTMLIFrameElement;
    const removed = frame.contentDocument!;
    const view = frame.contentWindow! as Window & typeof globalThis & { lookup?: typeof registryForRoot };
    const el = removed.body.appendChild(removed.createElement('div'));
    const script = removed.createElement('script');
    script.type = 'module';
    // Chromium creates the constructor on first use, which must come before the removal.
    script.textContent = `import { registryForRoot } from ${JSON.stringify(new URL('./definition-registry.ts', import.meta.url).href)};
      void CustomElementRegistry; window.lookup = registryForRoot;`;
    removed.head.append(script);
    await waitUntil(() => view.lookup, 'the module runs in the frame');
    const lookup = view.lookup!;
    const registry = view.customElements;
    expect(lookup(el) === registry, 'before the removal').to.equal(true);

    const parsed = new view.DOMParser().parseFromString('<p></p>', 'text/html');
    const scoped = supportsScopedRegistries() ? new view.CustomElementRegistry() : undefined;
    const scopedHost = removed.createElement('div');
    const scopedRoot = scoped && scopedHost.attachShadow({ mode: 'open', customElementRegistry: scoped } as ShadowRootInit);
    const detached = removed.implementation.createHTMLDocument('');
    if (scoped) (scoped as CustomElementRegistry & { initialize(root: Node): void }).initialize(detached);
    frame.remove();
    expect(lookup(el) === undefined, 'an element').to.equal(true);
    expect(lookup(removed) === undefined, 'the document').to.equal(true);
    expect(lookup(parsed.body) === undefined, 'a parsed document').to.equal(true);
    if (!scoped) return;
    expect(lookup(scopedRoot!) === scoped, 'a scoped root').to.equal(true);
    expect(lookup(detached) === scoped, 'a scoped document without a window').to.equal(true);
  });

  it('prefers an element own scoped registry over its containing root registry', async () => {
    const el = (await fixture(html`<div></div>`)) as HTMLElement;
    const directRegistry = {} as unknown as CustomElementRegistry;
    const rootRegistry = {} as unknown as CustomElementRegistry;
    Object.defineProperty(el, 'customElementRegistry', {
      configurable: true,
      value: directRegistry,
    });
    const restore = stubGetRootNode(el, { customElementRegistry: rootRegistry });
    try {
      expect(registryForRoot(el)).to.equal(directRegistry);
    } finally {
      restore();
      delete (el as unknown as Record<string, unknown>)['customElementRegistry'];
    }
  });

  it('falls through to getRootNode when the direct registry matches the global window registry', async () => {
    const el = (await fixture(html`<div></div>`)) as HTMLElement;
    const scopedRegistry = {} as unknown as CustomElementRegistry;
    Object.defineProperty(el, 'customElementRegistry', {
      configurable: true,
      value: window.customElements,
    });
    const restore = stubGetRootNode(el, { customElementRegistry: scopedRegistry });
    try {
      expect(registryForRoot(el)).to.equal(scopedRegistry);
      expect(ownRegistry(el) === window.customElements, 'the element itself stays global').to.equal(true);
    } finally {
      restore();
      delete (el as unknown as Record<string, unknown>)['customElementRegistry'];
    }
  });

  it('still fails closed on a throwing getRootNode when direct registry equals the global registry', () => {
    const el = document.createElement('div');
    Object.defineProperty(el, 'customElementRegistry', {
      configurable: true,
      value: window.customElements,
    });
    Object.defineProperty(el, 'getRootNode', {
      configurable: true,
      value(): never {
        throw new Error('hostile getRootNode');
      },
    });
    expect(() => registryForRoot(el)).to.not.throw();
    expect(registryForRoot(el)).to.equal(undefined);
  });
});

describe('scopeOf', () => {
  before(function () { if (!supportsScopedRegistries()) this.skip(); });

  it('does not take the registry of a removed frame for a scope', () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const page = frame.contentDocument!;
    const view = frame.contentWindow! as Window & typeof globalThis;
    view.customElements.define('lr-removed-frame-item', class extends view.HTMLElement {});
    const node = page.createElement('div');
    const scopedHost = page.createElement('div');
    const registry = new view.CustomElementRegistry();
    const scopedRoot = scopedHost.attachShadow({ mode: 'open', customElementRegistry: registry } as ShadowRootInit);
    page.body.append(node, scopedHost);
    frame.remove();
    expect(page.defaultView === null).to.equal(true);
    expect(scopeOf(node) === undefined, 'an element of the frame').to.equal(true);
    expect(missingInScope(node, ['lr-virtual-list'])).to.deep.equal([]);
    expect(createElementFor(node, 'lr-removed-frame-item').localName).to.equal('lr-removed-frame-item');
    expect(scopeOf(scopedRoot) === registry, 'a scope in the removed frame').to.equal(true);
  });

  it('names the scope of an element while its template is cloned', () => {
    const scope = createScopedRegistry({});
    const template = document.createElement('template');
    template.innerHTML = '<div></div>';
    const clone = scope.creationScope.importNode(template.content, true);
    expect(scopeOf(clone.firstElementChild) === scope.registry).to.equal(true);
  });
});

it('createElementFor names an element that another window lacks, once, and none in its own page', async () => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  try {
    const host = frame.contentDocument!.createElement('div');
    const made: HTMLElement[] = [];
    const warnings = await captureConsoleWarnings(() => {
      for (const parent of [host, host, document.body]) made.push(createElementFor(parent, 'lr-frame-item'));
      frame.contentWindow!.customElements.define('lr-frame-item-2', class extends (frame.contentWindow! as Window & typeof globalThis).HTMLElement {});
      made.push(createElementFor(host, 'lr-frame-item-2'));
    });
    expect(warnings).to.deep.equal([['<lr-frame-item> elements are not registered in the requested owner document.']]);
    expect(made.map((element) => element.localName)).to.deep.equal(['lr-frame-item', 'lr-frame-item', 'lr-frame-item', 'lr-frame-item-2']);
  } finally {
    frame.remove();
  }
});

describe('createElementFor, for an element that the scope lacks', () => {
  before(function () { if (!supportsScopedRegistries()) this.skip(); });

  interface Scope { readonly host: Element; readonly root: ShadowRoot; readonly registry: CustomElementRegistry; define(name: string): void }
  const scopes: Record<string, (page: Document) => Scope> = {
    'createScopedRegistry()': (page) => {
      const scope = createScopedRegistry({ 'lr-registry-host': class extends LyraElement {} }, { document: page });
      const outer = page.createElement('div');
      const root = scope.attachShadow(outer);
      const host = scope.createElement('lr-registry-host');
      root.append(host);
      page.body.append(outer);
      return { host, root, registry: scope.registry, define: (name) => scope.define(name, class extends LyraElement {}) };
    },
    'new CustomElementRegistry()': (page) => {
      const registry = new CustomElementRegistry();
      const outer = page.createElement('div');
      const root = outer.attachShadow({ mode: 'open', customElementRegistry: registry } as ShadowRootInit);
      page.body.append(outer);
      const host = page.createElement('div');
      Object.defineProperty(host, 'customElementRegistry', { value: registry });
      root.append(host);
      return { host, root, registry, define: (name) => registry.define(name, class extends HTMLElement {}) };
    },
  };
  let count = 0;

  for (const [kind, build] of Object.entries(scopes)) for (const trusted of [false, true]) {
    it(`${kind}${trusted ? ', on a page that requires Trusted Types' : ''}: it stays undefined until the scope has it`, async function () {
      const frame = trusted ? await trustedTypesFrame() : undefined;
      try {
        if (frame && !frame.enforced) this.skip();
        const page = frame?.page ?? document;
        const name = `lr-registry-missing-${count += 1}`;
        class OfThePage extends page.defaultView!.HTMLElement {}
        page.defaultView!.customElements.define(name, OfThePage);
        const { host, root, registry, define } = build(page);
        let made!: HTMLElement;
        const warnings = await captureConsoleWarnings(async () => {
          made = createElementFor(host, name);
          createElementFor(host, name);
        });
        expect(made.localName).to.equal(name);
        expect(made.ownerDocument === page, 'it belongs to the page').to.equal(true);
        expect(made.matches(':defined'), 'defined').to.equal(false);
        expect(made instanceof OfThePage, 'the class of the page').to.equal(false);
        expect(scopeOf(made) === registry, 'it belongs to the scope').to.equal(true);
        root.append(made);
        define(name);
        expect(made instanceof registry.get(name)!, 'the class of the scope').to.equal(true);
        expect(warnings.flat().filter((text) => String(text).includes(`<${name}>`)).length, 'warnings').to.equal(kind.startsWith('new') ? 1 : 0);
        (root.host as HTMLElement).remove();
      } finally {
        frame?.remove();
      }
    });
  }
});
