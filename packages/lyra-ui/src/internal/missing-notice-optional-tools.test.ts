import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../components/lr-graph.js';
import '../components/lr-pdf-viewer.js';
import { sinkTexts } from '../../test/announcements.js';
import { captureConsoleWarnings } from '../../test/expected-dev-warnings.js';
import { fakeDocument, installFakeLoader, waitFor } from '../../test/pdf-viewer-fixtures.js';
import { sharedBrowserRegistry } from './browser-registry.js';

interface Loaders { remaining: Map<string, () => Promise<unknown>> }
const { classOwned } = sharedBrowserRegistry<{ owners: Map<string, Loaders>; classOwned: WeakMap<object, Loaders> }>(
  Symbol.for('@aceshooting/lyra-ui.lazy-children.v1'), () => ({ owners: new Map(), classOwned: new WeakMap() }),
);

describe('optional tools whose elements fail to load', () => {
  const offline = new Set(['pagination', 'dialog', 'signature-pad']);
  before(() => {
    classOwned.set = (owner, loaders) => {
      for (const [name, load] of loaders.remaining) {
        loaders.remaining.set(name, () => offline.has(name) ? Promise.reject(new Error('offline')) : load());
      }
      return WeakMap.prototype.set.call(classOwned, owner, loaders) as typeof classOwned;
    };
  });
  after(() => { delete (classOwned as { set?: unknown }).set; });

  it('shows a localized notice beside the graph pager until it loads', async () => {
    const graph = await fixture<HTMLElementTagNameMap['lr-graph']>(html`<lr-graph></lr-graph>`);
    const notice = () => graph.shadowRoot!.querySelector('lr-pagination')?.previousElementSibling;
    await captureConsoleWarnings(async () => {
      graph.strings = { agentQuestionFormLoadFailed: 'Pager unavailable' };
      graph.view = 'list';
      graph.graphSource = {
        revision: 1,
        records: { revision: 1, query: async () => ({ rows: [], total: 0, summary: { nodes: 0, edges: 0 } }),
          lookup: async () => [], locate: async () => null },
        scene: async () => ({ nodes: [], edges: [], total: { nodes: 0, edges: 0 }, coverage: 'complete', worldBounds: null }),
      };
      await waitUntil(() => notice()?.textContent === 'Pager unavailable', 'pager notice');
      expect(notice()!.getBoundingClientRect().height).to.be.greaterThan(0);
      expect(notice()!.getAttribute('part')).to.equal('load-error');
      await waitUntil(() => sinkTexts('assertive').includes('Pager unavailable'), 'the announcement');
    });
    offline.delete('pagination');
    graph.requestUpdate();
    await waitUntil(() => graph.shadowRoot!.querySelector('lr-pagination:defined') && notice()?.textContent !== 'Pager unavailable');
  });

  it('keeps the signing notice visible in the dialog while the pad is still missing', async () => {
    const pdf = await fixture<HTMLElementTagNameMap['lr-pdf-viewer']>(html`<lr-pdf-viewer annotate></lr-pdf-viewer>`);
    installFakeLoader(pdf, fakeDocument(1));
    pdf.data = new ArrayBuffer(8);
    await waitFor(pdf, 'lr-virtual-list');
    const notice = () => pdf.shadowRoot!.querySelector('lr-dialog [part="annotation-error"]');
    await captureConsoleWarnings(async () => {
      const sign = (): void => { (pdf as unknown as { openSignatureDialog(page: number, rect: number[]): void }).openSignatureDialog(1, [10, 10, 50, 40]); };
      sign();
      await waitUntil(() => notice()?.textContent === 'This component could not be loaded.', 'dialog notice');
      expect(notice()!.getBoundingClientRect().height).to.be.greaterThan(0);
      offline.delete('dialog');
      // Asked again: the dialog that never opened is loaded again.
      sign();
      await waitUntil(() => pdf.shadowRoot!.querySelector<HTMLElement & { open: boolean }>('lr-dialog:defined')?.open, 'the dialog opens', { timeout: 5000 });
      pdf.strings = { agentQuestionFormLoadFailed: 'Pad unavailable' };
      await waitUntil(() => pdf.shadowRoot!.querySelector('lr-dialog:defined') && notice()?.textContent === 'Pad unavailable'
        && notice()!.getBoundingClientRect().height > 0, 'pad notice inside the dialog');
    });
    offline.delete('signature-pad');
    pdf.requestUpdate();
    await waitUntil(() => pdf.shadowRoot!.querySelector('lr-signature-pad:defined') && !notice());
  });
});
