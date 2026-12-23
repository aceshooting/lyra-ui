import { fixture, expect, html } from '@open-wc/testing';
import '../../lr-document-viewer.js';
import { clearDocumentRenderers, findDocumentRenderer, type LyraDocumentFile } from './registry.js';
import type { LyraDocumentViewer } from '../../lr-document-viewer.js';

afterEach(() => {
  clearDocumentRenderers();
});

const MSG_FILE: LyraDocumentFile = {
  name: 'quarterly-update.msg',
  mimeType: 'application/vnd.ms-outlook',
  src: 'https://example.test/quarterly-update.msg',
};

describe('.msg (Outlook) without the email viewer', () => {
  it('no renderer claims application/vnd.ms-outlook or a .msg filename until the email viewer is imported', () => {
    expect(findDocumentRenderer(MSG_FILE) === undefined).to.equal(true);
  });

  it('lr-document-viewer falls back to the generic lr-document-preview download affordance for .msg', async () => {
    const el = (await fixture(html`
      <lr-document-viewer
        open
        name="quarterly-update.msg"
        mime-type="application/vnd.ms-outlook"
        src="https://example.test/quarterly-update.msg"
      ></lr-document-viewer>
    `)) as LyraDocumentViewer;
    await el.updateComplete;
    const preview = el.shadowRoot!.querySelector('[part="body"] lr-document-preview');
    expect((preview) != null).to.equal(true);
    expect(preview!.getAttribute('filename')).to.equal('quarterly-update.msg');
    const downloadLink = el.shadowRoot!.querySelector('[part="download-link"]') as HTMLAnchorElement;
    expect((downloadLink) != null).to.equal(true);
    expect(downloadLink.href).to.equal('https://example.test/quarterly-update.msg');
    expect(downloadLink.download).to.equal('quarterly-update.msg');
  });
});
