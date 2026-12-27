import { createScopedRegistry, supportsScopedRegistries } from '../utilities/scoped-registry.js';
import { expect, fixture, html } from '@open-wc/testing';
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
