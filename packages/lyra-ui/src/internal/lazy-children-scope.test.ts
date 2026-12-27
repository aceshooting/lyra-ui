import { expect, waitUntil } from '@open-wc/testing';
import { sinkTexts } from '../../test/announcements.js';
import { captureConsoleWarnings } from '../../test/expected-dev-warnings.js';
import { createScopedRegistry, supportsScopedRegistries } from '../utilities/scoped-registry.js';
import { LyraTable } from '../components/data/table/table.class.js';
import { defineLazyChildren, ensureLazyChildren, hasMissingLazyChildren, loadLazyChildren, type LazyChildLoaders } from './lazy-children.js';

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

  // Last with loaders: they stay installed for the rest of this page.
  for (const loaders of [false, true]) it(`do not include an element that the application made for a table cell, ${loaders ? 'also when the page has loaders for it' : 'without loaders'}`, async () => {
    const child = unique(), name = `lr-${child}`;
    let imports = 0;
    if (loaders) defineLazyChildren('table', { [child]: () => { imports += 1; return Promise.reject(new Error('offline')); } });
    const el = createScopedRegistry({ 'lr-table': LyraTable }).createElement('lr-table') as unknown as LyraTable;
    Object.assign(el, {
      caption: 'Cells',
      columns: [{ key: 'a', label: 'A', cell: () => document.createElement(name) }],
      rows: [{ a: 1 }],
    });
    document.body.append(el);
    try {
      // Strict console: a warning about the element fails the test as well.
      await waitUntil(() => el.shadowRoot?.querySelector(name), 'the cell');
      await el.updateComplete;
      // wait-reason: a wrong notice would come with a later update.
      await new Promise((resolve) => { setTimeout(resolve, 200); });
      expect(hasMissingLazyChildren(el)).to.equal(false);
      expect(imports).to.equal(0);
      expect(el.shadowRoot!.textContent).to.not.contain('could not be loaded');
    } finally { el.remove(); }
  });

  it('are loaded for the page when the page made them and the scope has the class', async () => {
    for (const online of [true, false]) {
      const { host, root, registry, name } = scoped(unique());
      registry.define(`lr-${name}`, class extends HTMLElement {});
      const child = document.createElement(`lr-${name}`);
      root.replaceChildren(child);
      let imports = 0;
      const loaders: LazyChildLoaders = { [name]: () => {
        imports += 1;
        if (!online) return Promise.reject(new Error('offline'));
        customElements.define(`lr-${name}`, class extends HTMLElement {});
        return Promise.resolve();
      } };
      try {
        await captureConsoleWarnings(async () => {
          ensureLazyChildren(host, loaders, true, root);
          await waitUntil(() => (online ? child.matches(':defined') : hasMissingLazyChildren(host)), online ? 'the child' : 'the notice');
        });
        expect(imports).to.equal(1);
        expect(hasMissingLazyChildren(host)).to.equal(!online);
      } finally { host.remove(); }
    }
  });

  it('are announced once per scope, and once more when the page cannot load the same child', async () => {
    const name = unique(), message = `${name} is missing`;
    const spoken = (): number => sinkTexts('assertive').filter((text) => text === message).length;
    const loaders: LazyChildLoaders = { [name]: () => Promise.reject(new Error('offline')) };
    const page = document.createElement('div');
    page.innerHTML = `<lr-${name}></lr-${name}>`;
    document.body.append(page);
    const { host, root } = scoped(name), other = scoped(name);
    for (const each of [host, other.host, page]) Object.assign(each, { localize: () => message, requestUpdate: () => { /* Not needed here. */ } });
    try {
      await captureConsoleWarnings(async () => {
        for (const [index, [owner, part]] of ([[host, root], [other.host, other.root], [page, page]] as const).entries()) {
          ensureLazyChildren(owner, loaders, true, part);
          await waitUntil(() => spoken() === index + 1, `message ${index + 1}`);
          ensureLazyChildren(owner, loaders, true, part);
          // wait-reason: a repeated message would come after the settling time of its region.
          await new Promise((resolve) => { setTimeout(resolve, 200); });
          expect(spoken(), 'said once').to.equal(index + 1);
        }
      });
    } finally { host.remove(); other.host.remove(); page.remove(); }
  });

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
