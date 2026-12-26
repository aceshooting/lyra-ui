import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { describeViewerStreamTransportOwnership } from '../../../../test/contracts/viewer-transport-ownership.js';
import type { LyraNotebookViewer } from '../../lr-notebook-viewer.js';
import '../../lr-notebook-viewer.js';

function documentText(fresh: boolean): string {
  return JSON.stringify({
    nbformat: 4,
    nbformat_minor: 5,
    cells: [{ cell_type: 'raw', id: fresh ? 'current' : 'retired', source: fresh ? 'Current document' : 'Retired document' }],
  });
}

function renderedText(element: LyraNotebookViewer): string {
  return element.shadowRoot?.querySelector('lr-virtual-list')?.shadowRoot?.textContent ?? '';
}

describeViewerStreamTransportOwnership<LyraNotebookViewer>({
  tag: 'lr-notebook-viewer',
  async mount() {
    const element = await fixture<LyraNotebookViewer>(html`<lr-notebook-viewer style="block-size:300px"
      .strings=${{ documentPreviewFailedToLoad: 'Document transport unavailable' }}></lr-notebook-viewer>`);
    const errors: unknown[] = [];
    element.addEventListener('lr-render-error', event => { errors.push(event.detail.error); });
    return { element, errors };
  },
  documentText,
  async loaded(element) {
    await waitUntil(() => renderedText(element).includes('Current document'),
      'the current document is rendered', { timeout: 5_000 });
    await element.updateComplete;
  },
  assertCurrent(element) {
    expect(renderedText(element)).to.include('Current document');
    expect(renderedText(element)).not.to.include('Retired document');
    expect(element.shadowRoot!.querySelector('[part~="error"]') === null).to.equal(true);
    expect(element.shadowRoot!.querySelector('[part~="spinner"]') === null).to.equal(true);
    expect(element.shadowRoot!.querySelector('[part~="base"]')?.getAttribute('aria-busy')).to.equal('false');
  },
});
