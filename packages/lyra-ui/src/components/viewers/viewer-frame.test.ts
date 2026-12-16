import { expect, fixture, html } from '@open-wc/testing';
import { LyraElement } from '../../internal/lyra-element.js';
import { viewerDownloadLinkStyles } from './viewer-frame.js';

class ViewerDownloadLinkFixture extends LyraElement {
  static override styles = [LyraElement.styles, viewerDownloadLinkStyles('test-viewer-frame')];
  protected override render() { return html`<a part="download-link" href="#download">Get</a>`; }
}
if (!customElements.get('test-viewer-frame-download')) {
  customElements.define('test-viewer-frame-download', ViewerDownloadLinkFixture);
}

describe('shared viewer frame', () => {
  it('gives the download link the shared icon-button hit area on both axes', async () => {
    const el = await fixture<ViewerDownloadLinkFixture>(html`<test-viewer-frame-download></test-viewer-frame-download>`);
    const link = el.shadowRoot!.querySelector<HTMLElement>('[part="download-link"]')!;
    const probe = document.createElement('div');
    probe.style.setProperty('inline-size', 'var(--lr-icon-button-size)');
    el.shadowRoot!.append(probe);
    const target = probe.getBoundingClientRect().width;
    probe.remove();
    expect(target).to.be.at.least(36);
    const box = link.getBoundingClientRect();
    expect(box.height).to.be.at.least(target - 0.5);
    expect(box.width).to.be.at.least(target - 0.5);
  });
});
