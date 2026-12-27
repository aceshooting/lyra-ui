import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { TemplateResult } from 'lit';
import '../lr-chunk-inspector.js';
import '../lr-entity-card.js';
import '../lr-grounding-summary.js';
import '../lr-ingestion-queue.js';
import '../lr-knowledge-base.js';
import '../lr-memory-panel.js';
import '../lr-neighbor-list.js';
import '../lr-provenance-panel.js';
import type { LyraChunkInspector } from '../lr-chunk-inspector.js';
import type { LyraGroundingSummary } from '../lr-grounding-summary.js';
import { sharedBrowserRegistry } from '../../internal/browser-registry.js';
import { captureConsoleWarnings } from '../../../test/expected-dev-warnings.js';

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

const IDS = ['a', 'b', 'c'];
const VIEWS: Record<string, TemplateResult> = {
  'chunk-inspector': html`<lr-chunk-inspector virtualize-at="1" .chunks=${IDS.map((id) => ({ id, text: `Text ${id}`, score: 0.5, sourceId: 's1' }))}></lr-chunk-inspector>`,
  'entity-card': html`<lr-entity-card .entity=${{ id: 'e1', label: 'Harbor', type: 'place' }}></lr-entity-card>`,
  'grounding-summary': html`<lr-grounding-summary .assessment=${{ supportedClaims: 1, unsupportedClaims: 0, coverage: 1 }}
    .citations=${[{ id: 's1', sourceId: 's1', title: 'Report' }]}></lr-grounding-summary>`,
  'ingestion-queue': html`<lr-ingestion-queue virtualize-at="1" .items=${IDS.map((id) => ({ id, stage: 'queued', document: { id, name: `Doc ${id}` } }))}></lr-ingestion-queue>`,
  'knowledge-base': html`<lr-knowledge-base></lr-knowledge-base>`,
  'memory-panel': html`<lr-memory-panel .longTerm=${[{ id: 'm1', text: 'Likes maps' }]}></lr-memory-panel>`,
  'neighbor-list': html`<lr-neighbor-list virtualize-at="1" .rows=${IDS.map((id) => ({ relation: 'near', direction: 'out', node: { id, label: id } }))}></lr-neighbor-list>`,
  'provenance-panel': html`<lr-provenance-panel .provenance=${{ entities: [{ id: 'e1', label: 'Harbor', type: 'place' }] }}></lr-provenance-panel>`,
};

// Its own file: a child registers once per page, and here every child must be missing at first.
describe('retrieval components with a missing control or content element', () => {
  let page: HTMLElement;
  const host = (name: string): Host => page.querySelector<Host>(`lr-${name}`)!;

  before(() => {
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
      // The confirmation of this panel is its late part.
      expect(notice(host('memory-panel')), 'no message before the part is wanted').to.equal(undefined);
      host('memory-panel').shadowRoot!.querySelector<HTMLElement>('[part="forget-all-button"]')!.click();
      for (const name of Object.keys(VIEWS)) {
        await waitUntil(() => notice(host(name)) === 'This component could not be loaded.', `${name} shows the message`);
        const shown = host(name).shadowRoot!.querySelector('[part="load-error"]')!;
        expect(shown.getBoundingClientRect().height, `${name} makes it visible`).to.be.greaterThan(0);
      }
      const chunks = host('chunk-inspector') as unknown as LyraChunkInspector;
      const summary = host('grounding-summary') as unknown as LyraGroundingSummary;
      const { citations } = summary;
      chunks.virtualizeAt = 50;
      summary.citations = [];
      await waitUntil(() => notice(chunks) === undefined && notice(summary) === undefined, 'no message for a part that is not shown');
      chunks.virtualizeAt = 1;
      summary.citations = citations;
      await waitUntil(() => notice(chunks) !== undefined && notice(summary) !== undefined, 'the message comes back with the part');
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
