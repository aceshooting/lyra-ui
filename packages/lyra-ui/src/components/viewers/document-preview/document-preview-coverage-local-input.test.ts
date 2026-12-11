import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import type { LyraDocumentPreview } from '../../lr-document-preview.js';
import '../../lr-document-preview.js';

describe('lr-document-preview local input that is not bytes', () => {
  it('shows the generic load failure, emits it once, and recovers with real bytes', async () => {
    const element = await fixture<LyraDocumentPreview>(html`<lr-document-preview
      .strings=${{ documentPreviewFailedToLoad: 'Local input failed', documentPreviewResourceTooLarge: 'Local input too large' }}
    ></lr-document-preview>`);
    const failed = oneEvent(element, 'lr-render-error');
    // An untyped caller hands over a plain record where a Blob or ArrayBuffer belongs.
    Reflect.set(element, 'data', { bytes: [1, 2, 3] });
    const event = await failed as CustomEvent<{ error: unknown }>;
    expect(event.detail.error instanceof TypeError).to.equal(true);
    await waitUntil(() => element.shadowRoot!.querySelector('[part="error"]') !== null, 'local failure not shown');
    expect(element.shadowRoot!.querySelector('[part="error"]')!.textContent).to.include('Local input failed');
    expect(element.shadowRoot!.querySelectorAll('[download]').length).to.equal(0);

    element.data = new Blob(['plain text'], { type: 'text/plain' });
    await waitUntil(() => element.shadowRoot!.querySelector('pre')?.textContent === 'plain text', 'valid bytes did not render');
    expect(element.shadowRoot!.querySelectorAll('[part="error"]').length).to.equal(0);
  });
});
