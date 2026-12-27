import { expect, waitUntil } from '@open-wc/testing';
import { captureConsoleWarnings } from '../../test/expected-dev-warnings.js';
import { supportsScopedRegistries } from '../utilities/scoped-registry.js';
import { ensureLazyChildren, hasMissingLazyChildren, loadLazyChildren, type LazyChildLoaders } from './lazy-children.js';

interface Case { host: HTMLElement; root: ShadowRoot; registry: CustomElementRegistry; name: string }

/** A host in a scope of its own that renders one element which the scope lacks. */
function scoped(name: string): Case {
  const registry = new CustomElementRegistry();
  const host = document.createElement('div');
  const root = host.attachShadow({ mode: 'open', customElementRegistry: registry } as ShadowRootInit);
  root.innerHTML = `<lr-${name}></lr-${name}>`;
  Object.assign(host, { renderRoot: root, requestUpdate: () => { /* The test asks for the state itself. */ } });
  document.body.append(host);
  return { host, root, registry, name };
}
const unique = (): string => `scope-child-${Math.random().toString(36).slice(2)}`;

describe('children that a scoped registry lacks', () => {
  before(function () { if (!supportsScopedRegistries()) this.skip(); });

  for (const state of ['a clean page', 'a page that has the child', 'a page that is loading the child']) {
    it(`are missing on ${state}, and nothing is imported for them`, async () => {
      const name = unique();
      let imports = 0;
      let finish: (() => void) | undefined;
      const loaders: LazyChildLoaders = { [name]: () => new Promise<void>((resolve) => {
        imports += 1;
        finish = () => { customElements.define(`lr-${name}`, class extends HTMLElement {}); resolve(); };
      }) };
      const page = document.createElement('div');
      page.innerHTML = `<lr-${name}></lr-${name}>`;
      document.body.append(page);
      const { host, root, registry } = scoped(name);
      try {
        const loading = state === 'a clean page' ? undefined : loadLazyChildren(loaders, page);
        if (loading) await waitUntil(() => finish !== undefined, 'the page asks');
        if (state === 'a page that has the child') { finish!(); await loading; }
        const before = imports;
        await captureConsoleWarnings(async () => {
          const result = loadLazyChildren(loaders, root);
          if (state === 'a page that is loading the child') { finish!(); await loading; }
          expect(await result).to.equal(false);
          ensureLazyChildren(host, loaders, true, root);
          await waitUntil(() => hasMissingLazyChildren(host), 'the notice');
        });
        expect(imports, 'no import for the scope').to.equal(before);
        if (state === 'a clean page') expect(customElements.get(`lr-${name}`) === undefined, 'the page stays clean').to.equal(true);
        expect(root.firstElementChild!.matches(':defined'), 'the page does not define it for the scope').to.equal(false);
        registry.define(`lr-${name}`, class extends HTMLElement {});
        await waitUntil(() => !hasMissingLazyChildren(host), 'the scope got the class');
        expect(loadLazyChildren(loaders, root) === undefined).to.equal(true);
      } finally { host.remove(); page.remove(); }
    });
  }

  it('are missing for a component that was registered by its class alone, without loaders', async () => {
    const { host, root, registry, name } = scoped(unique());
    const other = document.createElement('other-library-part');
    root.append(other);
    try {
      await captureConsoleWarnings(async () => {
        ensureLazyChildren(host, `no-loaders-${name}`, true, root);
        await waitUntil(() => hasMissingLazyChildren(host), 'the notice');
      });
      expect(customElements.get(`lr-${name}`) === undefined, 'nothing is registered for the page').to.equal(true);
      registry.define(`lr-${name}`, class extends HTMLElement {});
      // The element of another library is not a part of the component.
      await waitUntil(() => !hasMissingLazyChildren(host), 'the notice goes');
    } finally { host.remove(); }
  });
});
