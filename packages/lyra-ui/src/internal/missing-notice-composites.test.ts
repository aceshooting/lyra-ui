import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { TemplateResult } from 'lit';
import '../components/lr-agent-workspace.js';
import '../components/lr-condition-builder.js';
import '../components/lr-data-grid.js';
import '../components/lr-knowledge-base-admin.js';
import '../components/lr-rag-eval-dashboard.js';
import '../components/lr-retrieval-search.js';
import '../components/lr-source-picker.js';
import '../components/lr-style-panel.js';
import type { LyraDataGrid } from '../components/lr-data-grid.js';
import type { LyraRetrievalSearch } from '../components/lr-retrieval-search.js';
import type { LyraSourcePicker } from '../components/lr-source-picker.js';
import { sharedBrowserRegistry } from './browser-registry.js';
import { captureConsoleWarnings } from '../../test/expected-dev-warnings.js';

type Host = HTMLElement & { readonly updateComplete: Promise<unknown>; requestUpdate(): void };

interface Loaders { remaining: Map<string, () => Promise<unknown>> }
const { owners, classOwned } = sharedBrowserRegistry<{ owners: Map<string, Loaders>; classOwned: WeakMap<object, Loaders> }>(
  Symbol.for('@aceshooting/lyra-ui.lazy-children.v1'), () => ({ owners: new Map(), classOwned: new WeakMap() }),
);
const block = ({ remaining }: Loaders): void => {
  for (const [name, load] of remaining) remaining.set(name, () => (online ? load() : Promise.reject(new Error('offline'))));
};
let online = false;
const notice = (host: Element): string | undefined =>
  host.shadowRoot!.querySelector('[part="load-error"]')?.textContent?.trim();

const ROWS = Array.from({ length: 25 }, (_, index) => ({ id: `r${index}`, city: `City ${index}` }));
const VIEWS: Record<string, TemplateResult> = {
  'agent-workspace': html`<lr-agent-workspace></lr-agent-workspace>`,
  'condition-builder': html`<lr-condition-builder .fields=${[{ name: 'size', label: 'Size', type: 'number' }]}
    .value=${{ combinator: 'and', conditions: [{ id: 'c1', field: 'size', operator: 'eq', value: 4 }] }}></lr-condition-builder>`,
  'data-grid': html`<lr-data-grid label="Cities" paginate page-size="10" .columns=${[{ field: 'city', header: 'City' }]} .rows=${ROWS}></lr-data-grid>`,
  'knowledge-base-admin': html`<lr-knowledge-base-admin active-tab="ingestion"></lr-knowledge-base-admin>`,
  'rag-eval-dashboard': html`<lr-rag-eval-dashboard></lr-rag-eval-dashboard>`,
  'retrieval-search': html`<lr-retrieval-search .scope=${['docs']}></lr-retrieval-search>`,
  'source-picker': html`<lr-source-picker .sources=${[{ id: 's1', label: 'Harbor' }]}></lr-source-picker>`,
  'style-panel': html`<lr-style-panel></lr-style-panel>`,
};

// Its own file: a child registers once per page, and here every child must be missing at first.
describe('composites with a missing control or content element', () => {
  let page: HTMLElement;
  const host = (name: string): Host => page.querySelector<Host>(`lr-${name}`)!;

  before(async () => {
    for (const loaders of owners.values()) block(loaders);
    // A component that keeps its own loaders registers them at first use.
    classOwned.set = (owner, loaders) => {
      block(loaders);
      return WeakMap.prototype.set.call(classOwned, owner, loaders) as typeof classOwned;
    };
  });

  after(() => { delete (classOwned as { set?: unknown }).set; });

  it('show a visible message, only while the missing part is wanted, and drop it once the code arrives', async () => {
    await captureConsoleWarnings(async () => {
      page = await fixture<HTMLElement>(html`<div>${Object.values(VIEWS)}</div>`);
      for (const name of Object.keys(VIEWS)) {
        await waitUntil(() => notice(host(name)) === 'This component could not be loaded.', `${name} shows the message`);
        const shown = host(name).shadowRoot!.querySelector('[part="load-error"]')!;
        expect(shown.getBoundingClientRect().height, `${name} makes it visible`).to.be.greaterThan(0);
      }
      const grid = host('data-grid') as unknown as LyraDataGrid;
      const search = host('retrieval-search') as unknown as LyraRetrievalSearch;
      const picker = host('source-picker') as unknown as LyraSourcePicker;
      const { sources } = picker;
      picker.sources = [];
      await waitUntil(() => picker.shadowRoot!.querySelector('[part="empty"]') && notice(picker), 'the empty picker keeps the message');
      picker.sources = sources;
      grid.paginate = false;
      search.scope = [];
      await waitUntil(() => notice(grid) === undefined && notice(search) === undefined, 'no message for a part that is not shown');
      grid.paginate = true;
      search.scope = ['docs'];
      await waitUntil(() => notice(grid) !== undefined && notice(search) !== undefined, 'the message comes back with the part');
      for (const name of Object.keys(VIEWS)) {
        const element = host(name), next = element.nextSibling;
        element.remove();
        page.insertBefore(element, next);
        await waitUntil(() => notice(element) !== undefined, `${name} keeps the message after a move`);
      }
      // wait-reason: the last failed load and its announcement, 100 ms later, still belong to this part.
      await new Promise((resolve) => { setTimeout(resolve, 250); });
    });
    online = true;
    for (const name of Object.keys(VIEWS)) {
      host(name).requestUpdate();
      await waitUntil(() => notice(host(name)) === undefined, `${name} drops the message`, { timeout: 5000 });
    }
  });

  it('show no message when everything loads', async () => {
    const loaded = await fixture<HTMLElement>(html`<div>${Object.values(VIEWS)}</div>`);
    for (const element of loaded.querySelectorAll<Host>(':scope > *')) {
      await element.updateComplete;
      expect(notice(element), element.localName).to.equal(undefined);
    }
  });
});
