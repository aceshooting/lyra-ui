import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { TemplateResult } from 'lit';
import '../components/lr-flow-canvas.js';
import '../components/lr-knowledge-graph-explorer.js';
import '../components/lr-pagination.js';
import type { LyraPagination } from '../components/lr-pagination.js';
import type { LyraFlowCanvas } from '../components/lr-flow-canvas.js';
import type { LyraKnowledgeGraphExplorer } from '../components/lr-knowledge-graph-explorer.js';
import { sharedBrowserRegistry } from './browser-registry.js';
import { captureConsoleWarnings, expectDevWarning } from '../../test/expected-dev-warnings.js';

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

const GRAPH_NODES = [{ id: 'a', label: 'Harbor' }, { id: 'b', label: 'Lighthouse' }];
const VIEWS: Record<string, TemplateResult> = {
  'flow-canvas': html`<lr-flow-canvas style="block-size: 200px"></lr-flow-canvas>`,
  'knowledge-graph-explorer': html`<lr-knowledge-graph-explorer style="block-size: 300px" .nodes=${GRAPH_NODES} .pinnedNodeIds=${['a']}></lr-knowledge-graph-explorer>`,
  pagination: html`<lr-pagination locale="ar-EG" total="-1" has-next></lr-pagination>`,
};

// Its own file: a child registers once per page, and here every child must be missing at first.
describe('canvas, explorer and pagination with a missing element', () => {
  let page: HTMLElement;
  const host = (name: string): Host => page.querySelector<Host>(`lr-${name}`)!;

  before(() => {
    // The Arabic field has no catalog here.
    for (const key of ['agentQuestionFormLoadFailed', 'paginationLabel', 'previous', 'paginationPage', 'next', 'fieldRequired']) expectDevWarning(`lyra-locale-fallback:ar-EG:${key}`);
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
      const canvas = host('flow-canvas') as unknown as LyraFlowCanvas;
      const explorer = host('knowledge-graph-explorer') as unknown as LyraKnowledgeGraphExplorer;
      const pages = host('pagination') as unknown as LyraPagination;
      pages.total = 30;
      canvas.nodes = [{ id: 'n1', label: 'Start', position: { x: 0, y: 0 } }] as unknown as LyraFlowCanvas['nodes'];
      explorer.pinnedNodeIds = [];
      await waitUntil(() => notice(pages) === undefined && notice(canvas) === undefined && notice(explorer) === undefined, 'no message for a part that is not shown');
      pages.total = -1;
      canvas.nodes = [];
      explorer.pinnedNodeIds = ['a'];
      await waitUntil(() => notice(pages) !== undefined && notice(canvas) !== undefined && notice(explorer) !== undefined, 'the message comes back with the part');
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
