import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { describeViewerStreamTransportOwnership } from '../../../../test/contracts/viewer-transport-ownership.js';
import type { LyraDocumentPreview } from '../../lr-document-preview.js';
import '../../lr-document-preview.js';

function documentText(fresh: boolean): string {
  return fresh ? 'Current document' : 'Retired document';
}

function renderedText(element: LyraDocumentPreview): string {
  return element.shadowRoot?.querySelector('pre')?.textContent ?? '';
}

describeViewerStreamTransportOwnership<LyraDocumentPreview>({
  tag: 'lr-document-preview',
  checkAriaBusy: false,
  async mount() {
    const element = await fixture<LyraDocumentPreview>(html`<lr-document-preview mime-type="text/plain"
      .strings=${{ documentPreviewFailedToLoad: 'Document transport unavailable' }}></lr-document-preview>`);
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
  },
});
