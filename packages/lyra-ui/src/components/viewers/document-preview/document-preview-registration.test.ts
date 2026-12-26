import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-document-preview.js';
import type { LyraDocumentPreview } from './document-preview.class.js';

const TINY_GIF = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

describe('lr-document-preview lazy sub-tag registration', () => {
  it('registers lr-pan-zoom only when zoomable image preview renders', async () => {
    const el = await fixture<LyraDocumentPreview>(
      html`<lr-document-preview mime-type="image/png" src=${TINY_GIF}></lr-document-preview>`,
    );
    expect(customElements.get('lr-pan-zoom') === undefined).to.equal(true);

    el.zoomable = true;
    await el.updateComplete;
    expect(customElements.get('lr-pan-zoom') !== undefined).to.equal(true);
    expect(el.shadowRoot!.querySelector('lr-pan-zoom')?.matches(':defined')).to.equal(true);
  });
});
